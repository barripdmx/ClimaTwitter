// Mundo MAIN: lee las respuestas GraphQL que la página ya pide (no hace peticiones propias)
// y envía al content script solo los registros compactos de tweets.
(() => {
  const { collectTweets } = window.XConflict;
  const RE = /\/i\/api\/graphql\/[^/]+\/(\w+)/;

  const emit = (op, data) => {
    try {
      const tweets = collectTweets(data);
      if (tweets.length) window.postMessage({ __xconflict: 1, op, tweets }, location.origin);
    } catch (_) { /* un JSON inesperado no debe romper la página */ }
  };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || String(args[0]);
      const m = url.match(RE);
      if (m) res.clone().json().then((d) => emit(m[1], d), () => {});
    } catch (_) {}
    return res;
  };

  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__xcUrl = String(url);
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const m = this.__xcUrl && this.__xcUrl.match(RE);
    if (m) {
      this.addEventListener("load", () => {
        try {
          const rt = this.responseType;
          const d = rt === "json" ? this.response : rt === "" || rt === "text" ? JSON.parse(this.responseText) : null;
          if (d) emit(m[1], d);
        } catch (_) {}
      });
    }
    return send.apply(this, args);
  };
})();
