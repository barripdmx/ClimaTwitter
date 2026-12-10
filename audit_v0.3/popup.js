const fl = document.querySelector("#follow");
fl.href = `https://x.com/${encodeURIComponent(FOLLOW_HANDLE)}`;
fl.textContent = `@${FOLLOW_HANDLE}`;

const $ = (s) => document.querySelector(s);

async function send(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return chrome.tabs.sendMessage(tab.id, { type });
}

send("stats")
  .then((s) => ($("#stats").textContent = `${s.tweets} tweets en esta pestaña · ${s.authors} autores con línea base`))
  .catch(() => {});

function toCSV(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

$("#export").onclick = async () => {
  try {
    const rows = await send("export");
    const blob = new Blob(["﻿" + toCSV(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `x_conflicto_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    a.click();
  } catch {
    $("#stats").textContent = "No hay datos: recarga la pestaña de x.com.";
  }
};

$("#reset").onclick = async () => {
  await send("reset").catch(() => {});
  $("#stats").textContent = "Líneas base borradas.";
};
