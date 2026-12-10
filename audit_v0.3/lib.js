// Lógica pura: extracción de tweets del JSON GraphQL de X y métricas.
// Se carga en ambos mundos (MAIN para extraer, aislado para puntuar) y en Node para tests.
(function (root) {
  const CFG = {
    minInteractions: 50,      // por debajo no se clasifica
    minBaselineSamples: 8,    // tweets del autor necesarios para usar su línea base
    maxBaselineSamples: 60,
    // Umbrales provisionales: calibrar etiquetando tweets a mano.
    globalThresholds: { discutido: -1.4, ratio: -0.7 },
    zThresholds: { discutido: 1.0, ratio: 2.0 },
    // Además de la z, exige un efecto visible: respuestas/likes frente a lo habitual del autor.
    effectThresholds: { discutido: 1.5, ratio: 3.0 },
    provisionalHours: 2,
    newAccountDays: 90,
  };

  const get = (o, path) => path.reduce((a, k) => (a == null ? undefined : a[k]), o);
  const int = (v) => (Number.isFinite(+v) ? +v : 0);

  function unwrap(node) {
    if (node && node.__typename === "TweetWithVisibilityResults" && node.tweet) return node.tweet;
    return node;
  }

  // Devuelve un registro compacto o null si el nodo no es un tweet con métricas.
  function extractTweet(node) {
    const t = unwrap(node);
    if (!t || typeof t !== "object" || !t.rest_id || !t.legacy) return null;
    const L = t.legacy;
    if (typeof L.favorite_count !== "number") return null;
    const u = get(t, ["core", "user_results", "result"]) || {};
    const uL = u.legacy || {};
    const uC = u.core || {}; // X movió screen_name/created_at a user.core en 2025; se aceptan ambos
    const views = parseInt(get(t, ["views", "count"]), 10);
    const noteText = get(t, ["note_tweet", "note_tweet_results", "result", "text"]);
    return {
      id: String(t.rest_id),
      conversationId: L.conversation_id_str || String(t.rest_id),
      author: uC.screen_name || uL.screen_name || null,
      authorId: u.rest_id || L.user_id_str || null,
      authorCreatedAt: uC.created_at || uL.created_at || null,
      followers: uL.followers_count ?? null,
      verified: !!u.is_blue_verified,
      createdAt: L.created_at || null,
      text: noteText || L.full_text || "",
      replies: int(L.reply_count),
      retweets: int(L.retweet_count),
      quotes: int(L.quote_count),
      likes: int(L.favorite_count),
      bookmarks: int(L.bookmark_count),
      views: Number.isFinite(views) ? views : null,
      inReplyTo: L.in_reply_to_status_id_str || null,
      isRetweet: !!L.retweeted_status_result,
      isQuote: !!L.is_quote_status,
      limitedReplies: !!(t.limitedActionResults || L.conversation_control || t.conversation_control),
      edited: (get(t, ["edit_control", "edit_tweet_ids"]) || []).length > 1,
      communityNote: !!t.birdwatch_pivot,
      lang: L.lang || null,
    };
  }

  // Recorre todo el JSON (iterativo) y devuelve los tweets encontrados, deduplicados.
  function collectTweets(json) {
    const out = new Map();
    const stack = [json];
    while (stack.length) {
      const n = stack.pop();
      if (!n || typeof n !== "object") continue;
      if (!Array.isArray(n)) {
        const tw = extractTweet(n);
        if (tw && !tw.isRetweet) out.set(tw.id, tw); // el RT es un envoltorio; el original se recoge al bajar
      }
      for (const k in n) {
        const v = n[k];
        if (v && typeof v === "object") stack.push(v);
      }
    }
    return [...out.values()];
  }

  const interactions = (t) => t.replies + t.retweets + t.quotes + t.likes;

  function rawConflict(t) {
    const rl = Math.log((t.replies + 1) / (t.likes + 5));
    const qr = Math.log((t.quotes + 1) / (t.retweets + 5));
    return 0.6 * rl + 0.4 * qr;
  }

  // Solo tweets originales (no respuestas) con volumen suficiente alimentan la línea base.
  const eligibleForBaseline = (t) => !t.inReplyTo && interactions(t) >= CFG.minInteractions;

  // Lo que se guarda por tweet en la línea base. Los valores antiguos (solo número) siguen valiendo.
  const sampleOf = (t) => ({ r: rawConflict(t), rl: t.replies / Math.max(t.likes, 1), qr: t.quotes / Math.max(t.retweets, 1) });
  const median = (a) => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

  function baselineStats(samples, excludeId) {
    const vals = [];
    for (const [id, v] of Object.entries(samples || {})) if (id !== excludeId) vals.push(typeof v === "number" ? { r: v } : v);
    if (vals.length < CFG.minBaselineSamples) return null;
    // Mediana + MAD: robusto frente a los propios ratios del autor que contaminan su base.
    const raws = vals.map((v) => v.r);
    const mu = median(raws);
    const sd = 1.4826 * median(raws.map((v) => Math.abs(v - mu)));
    const rl = vals.filter((v) => v.rl != null).map((v) => v.rl);
    const qr = vals.filter((v) => v.qr != null).map((v) => v.qr);
    return { mu, sd: Math.max(sd, 0.15), n: vals.length, rl: rl.length ? median(rl) : null, qr: qr.length ? median(qr) : null };
  }

  function hoursSince(dateStr, now) {
    const ts = Date.parse(dateStr);
    return Number.isFinite(ts) ? Math.max((now - ts) / 3.6e6, 0.01) : null;
  }

  function classify(t, authorSamples, now = Date.now()) {
    const raw = rawConflict(t);
    const age = hoursSince(t.createdAt, now);
    const res = { raw, z: null, basis: null, ref: null, level: "insuficiente", ageHours: age, provisional: age != null && age < CFG.provisionalHours };
    if (interactions(t) < CFG.minInteractions) return res;
    const b = baselineStats(authorSamples, t.id);
    if (b) {
      res.z = (raw - b.mu) / b.sd;
      res.basis = `autor (n=${b.n})`;
      res.ref = b;
      const byZ = res.z >= CFG.zThresholds.ratio ? 2 : res.z >= CFG.zThresholds.discutido ? 1 : 0;
      let byEffect = 2;
      if (b.rl != null) {
        const k = (t.replies / Math.max(t.likes, 1)) / Math.max(b.rl, 0.01);
        const e = CFG.effectThresholds;
        byEffect = k >= e.ratio ? 2 : k >= e.discutido ? 1 : 0;
      }
      res.level = ["normal", "discutido", "ratio"][Math.min(byZ, byEffect)];
    } else {
      res.basis = "global";
      const g = CFG.globalThresholds;
      res.level = raw >= g.ratio ? "ratio" : raw >= g.discutido ? "discutido" : "normal";
    }
    return res;
  }

  function normText(s) {
    return (s || "")
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, "")
      .replace(/@\w+/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  // Métricas de contexto. `replies` = respuestas a este tweet que ya estén cargadas.
  function extraMetrics(t, replies = [], now = Date.now()) {
    const age = hoursSince(t.createdAt, now);
    const m = {
      engagementRate: t.views ? (interactions(t) + t.bookmarks) / t.views : null,
      bookmarkRatio: t.bookmarks / (t.likes + 1),
      amplification: t.retweets / (t.likes + 1),
      viewsPerHour: t.views != null && age ? t.views / age : null,
      ageHours: age,
      accountAgeDays: null,
      loadedReplies: replies.length,
      duplicateReplies: 0,
      newAccountReplyShare: null,
    };
    const created = Date.parse(t.authorCreatedAt);
    const posted = Date.parse(t.createdAt);
    if (Number.isFinite(created) && Number.isFinite(posted)) m.accountAgeDays = (posted - created) / 8.64e7;

    if (replies.length) {
      const groups = new Map();
      let fresh = 0, known = 0;
      for (const r of replies) {
        const k = normText(r.text);
        if (k.length >= 10) groups.set(k, (groups.get(k) || 0) + 1);
        const c = Date.parse(r.authorCreatedAt), p = Date.parse(r.createdAt);
        if (Number.isFinite(c) && Number.isFinite(p)) {
          known++;
          if ((p - c) / 8.64e7 < CFG.newAccountDays) fresh++;
        }
      }
      for (const n of groups.values()) if (n > 1) m.duplicateReplies += n;
      m.newAccountReplyShare = known ? fresh / known : null;
    }
    return m;
  }

  // ---------- Capa de explicación en lenguaje natural ----------
  const LEVELS = {
    ratio: { icon: "🔥", title: "Polémico",
      text: "Recibe muchas más respuestas y citas que apoyos. Suele indicar que la gente responde para discrepar o criticar." },
    discutido: { icon: "⚠️", title: "Discutido",
      text: "Tiene más respuestas y citas de lo habitual. Hay debate, aunque no necesariamente rechazo." },
    normal: { icon: "✓", title: "Reacción normal",
      text: "Las respuestas y citas están en proporción a los apoyos que recibe." },
    insuficiente: { icon: "·", title: "Pocos datos",
      text: `Tiene menos de ${CFG.minInteractions} interacciones; todavía no se puede valorar.` },
  };

  const es = (v, d = 1) => v.toLocaleString("es-ES", { maximumFractionDigits: d });
  const big = (v) => v >= 1e6 ? es(v / 1e6) + " M" : v >= 1e3 ? es(v / 1e3, 0) + " mil" : es(v, 0);

  // "2,7 respuestas por cada me gusta" o "1 respuesta por cada 12 me gusta"
  function per(ratio, [a1, aN], [b1, bN]) {
    if (ratio >= 1) return `${es(ratio)} ${ratio < 1.05 ? a1 : aN} por cada ${b1}`;
    if (ratio <= 0) return `ninguna ${a1} por ${bN}`;
    return `1 ${a1} por cada ${es(1 / ratio, 0)} ${bN}`;
  }
  function vsUsual(value, usual) {
    if (usual == null) return "";
    if (usual <= 0) return value > 0 ? " · lo habitual en la cuenta es casi ninguna" : "";
    const k = value / usual;
    if (k >= 2) return ` · ${es(k, k < 10 ? 1 : 0)} veces lo habitual en la cuenta`;
    if (k >= 1.1) return ` · un ${Math.round((k - 1) * 100)} % más de lo habitual en la cuenta`;
    if (k > 0.9) return " · igual que lo habitual en la cuenta";
    return ` · un ${Math.round((1 - k) * 100)} % menos de lo habitual en la cuenta`;
  }

  // Avisos explicados. `short` decide si se pinta ⚑ en el badge.
  function alerts(t, m) {
    const out = [];
    if (t.limitedReplies) out.push("El autor ha limitado quién puede responder, así que las respuestas no son comparables.");
    if (t.communityNote) out.push("Tiene una nota de la comunidad.");
    if (t.edited) out.push("El tweet se ha editado después de publicarse.");
    if (m.accountAgeDays != null && m.accountAgeDays < CFG.newAccountDays)
      out.push(`La cuenta del autor se creó hace solo ${Math.round(m.accountAgeDays)} días.`);
    if (m.duplicateReplies >= 3)
      out.push(`${m.duplicateReplies} respuestas dicen exactamente lo mismo: posible respuesta coordinada.`);
    if (m.newAccountReplyShare != null && m.loadedReplies >= 10 && m.newAccountReplyShare > 0.4)
      out.push(`${Math.round(m.newAccountReplyShare * 100)} % de las respuestas cargadas vienen de cuentas de menos de 3 meses.`);
    return out;
  }

  function explain(t, c, m) {
    const L = LEVELS[c.level];
    const ref = c.ref;
    const why = [];
    if (c.level !== "insuficiente") {
      const rl = t.replies / Math.max(t.likes, 1);
      why.push(per(rl, ["respuesta", "respuestas"], ["me gusta", "me gusta"]) + vsUsual(rl, ref?.rl));
      if (t.quotes + t.retweets >= 10) {
        const qr = t.quotes / Math.max(t.retweets, 1);
        why.push(per(qr, ["cita", "citas"], ["retuit", "retuits"]) + vsUsual(qr, ref?.qr));
      }
    }
    const context = [];
    if (t.views != null)
      context.push(`${big(t.views)} visualizaciones` + (m.viewsPerHour ? ` (unas ${big(m.viewsPerHour)} por hora)` : ""));
    // Umbrales orientativos, sin calibrar.
    if (t.likes >= 20 && m.bookmarkRatio >= 0.5) context.push("Mucha gente lo guarda: suele ser contenido útil o de consulta.");
    if (t.likes >= 20 && m.amplification >= 0.4) context.push("Se comparte mucho en proporción a los me gusta.");

    const who = t.author ? `@${t.author}` : "la cuenta";
    let basis = c.level === "insuficiente" ? "" : ref
      ? `Comparado con ${ref.n} tweets anteriores de ${who} que has visto.`
      : `Aún has visto pocos tweets de ${who}; se compara con una referencia general sin calibrar.`;
    if (c.provisional && c.ageHours != null)
      basis += ` Publicado hace ${c.ageHours < 1 ? Math.round(c.ageHours * 60) + " min" : es(c.ageHours, 0) + " h"}: la valoración puede cambiar.`;

    return { icon: L.icon, title: L.title, summary: L.text, why, context, alerts: alerts(t, m), basis: basis.trim() };
  }

  const api = { CFG, LEVELS, extractTweet, collectTweets, rawConflict, sampleOf, eligibleForBaseline, baselineStats, classify, extraMetrics, alerts, explain, normText, interactions };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XConflict = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
