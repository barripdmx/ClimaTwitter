const $ = (s) => document.querySelector(s);
const I = globalThis.XCI18n;
let T, pref = "auto", opts = { showNormal: false }, stats = null, statusKey = "popup.open", labelKeys = [];

async function send(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return chrome.tabs.sendMessage(tab.id, { type });
}

function diagLines() {
  const out = [];
  if (!stats) return out;
  const d = stats.diag || {};
  const r = Object.values(d.responses || {}).reduce((a, b) => a + b, 0);
  if (!r) out.push([T.tr("popup.diagNone"), false]);
  else if (!d.extracted) out.push([T.tr("popup.diagBroken", { r }), true]);
  else out.push([T.tr("popup.diagOk", { r: T.num(r, 0), t: T.num(d.extracted, 0) }), false]);
  if (d.rejected) out.push([T.tr("popup.diagRejected", { n: d.rejected }), true]);
  if (d.storageError) out.push([T.tr("popup.diagStorage", { e: d.storageError }), true]);
  return out;
}

function render() {
  T = I.makeT(I.resolveLang(pref, navigator.language));
  document.documentElement.lang = T.lang;
  $("#app").textContent = APP_NAME;
  const sel = $("#lang");
  sel.replaceChildren();
  for (const [v, label] of [["auto", T.tr("lang.auto")], ...Object.entries(I.LANGS)]) sel.add(new Option(label, v, false, v === pref));
  $("#stats").textContent = stats ? T.tr("popup.stats", { t: T.num(stats.tweets, 0), a: T.num(stats.authors, 0) }) : T.tr(statusKey);
  $("#showNormal").checked = !!opts.showNormal;
  $("#showNormal-text").textContent = T.tr("popup.showNormal");
  $("#export").textContent = T.tr("popup.export");
  $("#export").disabled = !stats;
  $("#exportLabels").textContent = T.tr("popup.exportLabels", { n: labelKeys.length });
  $("#exportLabels").disabled = !labelKeys.length;
  $("#reset").textContent = T.tr("popup.reset");
  $("#diag-title").textContent = T.tr("popup.diag");
  const body = $("#diag-body");
  body.replaceChildren();
  const lines = diagLines();
  for (const [txt, warn] of lines) { const p = document.createElement("p"); p.textContent = txt; if (warn) p.className = "warn"; body.appendChild(p); }
  $("#diag").open = lines.some(([, w]) => w);
  $("#diag").hidden = !lines.length;
  $("#follow-text").textContent = T.tr("popup.follow");
  const fl = $("#follow");
  fl.href = `https://x.com/${encodeURIComponent(FOLLOW_HANDLE)}`;
  fl.textContent = `@${FOLLOW_HANDLE}`;
}

$("#lang").onchange = (e) => {
  pref = e.target.value;
  chrome.storage.local.set({ lang: pref }); // las pestañas de x.com lo escuchan y repintan
  render();
};
$("#showNormal").onchange = (e) => {
  opts = { ...opts, showNormal: e.target.checked };
  chrome.storage.local.set({ opts });
};

// CSV compatible con Excel: en español usa ";" y coma decimal. Neutraliza fórmulas en textos.
function toCSV(rows) {
  if (!rows.length) return "";
  const es = T.lang === "es", sep = es ? ";" : ",";
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (typeof v === "number") return es ? String(v).replace(".", ",") : String(v);
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(sep), ...rows.map((r) => cols.map((c) => esc(r[c])).join(sep))].join("\r\n");
}
function download(rows, name) {
  const url = URL.createObjectURL(new Blob(["﻿" + toCSV(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

$("#export").onclick = async () => {
  try { download(await send("export"), "clima_tweets"); }
  catch { stats = null; statusKey = "popup.noData"; render(); }
};
$("#exportLabels").onclick = async () => {
  const all = await chrome.storage.local.get(labelKeys);
  download(labelKeys.map((k) => ({ id: k.slice(2), ...all[k] })), "clima_valoraciones");
};

// Borra directamente en storage: todas las pestañas lo reciben por storage.onChanged.
$("#reset").onclick = async () => {
  const all = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("b:") || k === "baselines"));
  if (stats) stats = { ...stats, authors: 0 };
  statusKey = "popup.resetDone";
  render();
  $("#stats").textContent = T.tr("popup.resetDone");
};

chrome.storage.local.get(null).then((all) => {
  pref = all.lang || "auto";
  opts = { ...opts, ...(all.opts || {}) };
  labelKeys = Object.keys(all).filter((k) => k.startsWith("l:"));
  render();
});
send("stats").then((s) => { stats = s; render(); }).catch(() => {});
