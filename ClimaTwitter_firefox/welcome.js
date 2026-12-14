const I = globalThis.XCI18n;
let pref = "auto";

function render() {
  const T = I.makeT(I.resolveLang(pref, navigator.language));
  document.documentElement.lang = T.lang;
  document.title = T.tr("welcome.pageTitle", { app: APP_NAME });
  document.querySelectorAll("[data-i18n]").forEach((n) => (n.textContent = T.tr(n.dataset.i18n)));
  document.getElementById("b-d").textContent = `⚠️ ${T.tr("level.discutido.title")}`;
  document.getElementById("b-r").textContent = `🔥 ${T.tr("level.ratio.title")}`;
  const follow = document.getElementById("follow");
  follow.href = `https://x.com/${encodeURIComponent(FOLLOW_HANDLE)}`;
  follow.textContent = T.tr("welcome.follow", { h: FOLLOW_HANDLE });
  const sel = document.getElementById("lang");
  sel.replaceChildren();
  for (const [v, label] of [["auto", T.tr("lang.auto")], ...Object.entries(I.LANGS)]) sel.add(new Option(label, v, false, v === pref));
}

document.getElementById("lang").onchange = (e) => {
  pref = e.target.value;
  chrome.storage.local.set({ lang: pref });
  render();
};
document.getElementById("skip").onclick = () => window.close();

render();
chrome.storage.local.get("lang").then((r) => { pref = r.lang || "auto"; render(); });
