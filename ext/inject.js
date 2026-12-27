// Mundo MAIN: lee las respuestas GraphQL que la página ya pide (no hace peticiones propias)
// y envía al content script solo los registros compactos de tweets.
(() => {
  const { collectTweets } = window.XExtract;
  try { delete window.XExtract; } catch (_) {} // no dejar rastro global en la página
  // Solo operaciones de lectura de timelines y tweets; se ignoran mutaciones y el resto.
  const OPS = new Set(["HomeTimeline", "HomeLatestTimeline", "TweetDetail", "UserTweets", "UserTweetsAndReplies", "UserOriginalsTimeline",
    "UserMedia", "SearchTimeline", "ListLatestTweetsTimeline", "TweetResultByRestId", "TweetResultsByRestIds",
    "Likes", "Bookmarks", "CommunityTweetsTimeline"]);
  const RE = /(?:\/i\/api|api\.x\.com)\/graphql\/[^/]+\/(\w+)/;
  const opOf = (url) => { const m = String(url).match(RE); return m && OPS.has(m[1]) ? m[1] : null; };

  const emit = (op, data) => {
    try {
      // Se envía aunque no haya tweets: el popup lo usa para detectar cambios de formato de X.
      window.postMessage({ __xconflict: 1, op, tweets: collectTweets(data) }, location.origin);
    } catch (_) { /* un JSON inesperado no debe romper la página */ }
  };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const op = opOf(typeof args[0] === "string" ? args[0] : args[0]?.url || args[0]);
      if (op) res.clone().json().then((d) => emit(op, d), () => {});
    } catch (_) {}
    return res;
  };

  const urls = new WeakMap();
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    urls.set(this, url);
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const op = opOf(urls.get(this) || "");
    if (op) {
      this.addEventListener("load", () => {
        try {
          const rt = this.responseType;
          const d = rt === "json" ? this.response : rt === "" || rt === "text" ? JSON.parse(this.responseText) : null;
          if (d) emit(op, d);
        } catch (_) {}
      });
    }
    return send.apply(this, args);
  };
})();
