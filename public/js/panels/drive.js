// Google Drive star: browses the Google Drive for Mac folders, one button per account.
import files from "./files.js";
export default {
  async mount(el, ctx) {
    const { api, esc, meta } = ctx;
    const web = (email) => `https://drive.google.com/drive/my-drive${email ? `?authuser=${encodeURIComponent(email)}` : ""}`;
    const drives = await api("/api/files/drives").catch(() => []);
    if (!drives.length) {
      el.innerHTML = `<div class="panel-body"><p class="muted">Google Drive opens in your browser here. In the Jarvis app on your Mac, your files show up in this window.</p><a class="btn" href="${web()}" target="_blank" rel="noopener">Open Google Drive</a></div>`;
      return;
    }
    const f = files.mount(el, ctx, { start: drives[0].path, silent: true, buttons: drives.map((d, i) => `<button data-d="${i}">${esc(d.email)}</button>`).join("") + `<a class="btn" target="_blank" rel="noopener">Open in browser</a>` });
    const pick = (i, go) => {
      el.querySelectorAll("[data-d]").forEach((b) => b.classList.toggle("active", +b.dataset.d === i));
      el.querySelector("a.btn").href = web(drives[i].email);
      if (go) f.go(drives[i].path);
    };
    el.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => pick(+b.dataset.d, true)));
    pick(0);
    meta("drive", `${drives.length} account${drives.length > 1 ? "s" : ""}`);
  },
};
