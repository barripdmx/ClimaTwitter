// Extracción de tweets del JSON GraphQL de X. Es lo único que se carga en el mundo MAIN.
// Va aparte de lib.js porque Chrome inyecta cada archivo una sola vez por página:
// si los dos mundos piden el mismo, uno se queda sin él.
(function (root) {
  const get = (o, path) => path.reduce((a, k) => (a == null ? undefined : a[k]), o);
  const int = (v) => (Number.isFinite(+v) ? +v : 0);

  const isEnvelope = (n) => n && n.__typename === "TweetWithVisibilityResults" && n.tweet;

  // Devuelve un registro compacto o null si el nodo no es un tweet con métricas.
  function extractTweet(node) {
    const env = isEnvelope(node) ? node : null;
    const t = env ? node.tweet : node;
    if (!t || typeof t !== "object" || !t.rest_id || !(t.legacy || t.counts)) return null;
    // Dos formatos: el clásico (todo en legacy) y el visto sin sesión (counts, details, reply_to_results).
    const L = t.legacy || {};
    const C = t.counts || L;
    const D = t.details || {};
    // Sin alguno de los cuatro contadores no se puede puntuar: mejor no contarlo que tratarlo como cero.
    if (["favorite_count", "reply_count", "retweet_count", "quote_count"].some((k) => typeof C[k] !== "number")) return null;
    const u = get(t, ["core", "user_results", "result"]) || {};
    const uL = u.legacy || {};
    const uC = u.core || {}; // X movió screen_name/created_at a user.core en 2025; se aceptan ambos
    const reply = L.in_reply_to_status_id_str || get(t, ["reply_to_results", "rest_id"]) || null;
    const views = parseInt(get(t, ["views", "count"]), 10);
    const noteText = get(t, ["note_tweet", "note_tweet_results", "result", "text"]);
    return {
      id: String(t.rest_id),
      conversationId: L.conversation_id_str || reply || String(t.rest_id),
      author: uC.screen_name || uL.screen_name || null,
      authorId: u.rest_id || L.user_id_str || null,
      authorCreatedAt: uC.created_at || uL.created_at || null,
      followers: uL.followers_count ?? u.relationship_counts?.followers ?? null,
      verified: !!(u.is_blue_verified || u.verification?.is_blue_verified),
      createdAt: L.created_at || (Number.isFinite(D.created_at_ms) ? new Date(D.created_at_ms).toUTCString() : null),
      text: noteText || L.full_text || D.full_text || "",
      replies: int(C.reply_count),
      retweets: int(C.retweet_count),
      quotes: int(C.quote_count),
      likes: int(C.favorite_count),
      bookmarks: int(C.bookmark_count),
      views: Number.isFinite(views) ? views : null,
      inReplyTo: reply,
      isRetweet: !!(L.retweeted_status_result || t.retweeted_status_result),
      isQuote: !!(L.is_quote_status || t.quoted_status_result),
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
        if (tw && !tw.isRetweet) { // el RT es un envoltorio; el original se recoge al bajar
          // El tweet interior de un envoltorio se visita después y no lleva la restricción: conservarla.
          if (out.get(tw.id)?.limitedReplies) tw.limitedReplies = true;
          out.set(tw.id, tw);
        }
      }
      for (const k in n) {
        const v = n[k];
        if (v && typeof v === "object") stack.push(v);
      }
    }
    return [...out.values()];
  }

  const api = { extractTweet, collectTweets };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XExtract = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
