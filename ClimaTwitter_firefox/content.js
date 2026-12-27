// Mundo aislado: guarda tweets, mantiene líneas base por autor y pinta badges.
(() => {
  const X = globalThis.XConflict;
  const I = globalThis.XCI18n;
  const LIM = { tweets: 5000, authors: 1500, perMessage: 500, perMinute: 5000 };

  let T = I.makeT(I.resolveLang("auto", navigator.language));
  let opts = { showNormal: false };
  const tweets = new Map();              // id -> registro (LRU por orden de inserción)
  const repliesTo = new Map();           // id -> Set(ids de respuestas cargadas)
  const bases = new Map();               // authorId -> { s: {tweetId: {r, rl, qr}}, t: lastSeen }
  const version = new Map();             // authorId -> contador (invalida caché y firmas)
  const statsCache = new Map();          // `${author}|${excl}` -> stats
  const labels = new Map();              // tweetId -> 1 | -1
  const dirty = new Set();
  const diag = { responses: {}, extracted: 0, empty: 0, rejected: 0, dropped: 0, storageError: null };
  let saveTimer = null, renderQueued = false, pop = null, popBadge = null;
  let windowStart = Date.now(), windowCount = 0;
  let epoch = 0;                          // sube cuando hay que recalcularlo todo
  const hiddenSig = new WeakMap();        // article sin etiqueta -> firma ya calculada

  const bkey = (a) => "b:" + a;
  const r3 = (v) => (v == null ? v : Math.round(v * 1000) / 1000);
  const bump = (a) => { version.set(a, (version.get(a) || 0) + 1); for (const k of statsCache.keys()) if (k.startsWith(a + "|")) statsCache.delete(k); };

  // ---------- Almacenamiento ----------
  function mergeBase(a, incoming) {
    const cur = bases.get(a);
    if (!cur) { bases.set(a, { s: Object.assign(Object.create(null), incoming.s), t: incoming.t || 0 }); return; }
    Object.assign(cur.s, incoming.s);
    cur.t = Math.max(cur.t, incoming.t || 0);
  }

  chrome.storage.local.get(null).then((all) => {
    for (const [k, v] of Object.entries(all)) {
      if (k.startsWith("b:") && v && typeof v.s === "object") { mergeBase(k.slice(2), v); bump(k.slice(2)); }
      else if (k.startsWith("l:")) labels.set(k.slice(2), v?.v);
    }
    if (all.opts) opts = { ...opts, ...all.opts };
    setLang(all.lang);
    // Migración desde v0.1–v0.4: un único objeto "baselines".
    if (all.baselines && typeof all.baselines === "object") {
      for (const [a, s] of Object.entries(all.baselines)) {
        if (!/^\d+$/.test(a)) continue;
        const conv = Object.create(null);
        for (const [id, v] of Object.entries(s)) if (/^\d+$/.test(id)) conv[id] = typeof v === "number" ? { r: v } : v;
        mergeBase(a, { s: conv, t: Date.now() }); dirty.add(a); bump(a);
      }
      // El original solo se borra cuando la copia está guardada.
      flush().then((ok) => { if (ok) chrome.storage.local.remove("baselines"); });
    }
  });

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 2000);
  }
  // Olvida los n autores que llevan más tiempo sin verse.
  async function prune(n) {
    const old = [...bases.entries()].sort((x, y) => x[1].t - y[1].t).slice(0, n).map(([a]) => a);
    for (const a of old) { bases.delete(a); dirty.delete(a); bump(a); }
    await chrome.storage.local.remove(old.map(bkey)).catch(() => {});
  }
  // Devuelve true si no queda nada por guardar.
  async function flush() {
    if (bases.size > LIM.authors) await prune(bases.size - LIM.authors);
    if (!dirty.size) return true;
    const batch = [...dirty];
    const out = {};
    for (const a of batch) { const b = bases.get(a); if (b) out[bkey(a)] = b; }
    dirty.clear();
    try {
      await chrome.storage.local.set(out);
      diag.storageError = null;
      return true;
    } catch (err) {
      diag.storageError = String(err?.message || err);
      for (const a of batch) dirty.add(a); // se reintenta en el siguiente guardado
      if (/quota/i.test(diag.storageError)) await prune(Math.ceil(bases.size * 0.15));
      return false;
    }
  }

  // Otras pestañas y el popup escriben en storage: mantenerse sincronizado.
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    let touched = false;
    for (const [k, { newValue }] of Object.entries(ch)) {
      if (k.startsWith("b:")) {
        const a = k.slice(2);
        if (newValue === undefined) bases.delete(a); else mergeBase(a, newValue);
        bump(a); touched = true;
      } else if (k.startsWith("l:")) {
        if (newValue === undefined) labels.delete(k.slice(2)); else labels.set(k.slice(2), newValue.v);
      } else if (k === "lang") setLang(newValue);
      else if (k === "opts") { opts = { ...opts, ...newValue }; touched = true; }
    }
    if (touched) resetSigs();
  });

  function setLang(pref) {
    T = I.makeT(I.resolveLang(pref, navigator.language));
    closePop();
    resetSigs();
  }

  // ---------- Ingesta (datos que vienen del mundo MAIN: no fiables) ----------
  function ingest(list, op) {
    diag.responses[op] = (diag.responses[op] || 0) + 1;
    if (!list.length) { diag.empty++; return; }
    const now = Date.now();
    if (now - windowStart > 60000) { windowStart = now; windowCount = 0; }
    for (const raw of list.slice(0, LIM.perMessage)) {
      if (++windowCount > LIM.perMinute) { diag.dropped++; continue; }
      const t = X.sanitize(raw);
      if (!t) { diag.rejected++; continue; }
      diag.extracted++;
      tweets.delete(t.id);
      tweets.set(t.id, t); // los contadores más recientes sustituyen a los anteriores
      if (t.inReplyTo) {
        if (!repliesTo.has(t.inReplyTo)) repliesTo.set(t.inReplyTo, new Set());
        repliesTo.get(t.inReplyTo).add(t.id);
      }
      if (t.authorId && X.eligibleForBaseline(t, now)) {
        if (!bases.has(t.authorId)) bases.set(t.authorId, { s: Object.create(null), t: now });
        const b = bases.get(t.authorId);
        const smp = X.sampleOf(t);
        b.s[t.id] = { r: r3(smp.r), rl: r3(smp.rl), qr: r3(smp.qr) };
        b.t = now;
        const ids = Object.keys(b.s);
        if (ids.length > X.CFG.maxBaselineSamples) {
          ids.sort((x, y) => (BigInt(x) < BigInt(y) ? -1 : 1)); // id snowflake ~ orden temporal
          for (const id of ids.slice(0, ids.length - X.CFG.maxBaselineSamples)) delete b.s[id];
        }
        dirty.add(t.authorId); bump(t.authorId);
      }
    }
    while (tweets.size > LIM.tweets) {
      const oldest = tweets.keys().next().value;
      tweets.delete(oldest); repliesTo.delete(oldest);
    }
    if (dirty.size) saveSoon();
    queueRender();
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (d && d.__xconflict === 1 && Array.isArray(d.tweets) && typeof d.op === "string") ingest(d.tweets, d.op.slice(0, 40));
  });

  // ---------- Análisis ----------
  function statsFor(author, excl) {
    const k = `${author}|${excl}`;
    if (!statsCache.has(k)) statsCache.set(k, X.baselineStats(bases.get(author)?.s, excl));
    return statsCache.get(k);
  }
  function analyze(id) {
    const t = tweets.get(id);
    if (!t) return null;
    const replies = [...(repliesTo.get(id) || [])].map((r) => tweets.get(r)).filter(Boolean);
    const stats = t.authorId ? statsFor(t.authorId, t.id) : null;
    return { t, c: X.classify(t, null, Date.now(), stats), m: X.extraMetrics(t, replies) };
  }

  function tweetIdOf(article) {
    const a = article.querySelector('a[href*="/status/"] > time')?.parentElement
      || article.querySelector('a[href*="/status/"]');
    return a?.getAttribute("href")?.match(/\/status\/(\d+)/)?.[1] || null;
  }

  function resetSigs() {
    epoch++;
    queueRender();
  }

  // Sitio del badge: en la cabecera, justo antes de los iconos de Grok y "⋯".
  // Si X cambia ese marcado, cae a la barra de acciones.
  function headerSlot(article) {
    let n = article.querySelector('[data-testid="caret"]');
    while (n && n !== article && !n.parentElement.querySelector('[data-testid="User-Name"]')) n = n.parentElement;
    return n !== article ? n : null;
  }
  function placeBadge(article, badge) {
    const slot = headerSlot(article);
    if (slot) { slot.before(badge); return true; }
    const bar = [...article.querySelectorAll('[role="group"]')].pop();
    bar?.appendChild(badge);
    return !!bar;
  }

  // Fila de chips bajo la cabecera, alineada a la derecha con la etiqueta.
  function renderChips(article, id, t) {
    let row = article.querySelector(":scope .xc-chips");
    const list = t ? X.chips(t, T) : [];
    const key = [id, ...list].join("|");
    if (row && row.dataset.key === key) return;
    row?.remove();
    if (!list.length) return;
    row = el("div", "xc-chips");
    row.dataset.key = key;
    for (const x of list) row.appendChild(el("span", "xc-chip", x));
    const slot = headerSlot(article);
    if (slot) {
      row.style.paddingRight = `${slot.offsetWidth + 8}px`;
      slot.parentElement.after(row);
    } else [...article.querySelectorAll('[role="group"]')].pop()?.before(row);
  }

  function renderBadge(article) {
    const id = tweetIdOf(article);
    let badge = article.querySelector(":scope .xc-badge");
    // X reutiliza los <article>: una etiqueta de otro tweet se quita antes de nada.
    if (badge && badge.dataset.id !== id) {
      if (popBadge === badge) closePop();
      badge.remove(); badge = null;
    }
    const t = id ? tweets.get(id) : null;
    renderChips(article, id, t);
    if (!t) return;
    // X a veces pinta la cabecera después que el resto: si el badge cayó abajo, subirlo.
    const slot = badge && headerSlot(article);
    if (slot && slot.previousElementSibling !== badge) slot.before(badge);
    // Firma barata antes de analizar: si nada ha cambiado, no se recalcula.
    const sig = [epoch, id, t.replies, t.likes, t.quotes, t.retweets, t.limitedReplies, t.edited, t.communityNote,
      repliesTo.get(id)?.size || 0, version.get(t.authorId) || 0].join("|");
    if ((badge ? badge.dataset.sig : hiddenSig.get(article)) === sig) return;
    const { c, m } = analyze(id);
    const e = X.explain(t, c, m, T);
    const hide = c.level === "normal" && !opts.showNormal && !e.alerts.length;
    if (hide) {
      hiddenSig.set(article, sig);
      if (badge) { badge.remove(); if (popBadge === badge) closePop(); }
      return;
    }
    hiddenSig.delete(article);
    if (!badge) {
      badge = document.createElement("button");
      badge.type = "button";
      badge.className = "xc-badge";
      badge.setAttribute("aria-haspopup", "dialog");
      badge.setAttribute("aria-expanded", "false");
      badge.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); togglePopover(badge); });
      if (!placeBadge(article, badge)) return;
    }
    badge.dataset.sig = sig;
    badge.dataset.id = id;
    badge.dataset.level = c.level;
    // En las etiquetas sin icono propio la bandera va delante, en el sitio del icono de las otras.
    badge.textContent = !e.alerts.length ? e.badge : c.level === "normal" || c.level === "insuficiente" ? `⚑ ${e.badge}` : `${e.badge} ⚑`;
    badge.title = e.why[0] ? e.why[0][0].toUpperCase() + e.why[0].slice(1) : e.summary;
  }

  // ---------- Panel ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  function closePop(returnFocus) {
    if (!pop) return;
    pop.remove(); pop = null;
    if (popBadge) { popBadge.setAttribute("aria-expanded", "false"); if (returnFocus && popBadge.isConnected) popBadge.focus(); }
    popBadge = null;
  }

  function labelRow(t, c) {
    const box = el("div", "xc-label");
    box.appendChild(el("span", null, T.tr("label.ask")));
    const cur = labels.get(t.id);
    const mk = (v, txt, key) => {
      const b = el("button", "xc-vote", txt);
      b.type = "button";
      b.title = T.tr(key);
      b.setAttribute("aria-label", T.tr(key));
      b.setAttribute("aria-pressed", String(cur === v));
      b.onclick = (ev) => {
        ev.stopPropagation();
        const next = labels.get(t.id) === v ? undefined : v;
        const k = "l:" + t.id;
        if (next === undefined) { labels.delete(t.id); chrome.storage.local.remove(k); }
        else {
          labels.set(t.id, next);
          chrome.storage.local.set({ [k]: { v: next, level: c.level, z: r3(c.z), raw: r3(c.raw), replies: t.replies, likes: t.likes,
            quotes: t.quotes, retweets: t.retweets, author: t.author, created: t.createdAt, ts: Date.now() } });
        }
        box.querySelectorAll(".xc-vote").forEach((x) => x.setAttribute("aria-pressed", "false"));
        if (next !== undefined) b.setAttribute("aria-pressed", "true");
        thanks.textContent = next === undefined ? "" : T.tr("label.thanks");
      };
      return b;
    };
    box.appendChild(mk(1, "👍", "label.yes"));
    box.appendChild(mk(-1, "👎", "label.no"));
    const thanks = el("span", "xc-thanks", cur !== undefined ? T.tr("label.thanks") : "");
    box.appendChild(thanks);
    return box;
  }

  function togglePopover(badge) {
    if (pop && popBadge === badge) { closePop(true); return; }
    closePop();
    const a = analyze(badge.dataset.id);
    if (!a) return;
    const { t, c, m } = a;
    const e = X.explain(t, c, m, T);
    pop = el("div", "xc-pop");
    pop.dataset.id = badge.dataset.id;
    pop.dataset.level = c.level;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", e.title);
    pop.tabIndex = -1;

    pop.appendChild(el("div", "xc-head", `${e.icon} ${e.title}`));
    pop.appendChild(el("p", "xc-sum", e.summary));
    const section = (title, items, cls) => {
      if (!items.length) return;
      pop.appendChild(el("div", "xc-sec", title));
      const ul = el("ul", cls);
      for (const x of items) ul.appendChild(el("li", null, cap(x)));
      pop.appendChild(ul);
    };
    section(T.tr("sec.why"), e.why);
    section(T.tr("sec.alerts"), e.alerts, "xc-alerts");
    section(T.tr("sec.context"), e.context);
    if (e.basis) pop.appendChild(el("p", "xc-basis", e.basis));
    if (c.level !== "insuficiente") pop.appendChild(labelRow(t, c)); // sin clasificación no hay nada que valorar

    // Números técnicos, plegados para quien quiera calibrar.
    const det = el("details");
    det.appendChild(el("summary", null, T.tr("tech.summary")));
    const tbl = el("table");
    const rows = [
      [T.tr("tech.score"), c.z != null
        ? `z = ${T.num(c.z, 2)} (${T.tr("tech.thresholds")} ${X.CFG.zThresholds.discutido} / ${X.CFG.zThresholds.ratio}; ${T.tr("tech.effect")} ×${T.num(X.CFG.effectThresholds.discutido)} / ×${T.num(X.CFG.effectThresholds.ratio)})`
        : `raw = ${T.num(c.raw, 2)} (${T.tr("tech.thresholds")} ${T.num(X.CFG.globalThresholds.discutido)} / ${T.num(X.CFG.globalThresholds.ratio)})`],
      [T.tr("tech.replies"), `${T.num(t.replies, 0)} · ${T.num(t.likes, 0)}`],
      [T.tr("tech.quotes"), `${T.num(t.quotes, 0)} · ${T.num(t.retweets, 0)}`],
      [T.tr("tech.bookmarks"), T.num(t.bookmarks, 0)],
      [T.tr("tech.engagement"), m.engagementRate == null ? "–" : T.num(m.engagementRate * 100, 2) + " %"],
      [T.tr("tech.loaded"), m.loadedReplies],
    ];
    for (const [k, v] of rows) { const tr = tbl.insertRow(); tr.insertCell().textContent = k; tr.insertCell().textContent = String(v); }
    det.appendChild(tbl);
    pop.appendChild(det);

    document.body.appendChild(pop);
    popBadge = badge;
    badge.setAttribute("aria-expanded", "true");
    place();
    pop.focus({ preventScroll: true });
  }

  // Debajo del badge si cabe; si no, encima. Nunca fuera de la ventana.
  function place() {
    if (!pop || !popBadge) return;
    const r = popBadge.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    const below = r.bottom + 6 + h <= vh || r.top - 6 - h < 0;
    pop.style.left = `${window.scrollX + left}px`;
    pop.style.top = `${window.scrollY + (below ? r.bottom + 6 : r.top - 6 - h)}px`;
  }

  document.addEventListener("click", (e) => {
    if (pop && !pop.contains(e.target) && e.target !== popBadge) closePop();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop) closePop(true); }, true);
  window.addEventListener("resize", () => place());

  // ---------- Bucle de render ----------
  function render() {
    renderQueued = false;
    // Si X ha reciclado el tweet, el panel se queda huérfano: cerrarlo.
    if (pop && popBadge && !popBadge.isConnected) closePop();
    document.querySelectorAll('article[data-testid="tweet"]').forEach(renderBadge);
  }
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(render);
  }

  const startObserver = () => new MutationObserver((muts) => {
    // Ignorar las mutaciones causadas por los propios badges.
    if (muts.every((mu) => [...mu.addedNodes, ...mu.removedNodes].every((n) => n.classList?.contains("xc-badge") || n.classList?.contains("xc-chips")))) return;
    queueRender();
  }).observe(document.body, { childList: true, subtree: true });
  if (document.body) startObserver();
  else document.addEventListener("DOMContentLoaded", startObserver);

  // ---------- Popup ----------
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type === "export") {
      reply([...tweets.values()].map((t) => {
        const a = analyze(t.id);
        const { text, ...rest } = t; // el texto de otros usuarios no sale del navegador en el CSV
        return { ...rest, level: a.c.level, raw: r3(a.c.raw), z: r3(a.c.z), label: labels.get(t.id) ?? "",
          engagementRate: r3(a.m.engagementRate), viewsPerHour: Math.round(a.m.viewsPerHour || 0), duplicateReplies: a.m.duplicateReplies };
      }));
    } else if (msg?.type === "stats") {
      reply({ tweets: tweets.size, authors: bases.size, diag });
    }
  });

  if (typeof module !== "undefined") module.exports = { ingest, render, analyze };
})();
