// Canvas LMS integration: grades per course, what's due, and a "work on next" list.
// Configure with CANVAS_BASE_URL and CANVAS_TOKEN in .env.
// Token: Canvas -> Account -> Settings -> Approved Integrations -> "+ New Access Token".
import { Router } from "express";

const base = () => (process.env.CANVAS_BASE_URL || "").replace(/\/+$/, "");
const token = () => process.env.CANVAS_TOKEN || "";
const configured = () => !!(base() && token());

async function canvas(pathAndQuery, { maxPages = 5 } = {}) {
  let url = `${base()}/api/v1${pathAndQuery}`;
  const all = [];
  for (let page = 0; url && page < maxPages; page++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token()}`, Accept: "application/json" } });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Canvas ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) return data;
    all.push(...data);
    const next = (res.headers.get("link") || "").split(",").find((l) => l.includes('rel="next"'));
    url = next ? next.match(/<([^>]+)>/)?.[1] : null;
  }
  return all;
}

async function getCourses() {
  const courses = await canvas("/courses?enrollment_state=active&per_page=100&include[]=total_scores&include[]=term");
  return courses
    .filter((c) => c.name && !c.access_restricted_by_date)
    .map((c) => {
      const e = (c.enrollments || []).find((x) => x.type === "student") || c.enrollments?.[0] || {};
      return {
        id: c.id,
        name: c.name,
        code: c.course_code,
        term: c.term?.name,
        score: e.computed_current_score ?? null,
        grade: e.computed_current_grade ?? null,
        url: `${base()}/courses/${c.id}`,
      };
    });
}

async function getUpcoming(days = 14) {
  const start = new Date(Date.now() - 7 * 864e5).toISOString(); // include last week to catch missing work
  const end = new Date(Date.now() + days * 864e5).toISOString();
  const items = await canvas(`/planner/items?per_page=100&start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}`);
  return items
    .filter((i) => ["assignment", "quiz", "discussion_topic", "sub_assignment"].includes(i.plannable_type))
    .map((i) => {
      const s = typeof i.submissions === "object" && i.submissions ? i.submissions : {};
      const due = i.plannable?.due_at || i.plannable_date;
      return {
        id: `${i.plannable_type}-${i.plannable_id}`,
        title: i.plannable?.title,
        course: i.context_name,
        courseId: i.course_id,
        type: i.plannable_type,
        due,
        points: i.plannable?.points_possible ?? null,
        submitted: !!s.submitted,
        missing: !!s.missing,
        late: !!s.late,
        graded: !!s.graded,
        url: i.html_url ? (i.html_url.startsWith("http") ? i.html_url : base() + i.html_url) : null,
      };
    })
    .sort((a, b) => new Date(a.due) - new Date(b.due));
}

// Simple priority: overdue/missing first, then soonest due weighted by points.
// Courses where your grade is lower get a small boost.
function prioritize(items, courses) {
  const scoreBy = Object.fromEntries(courses.map((c) => [c.id, c.score]));
  const now = Date.now();
  return items
    .filter((i) => !i.submitted)
    .map((i) => {
      const hours = (new Date(i.due) - now) / 36e5;
      let p = 0;
      if (i.missing || hours < 0) p += 1000;
      p += Math.max(0, 336 - Math.max(hours, 0)); // up to 2 weeks out
      p += Math.min(i.points || 0, 100) * 0.8;
      const sc = scoreBy[i.courseId];
      if (typeof sc === "number" && sc < 85) p += (85 - sc) * 2;
      return { ...i, priority: Math.round(p), hoursLeft: Math.round(hours) };
    })
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 8);
}

export default {
  id: "canvas",
  name: "Canvas LMS",
  panel: "canvas",
  weight: 1.4,
  async status() {
    return { configured: configured(), baseUrl: base() || null };
  },
  router() {
    const r = Router();
    r.use((_req, res, next) => {
      if (!configured()) return res.status(400).json({ error: "Canvas isn't set up. Add CANVAS_BASE_URL and CANVAS_TOKEN to .env and restart." });
      next();
    });
    r.get("/summary", async (_req, res, next) => {
      try {
        const [courses, upcoming] = await Promise.all([getCourses(), getUpcoming()]);
        res.json({ courses, upcoming, next: prioritize(upcoming, courses), fetchedAt: Date.now() });
      } catch (e) {
        next(e);
      }
    });
    r.get("/courses", async (_req, res, next) => {
      try {
        res.json(await getCourses());
      } catch (e) {
        next(e);
      }
    });
    return r;
  },
};
