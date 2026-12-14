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
    if (!t || typeof t !== "object" || !t.rest_id || !t.legacy) return null;
    const L = t.legacy;
    // Sin alguno de los cuatro contadores no se puede puntuar: mejor no contarlo que tratarlo como cero.
    if (["favorite_count", "reply_count", "retweet_count", "quote_count"].some((k) => typeof L[k] !== "number")) return null;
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
