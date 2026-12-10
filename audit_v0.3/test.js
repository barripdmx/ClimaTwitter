const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM } = require("jsdom");
const X = require("../ext/lib.js");

const now = Date.parse("2026-12-09T12:00:00Z");
const ago = (h) => new Date(now - h * 3.6e6).toUTCString();
let n = 1000;
const user = (id, name, created = "Mon Jan 01 00:00:00 +0000 2018") => ({
  result: { __typename: "User", rest_id: id, is_blue_verified: true, core: { screen_name: name, created_at: created }, legacy: { followers_count: 5000 } },
});
function tw({ id = String(++n), u = user("1", "autor"), likes, rts, replies, quotes, h = 24, reply = null, text = "texto", bm = 3 }) {
  return {
    __typename: "Tweet", rest_id: id, core: { user_results: u }, views: { count: String(likes * 40), state: "EnabledWithCount" },
    legacy: { favorite_count: likes, retweet_count: rts, reply_count: replies, quote_count: quotes, bookmark_count: bm,
      created_at: ago(h), full_text: text, conversation_id_str: reply || id, in_reply_to_status_id_str: reply, user_id_str: u.result.rest_id, lang: "es" },
  };
}
const entry = (t) => ({ content: { itemContent: { tweet_results: { result: t } } } });

// 10 tweets normales del autor -> línea base
const normals = Array.from({ length: 10 }, (_, i) => tw({ likes: 400 + i * 30, rts: 60, replies: 20 + i, quotes: 6 }));
const ratioT = tw({ id: "9001", likes: 300, rts: 20, replies: 600, quotes: 90 });
const hidden = { __typename: "TweetWithVisibilityResults", tweet: tw({ id: "9002", likes: 500, rts: 70, replies: 25, quotes: 5 }) };
const rtWrapper = tw({ id: "9003", likes: 0, rts: 0, replies: 0, quotes: 0 });
rtWrapper.legacy.retweeted_status_result = { result: tw({ id: "9004", u: user("2", "otro"), likes: 1000, rts: 100, replies: 1200, quotes: 300 }) };
const fresh = user("3", "nueva", ago(24 * 10));
const replies = Array.from({ length: 12 }, (_, i) =>
  tw({ u: i < 6 ? fresh : user(String(50 + i), "r" + i), likes: 1, rts: 0, replies: 0, quotes: 0, reply: "9001", h: 5,
       text: i < 5 ? "@autor Esto es MENTIRA, borra el tweet ya!!" : "respuesta distinta número " + i }));

const json = { data: { home: { home_timeline_urt: { instructions: [{ type: "TimelineAddEntries",
  entries: [...normals, ratioT, hidden, rtWrapper, ...replies].map(entry) }] } } } };

// --- lib ---
const all = X.collectTweets(json);
const ids = new Set(all.map((t) => t.id));
assert(ids.has("9002"), "desenvuelve TweetWithVisibilityResults");
assert(ids.has("9004") && !ids.has("9003"), "usa el original del RT, no el envoltorio");
assert.strictEqual(all.length, 10 + 1 + 1 + 1 + 12);
const byId = Object.fromEntries(all.map((t) => [t.id, t]));
assert.strictEqual(byId["9001"].author, "autor");

const samples = {};
for (const t of all) if (t.authorId === "1" && X.eligibleForBaseline(t)) samples[t.id] = X.sampleOf(t);
const cR = X.classify(byId["9001"], samples, now);
const cN = X.classify(byId["9002"], samples, now);
console.log("ratio:", cR, "\nnormal:", cN);
assert.strictEqual(cR.level, "ratio");
assert.strictEqual(cN.level, "normal");
assert.strictEqual(X.classify(byId["9004"], {}, now).level, "ratio", "sin línea base usa umbral global");
assert.strictEqual(X.classify(replies[0] && byId[all.find((t) => t.inReplyTo).id], {}, now).level, "insuficiente");

const reps = all.filter((t) => t.inReplyTo === "9001");
const m = X.extraMetrics(byId["9001"], reps, now);
console.log("métricas:", m);
assert.strictEqual(m.duplicateReplies, 5);
assert.strictEqual(m.newAccountReplyShare, 0.5);

const ex = X.explain(byId["9001"], cR, m);
console.log("explicación:", ex);
assert.strictEqual(ex.title, "Polémico");
assert(/^2 respuestas por cada me gusta · \d+ veces lo habitual/.test(ex.why[0]), ex.why[0]);
assert(ex.alerts.some((a) => a.includes("dicen exactamente lo mismo")));
assert.strictEqual(X.explain(byId["9002"], cN, X.extraMetrics(byId["9002"], [], now)).why[0].startsWith("1 respuesta por cada"), true);
// compatibilidad con líneas base antiguas (solo número)
assert.strictEqual(X.baselineStats(Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.r])), "x").rl, null);

// --- content.js en jsdom ---
const tweetsHtml = ["9001", "9002", "9004"].map((id) =>
  `<article data-testid="tweet"><a href="/x/status/${id}"><time>t</time></a><div role="group"><span>acciones</span></div></article>`).join("");
const dom = new JSDOM(`<body>${tweetsHtml}</body>`, { url: "https://x.com/home", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
const store = {};
w.chrome = {
  storage: { local: { get: async () => ({ baselines: { 77: { 5: -2 } } }), set: async (o) => Object.assign(store, o), remove: async () => {} } },
  runtime: { onMessage: { addListener: (fn) => (w.__onMsg = fn) } },
};
w.eval(fs.readFileSync(path.join(__dirname, "../ext/lib.js"), "utf8"));
w.eval(fs.readFileSync(path.join(__dirname, "../ext/content.js"), "utf8"));
const send = (data) => w.dispatchEvent(new w.MessageEvent("message", { data, source: w, origin: "https://x.com" }));
send({ __xconflict: 1, op: "HomeTimeline", tweets: all });

setTimeout(() => {
  const badges = [...w.document.querySelectorAll(".xc-badge")];
  const lv = Object.fromEntries(badges.map((b) => [b.dataset.id, b.dataset.level]));
  console.log("badges:", badges.map((b) => `${b.dataset.id}=${b.textContent}`));
  assert.deepStrictEqual(lv, { 9001: "ratio", 9002: "normal", 9004: "ratio" });
  assert(badges.find((b) => b.dataset.id === "9001").textContent.includes("⚑"), "señala respuestas duplicadas");

  badges[0].click();
  const pop = w.document.querySelector(".xc-pop");
  assert(pop, "popover abierto");
  console.log("popover:", pop.textContent.slice(0, 200));
  assert(pop.textContent.includes("11 tweets anteriores"), "usa línea base del autor tras cargar storage");

  let exported;
  w.__onMsg({ type: "export" }, null, (r) => (exported = r));
  assert.strictEqual(exported.length, all.length);
  // re-ingesta con contadores nuevos actualiza el badge
  const upd = { ...byId["9002"], replies: 2000, quotes: 400 };
  send({ __xconflict: 1, op: "TweetDetail", tweets: [upd] });
  setTimeout(() => {
    assert.strictEqual(w.document.querySelector('.xc-badge[data-id="9002"]').dataset.level, "ratio");
    setTimeout(() => { assert(store.baselines["1"] && store.baselines["77"], "persiste y fusiona líneas base"); console.log("OK todos los tests"); }, 2200);
  }, 100);
}, 100);
