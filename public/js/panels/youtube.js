// YouTube: one star per channel (subscribers, latest video with stats, recent uploads).
const num = (n) => {
  if (n == null || Number.isNaN(n)) return "--";
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K";
  return String(n);
};
const ago = (iso) => {
  const h = (Date.now() - new Date(iso)) / 36e5;
  if (h < 1) return "JUST NOW";
  if (h < 24) return `${Math.round(h)}H AGO`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}D AGO` : new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
};

export default {
  mount(slots, info, { api, esc, frame, meta, subtitle, onRefresh }) {
    const pane = (c) => {
      if (c.error) return `<div class="int-empty amber">${esc(c.error)}</div>`;
      const [latest, ...rest] = c.videos;
      const stat = (label, v) => `<span class="yt-stat"><b>${num(v)}</b> ${label}</span>`;
      return `<div class="yt-subs"><b>${num(c.subscribers)}</b> SUBSCRIBERS</div>
        ${
          latest
            ? `<a class="yt-latest" href="https://youtu.be/${esc(latest.id)}" target="_blank" rel="noopener">
                <img src="https://i.ytimg.com/vi/${esc(latest.id)}/mqdefault.jpg" alt="" loading="lazy">
                <div><div class="yt-title">${esc(latest.title)}</div>
                  <div class="yt-stats">${stat("VIEWS", latest.views)}${Number.isNaN(latest.likes) ? "" : stat("LIKES", latest.likes)}${latest.comments != null && !Number.isNaN(latest.comments) ? stat("COMMENTS", latest.comments) : ""}</div>
                  <div class="yt-when">${ago(latest.published)}</div></div></a>`
            : `<div class="muted">${c.feedError ? "YouTube's video list isn't answering right now. Press Refresh in a minute." : "No videos yet."}</div>`
        }
        ${rest
          .slice(0, 4)
          .map((v) => `<div class="row"><a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener" title="${esc(v.title)}">${esc(v.title)}</a><span class="r">${num(v.views)}</span></div>`)
          .join("")}`;
    };

    const ui = slots.map((el, i) => {
      const handle = (info.channels?.[i] || "").replace(/^.*\//, "");
      if (handle) subtitle("yt" + i, handle);
      const url = handle.startsWith("@") ? `https://www.youtube.com/${encodeURI(handle)}` : "https://studio.youtube.com";
      const f = frame(el, "", `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open channel</a><button class="re">↻ Refresh</button>`);
      f.tools.querySelector(".re").onclick = () => load(true);
      f.body.innerHTML = `<div class="muted">Contacting YouTube…</div>`;
      return f;
    });
    if (!info.configured) {
      ui.forEach((f) => (f.body.innerHTML = `<div class="int-empty"><p>Add your channels to <code>.env</code>:</p><pre>YOUTUBE_CHANNELS=@yourhandle,@otherhandle</pre></div>`));
      return;
    }
    async function load(refresh) {
      try {
        const d = await api(`/api/int/youtube/summary${refresh === true ? "?refresh=1" : ""}`);
        ui.forEach((f, i) => {
          const c = d.channels[i];
          if (!c) return (f.body.innerHTML = `<div class="muted">No channel set for this star.</div>`);
          f.body.innerHTML = pane(c) + `<div class="foot">${d.hasKey ? `From the YouTube API at ${new Date(d.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Press Refresh for the latest. A free YOUTUBE_API_KEY in .env adds exact, up-to-the-minute numbers."}</div>`;
          if (c.title) subtitle("yt" + i, c.title);
          meta("yt" + i, c.error ? "offline" : `${num(c.subscribers)} subs`, !!c.error);
        });
      } catch (e) {
        ui.forEach((f) => (f.body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`));
      }
    }
    load();
    onRefresh(() => load(true));
  },
};
