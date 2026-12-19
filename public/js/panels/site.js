// Stars that show one of your websites, loaded the first time you open them.
export default {
  mount(el, id, url, { esc, frame, onShow }) {
    const { body } = frame(el, "", `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Open in browser</a>`);
    body.classList.add("flush");
    onShow(id, () => { if (!body.firstChild) body.innerHTML = `<iframe src="${esc(url)}" title="${esc(id)}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>`; });
  },
};
