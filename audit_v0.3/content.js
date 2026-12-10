// Mundo aislado: guarda tweets, mantiene líneas base por autor y pinta badges.
(() => {
  const X = globalThis.XConflict;
  const tweets = new Map();       // id -> registro
  const repliesTo = new Map();    // id -> Set(ids de respuestas cargadas)
  let baselines = {};             // authorId -> { tweetId: {r, rl, qr} }
  let saveTimer = null, renderQueued = false;

  // Puede llegar tráfico antes de que cargue storage: fusionar, no sobrescribir.
  chrome.storage.local.get("baselines").then((r) => {
    const stored = r.baselines || {};
    for (const [author, s] of Object.entries(baselines)) stored[author] = { ...(stored[author] || {}), ...s };
    baselines = stored;
    queueRender();
  });

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => chrome.storage.local.set({ baselines }), 2000);
  }

  function ingest(list) {
    for (const t of list) {
      if (!t || typeof t.id !== "string" || !/^\d+$/.test(t.id)) continue;
      tweets.set(t.id, t); // los contadores más recientes sustituyen a los anteriores
      if (t.inReplyTo) {
        if (!repliesTo.has(t.inReplyTo)) repliesTo.set(t.inReplyTo, new Set());
        repliesTo.get(t.inReplyTo).add(t.id);
      }
      if (t.authorId && X.eligibleForBaseline(t)) {
        const s = (baselines[t.authorId] ||= {});
        s[t.id] = X.sampleOf(t);
        const ids = Object.keys(s);
        if (ids.length > X.CFG.maxBaselineSamples) {
          ids.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)); // id snowflake ~ orden temporal
          for (const id of ids.slice(0, ids.length - X.CFG.maxBaselineSamples)) delete s[id];
        }
        saveSoon();
      }
    }
    queueRender();
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (d && d.__xconflict === 1 && Array.isArray(d.tweets)) ingest(d.tweets);
  });

  function analyze(id) {
    const t = tweets.get(id);
    if (!t) return null;
    const replies = [...(repliesTo.get(id) || [])].map((r) => tweets.get(r)).filter(Boolean);
    return { t, c: X.classify(t, baselines[t.authorId]), m: X.extraMetrics(t, replies) };
  }

  function tweetIdOf(article) {
    const a = article.querySelector('a[href*="/status/"] > time')?.parentElement
      || article.querySelector('a[href*="/status/"]');
    return a?.getAttribute("href")?.match(/\/status\/(\d+)/)?.[1] || null;
  }

  function renderBadge(article) {
    const id = tweetIdOf(article);
    if (!id) return;
    const a = analyze(id);
    if (!a) return;
    const { t, c, m } = a;
    let badge = article.querySelector(":scope .xc-badge");
    // Sin datos suficientes no se muestra nada: solo añadía ruido.
    if (c.level === "insuficiente") { badge?.remove(); return; }
    const sig = `${id}|${c.level}|${t.replies}|${t.likes}|${t.quotes}|${m.loadedReplies}|${c.ref ? c.ref.n : 0}`;
    if (badge && badge.dataset.sig === sig) return;
    const bar = [...article.querySelectorAll('[role="group"]')].pop();
    if (!bar) return;
    if (!badge) {
      badge = document.createElement("button");
      badge.type = "button";
      badge.className = "xc-badge";
      badge.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); togglePopover(badge); });
      bar.appendChild(badge);
    }
    const e = X.explain(t, c, m);
    badge.dataset.sig = sig;
    badge.dataset.id = id;
    badge.dataset.level = c.level;
    badge.textContent = (c.level === "normal" ? e.title.replace("Reacción ", "") : `${e.icon} ${e.title}`) + (e.alerts.length ? " ⚑" : "");
    badge.title = e.why[0] ? e.why[0][0].toUpperCase() + e.why[0].slice(1) : e.summary;
  }

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  let pop = null;
  function togglePopover(badge) {
    if (pop && pop.dataset.id === badge.dataset.id) { pop.remove(); pop = null; return; }
    pop?.remove();
    const a = analyze(badge.dataset.id);
    if (!a) return;
    const { t, c, m } = a;
    const e = X.explain(t, c, m);
    pop = el("div", "xc-pop");
    pop.dataset.id = badge.dataset.id;
    pop.dataset.level = c.level;

    pop.appendChild(el("div", "xc-head", `${e.icon} ${e.title}`));
    pop.appendChild(el("p", "xc-sum", e.summary));

    const section = (title, items, cls) => {
      if (!items.length) return;
      pop.appendChild(el("div", "xc-sec", title));
      const ul = el("ul", cls);
      for (const x of items) ul.appendChild(el("li", null, cap(x)));
      pop.appendChild(ul);
    };
    section("Por qué", e.why);
    section("A tener en cuenta", e.alerts, "xc-alerts");
    section("Contexto", e.context);
    if (e.basis) pop.appendChild(el("p", "xc-basis", e.basis));

    // Números técnicos, plegados para quien quiera calibrar.
    const det = el("details");
    det.appendChild(el("summary", null, "Datos técnicos"));
    const tbl = el("table");
    const rows = [
      ["Puntuación", c.z != null ? `z = ${c.z.toFixed(2)} (umbral ${X.CFG.zThresholds.discutido} / ${X.CFG.zThresholds.ratio}; efecto ×${X.CFG.effectThresholds.discutido} / ×${X.CFG.effectThresholds.ratio})` : `raw = ${c.raw.toFixed(2)} (umbral ${X.CFG.globalThresholds.discutido} / ${X.CFG.globalThresholds.ratio})`],
      ["Respuestas · likes", `${t.replies} · ${t.likes}`],
      ["Citas · retuits", `${t.quotes} · ${t.retweets}`],
      ["Guardados", t.bookmarks],
      ["Interacción / vistas", m.engagementRate == null ? "–" : (m.engagementRate * 100).toFixed(2) + " %"],
      ["Respuestas cargadas", m.loadedReplies],
    ];
    for (const [k, v] of rows) { const tr = tbl.insertRow(); tr.insertCell().textContent = k; tr.insertCell().textContent = String(v); }
    det.appendChild(tbl);
    pop.appendChild(det);

    const r = badge.getBoundingClientRect();
    document.body.appendChild(pop);
    // Alinear el borde derecho con el badge, sin salirse de la ventana.
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(8, r.right - w), document.documentElement.clientWidth - w - 8);
    pop.style.top = `${window.scrollY + r.bottom + 6}px`;
    pop.style.left = `${window.scrollX + left}px`;
  }

  document.addEventListener("click", (e) => {
    if (pop && !pop.contains(e.target) && !e.target.classList?.contains("xc-badge")) { pop.remove(); pop = null; }
  }, true);

  function render() {
    renderQueued = false;
    document.querySelectorAll('article[data-testid="tweet"]').forEach(renderBadge);
  }
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(render);
  }

  const startObserver = () => new MutationObserver(queueRender).observe(document.body, { childList: true, subtree: true });
  if (document.body) startObserver();
  else document.addEventListener("DOMContentLoaded", startObserver);

  // Popup: exportar lo visto en la pestaña y borrar líneas base.
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type === "export") {
      reply([...tweets.values()].map((t) => {
        const a = analyze(t.id);
        return { ...t, text: t.text.replace(/\s+/g, " "), level: a.c.level, raw: a.c.raw, z: a.c.z, ...a.m };
      }));
    } else if (msg?.type === "stats") {
      reply({ tweets: tweets.size, authors: Object.keys(baselines).length });
    } else if (msg?.type === "reset") {
      baselines = {};
      chrome.storage.local.remove("baselines");
      document.querySelectorAll(".xc-badge").forEach((b) => (b.dataset.sig = ""));
      queueRender();
      reply(true);
    }
  });

  if (typeof module !== "undefined") module.exports = { ingest, render, analyze };
})();
