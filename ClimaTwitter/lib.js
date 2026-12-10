// Lógica pura: extracción de tweets del JSON GraphQL de X y métricas.
// Se carga en ambos mundos (MAIN para extraer, aislado para puntuar) y en Node para tests.
(function (root) {
  const CFG = {
    minInteractions: 50,      // por debajo no se clasifica
    minBaselineSamples: 8,    // tweets del autor necesarios para usar su línea base
    maxBaselineSamples: 60,
    // Umbrales provisionales: calibrar etiquetando tweets a mano.
    globalThresholds: { discutido: -1.4, ratio: -0.7 },
    // Ajustados con simulación (ruido lognormal σ=0,5): ~6 % "discutido" y ~0 % "polémico" sin conflicto real.
    zThresholds: { discutido: 1.75, ratio: 3.0 },
    // Además de la z, exige un efecto visible: respuestas/likes frente a lo habitual del autor.
    effectThresholds: { discutido: 2.0, ratio: 3.5 },
    // Sin línea base del autor, "Polémico" exige también citas altas: evita que las preguntas
    // ("¿qué opináis?"), que reciben muchas respuestas pero pocas citas, salgan como polémicas.
    globalQuoteGate: 0.5,     // (citas+1)/(RT+5)
    provisionalHours: 2,
    minBaselineAgeHours: 12,  // un tweet entra en la base cuando sus contadores ya han madurado
    newAccountDays: 90,
    dupMinGroup: 3,           // respuestas iguales de autores distintos para avisar
    dupMinLen: 20,
  };

  const get = (o, path) => path.reduce((a, k) => (a == null ? undefined : a[k]), o);
  const int = (v) => (Number.isFinite(+v) ? +v : 0);

  const isEnvelope = (n) => n && n.__typename === "TweetWithVisibilityResults" && n.tweet;

  // Devuelve un registro compacto o null si el nodo no es un tweet con métricas.
  function extractTweet(node) {
    const env = isEnvelope(node) ? node : null;
    const t = env ? node.tweet : node;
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
      // limitedActionResults suele ir en el envoltorio y lo usa X también para restricciones por normas.
      limitedReplies: !!(env?.limitedActionResults || t.limitedActionResults || L.conversation_control || t.conversation_control),
      edited: (get(t, ["edit_control", "edit_tweet_ids"]) || get(t, ["edit_control", "edit_control_initial", "edit_tweet_ids"]) || []).length > 1,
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

  // Normaliza un registro recibido por postMessage. La página (u otra extensión) puede falsificarlo:
  // tipos estrictos, ids numéricos, textos acotados. Devuelve null si no es válido.
  const ID = /^\d{1,25}$/;
  const cnt = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : null);
  function sanitize(o) {
    if (!o || typeof o !== "object" || typeof o.id !== "string" || !ID.test(o.id)) return null;
    const n = { replies: cnt(o.replies), retweets: cnt(o.retweets), quotes: cnt(o.quotes), likes: cnt(o.likes), bookmarks: cnt(o.bookmarks) };
    if (Object.values(n).some((v) => v == null)) return null;
    const optId = (v) => (typeof v === "string" && ID.test(v) ? v : null);
    return {
      id: o.id,
      conversationId: optId(o.conversationId) || o.id,
      author: typeof o.author === "string" && /^\w{1,30}$/.test(o.author) ? o.author : null,
      authorId: optId(o.authorId),
      authorCreatedAt: str(o.authorCreatedAt, 40),
      followers: cnt(o.followers),
      verified: o.verified === true,
      createdAt: str(o.createdAt, 40),
      text: str(o.text, 4000) || "",
      ...n,
      views: cnt(o.views),
      inReplyTo: optId(o.inReplyTo),
      isRetweet: false,
      isQuote: o.isQuote === true,
      limitedReplies: o.limitedReplies === true,
      edited: o.edited === true,
      communityNote: o.communityNote === true,
      lang: str(o.lang, 10),
    };
  }

  function rawConflict(t) {
    const rl = Math.log((t.replies + 1) / (t.likes + 5));
    const qr = Math.log((t.quotes + 1) / (t.retweets + 5));
    return 0.6 * rl + 0.4 * qr;
  }

  // Solo tweets originales, con volumen y con contadores ya maduros, alimentan la línea base.
  function eligibleForBaseline(t, now = Date.now()) {
    if (t.inReplyTo || interactions(t) < CFG.minInteractions) return false;
    const age = hoursSince(t.createdAt, now);
    return age != null && age >= CFG.minBaselineAgeHours;
  }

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

  // `preStats` (opcional): estadísticas ya calculadas por quien llama (caché); si se pasa, se ignora authorSamples.
  function classify(t, authorSamples, now = Date.now(), preStats) {
    const raw = rawConflict(t);
    const age = hoursSince(t.createdAt, now);
    const res = { raw, z: null, basis: null, ref: null, level: "insuficiente", ageHours: age, provisional: age != null && age < CFG.provisionalHours };
    if (interactions(t) < CFG.minInteractions) return res;
    const b = preStats !== undefined ? preStats : baselineStats(authorSamples, t.id);
    if (b) {
      res.z = (raw - b.mu) / b.sd;
      res.basis = `autor (n=${b.n})`;
      res.ref = b;
      const byZ = res.z >= CFG.zThresholds.ratio ? 2 : res.z >= CFG.zThresholds.discutido ? 1 : 0;
      // Efecto visible por respuestas O por citas (el "dunk" por citas también es conflicto).
      const e = CFG.effectThresholds;
      const lvl = (k) => (k >= e.ratio ? 2 : k >= e.discutido ? 1 : 0);
      let byEffect = 2;
      if (b.rl != null || b.qr != null) {
        const kr = b.rl != null ? (t.replies / Math.max(t.likes, 1)) / Math.max(b.rl, 0.01) : 0;
        const kq = b.qr != null && t.quotes + t.retweets >= 10 ? (t.quotes / Math.max(t.retweets, 1)) / Math.max(b.qr, 0.05) : 0;
        byEffect = Math.max(lvl(kr), lvl(kq));
      }
      res.level = ["normal", "discutido", "ratio"][Math.min(byZ, byEffect)];
    } else {
      res.basis = "global";
      const g = CFG.globalThresholds;
      res.level = raw >= g.ratio ? "ratio" : raw >= g.discutido ? "discutido" : "normal";
      if (res.level === "ratio" && (t.quotes + 1) / (t.retweets + 5) < CFG.globalQuoteGate) res.level = "discutido";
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
        // Textos largos, de autores distintos y sin contar al propio autor del tweet.
        if (k.length >= CFG.dupMinLen && r.authorId !== t.authorId) {
          if (!groups.has(k)) groups.set(k, new Set());
          groups.get(k).add(r.authorId || r.id);
        }
        const c = Date.parse(r.authorCreatedAt), p = Date.parse(r.createdAt);
        if (Number.isFinite(c) && Number.isFinite(p)) {
          known++;
          if ((p - c) / 8.64e7 < CFG.newAccountDays) fresh++;
        }
      }
      for (const who of groups.values()) if (who.size >= CFG.dupMinGroup) m.duplicateReplies += who.size;
      m.newAccountReplyShare = known ? fresh / known : null;
    }
    return m;
  }

  // ---------- Capa de explicación (textos en locales.js) ----------
  // T = XCI18n.makeT(lang): { tr(key, vars), num(v, d), compact(v) }
  const ICONS = { ratio: "🔥", discutido: "⚠️", normal: "✓", insuficiente: "·" };

  function per(T, kind, count, ratio) {
    if (count === 0) return T.tr(`why.${kind}.none`);
    if (ratio >= 0.9 && ratio < 1.15) return T.tr(`why.${kind}.equal`);
    if (ratio >= 1) { const x = Math.round(ratio * 10) / 10; return T.tr(`why.${kind}.more`, { x: T.num(x), count: x }); }
    return T.tr(`why.${kind}.less`, { x: T.num(1 / ratio, 0) });
  }
  function vsUsual(T, value, usual) {
    if (usual == null) return "";
    if (usual <= 0) return value > 0 ? " · " + T.tr("vs.usualNone") : "";
    const k = value / usual;
    if (k >= 2) return " · " + T.tr("vs.times", { k: T.num(k, k < 10 ? 1 : 0) });
    if (k >= 1.1) return " · " + T.tr("vs.more", { p: Math.round((k - 1) * 100) });
    if (k > 0.9) return " · " + T.tr("vs.same");
    return " · " + T.tr("vs.less", { p: Math.round((1 - k) * 100) });
  }

  function alerts(t, m, T) {
    const out = [];
    if (t.limitedReplies) out.push(T.tr("alert.limited"));
    if (t.communityNote) out.push(T.tr("alert.note"));
    if (t.edited) out.push(T.tr("alert.edited"));
    if (m.accountAgeDays != null && m.accountAgeDays < CFG.newAccountDays)
      out.push(T.tr("alert.newAccount", { count: Math.round(m.accountAgeDays) }));
    if (m.duplicateReplies >= CFG.dupMinGroup) out.push(T.tr("alert.duplicates", { count: m.duplicateReplies }));
    if (m.newAccountReplyShare != null && m.loadedReplies >= 10 && m.newAccountReplyShare > 0.4)
      out.push(T.tr("alert.newShare", { p: Math.round(m.newAccountReplyShare * 100), d: CFG.newAccountDays }));
    return out;
  }

  function explain(t, c, m, T) {
    const lv = c.level;
    const ref = c.ref;
    const why = [];
    if (lv !== "insuficiente") {
      const rl = t.replies / Math.max(t.likes, 1);
      why.push(per(T, "replies", t.replies, rl) + (t.replies ? vsUsual(T, rl, ref?.rl) : ""));
      if (t.quotes + t.retweets >= 10) {
        const qr = t.quotes / Math.max(t.retweets, 1);
        why.push(per(T, "quotes", t.quotes, qr) + (t.quotes ? vsUsual(T, qr, ref?.qr) : ""));
      }
    }
    const context = [];
    if (t.views != null)
      context.push(T.tr("ctx.views", { v: T.compact(t.views) }) + (m.viewsPerHour ? " " + T.tr("ctx.perHour", { v: T.compact(m.viewsPerHour) }) : ""));
    // Umbrales orientativos, sin calibrar.
    if (t.likes >= 20 && m.bookmarkRatio >= 0.5) context.push(T.tr("ctx.bookmarks"));
    if (t.likes >= 20 && m.amplification >= 0.4) context.push(T.tr("ctx.amplification"));

    const who = t.author ? `@${t.author}` : T.tr("basis.theAccount");
    let basis = lv === "insuficiente" ? "" : ref ? T.tr("basis.ref", { count: ref.n, who }) : T.tr("basis.noRef", { who });
    if (c.provisional && c.ageHours != null) {
      const age = c.ageHours < 1 ? `${Math.round(c.ageHours * 60)} min` : `${Math.round(c.ageHours)} h`;
      basis += " " + T.tr("basis.provisional", { age });
    }
    return {
      icon: ICONS[lv],
      title: T.tr(`level.${lv}.title`),
      badge: lv === "normal" ? T.tr("level.normal.badge") : `${ICONS[lv]} ${T.tr(`level.${lv}.title`)}`,
      summary: T.tr(`level.${lv}.text`, { min: CFG.minInteractions }),
      why, context, alerts: alerts(t, m, T), basis: basis.trim(),
    };
  }

  const api = { CFG, extractTweet, collectTweets, sanitize, rawConflict, sampleOf, eligibleForBaseline, baselineStats, classify, extraMetrics, alerts, explain, normText, interactions };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XConflict = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
