// Apple Reminders through macOS scripting. macOS asks once whether Jarvis may
// control Reminders, so nothing here runs until you open the Reminders star.
import { Router } from "express";
import { execFile } from "node:child_process";

const LIST = `function run(){const R=Application("Reminders"),o=[];for(const l of R.lists()){const q=l.reminders.whose({completed:false}),n=q.name(),i=q.id(),d=q.dueDate(),ln=l.name();n.forEach((x,k)=>o.push({id:i[k],title:x,due:d[k]?d[k].toISOString():null,list:ln}))}return JSON.stringify(o)}`;
const ADD = `function run(a){const R=Application("Reminders"),p={name:a[0]};if(a[1])p.dueDate=new Date(a[1]);R.defaultList().reminders.push(R.Reminder(p));return "{}"}`;
const DONE = `function run(a){Application("Reminders").reminders.byId(a[0]).completed=true;return "{}"}`;

const osa = (script, ...args) => new Promise((ok, no) =>
  execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, ...args], { timeout: 90e3, maxBuffer: 8e6 }, (e, out, err) => {
    if (!e) return ok(JSON.parse(out));
    if (/-1743|not authori[sz]ed/i.test(err)) return no(new Error("macOS is blocking this. Turn on Reminders for Jarvis (or Terminal) in System Settings > Privacy & Security > Automation."));
    no(new Error(e.killed ? "Reminders took too long to answer. If macOS is asking for permission, allow it and refresh." : `Reminders: ${err.trim().slice(0, 200) || e.message}`));
  }));

export default {
  id: "reminders",
  name: "Reminders",
  panel: "reminders",
  async status() { return { configured: process.platform === "darwin" }; },
  router() {
    const r = Router();
    const go = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };
    r.get("/list", go(() => osa(LIST)));
    r.post("/add", go((req) => {
      const title = String(req.body.title || "").trim(), due = req.body.due ? new Date(req.body.due) : null;
      if (!title || (due && isNaN(due))) throw new Error("A reminder needs a name and a real date");
      return osa(ADD, title, due ? due.toISOString() : "");
    }));
    r.post("/done", go((req) => osa(DONE, String(req.body.id || ""))));
    return r;
  },
};
