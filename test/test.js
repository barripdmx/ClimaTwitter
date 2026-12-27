const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM } = require("jsdom");
const X = require("../ext/lib.js");
const I = require("../ext/locales.js");
const ES = I.makeT("es"), EN = I.makeT("en");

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
const replies = Array.from({ length: 12 }, (_, i) =>
  tw({ u: i < 6 ? user(String(30 + i), "nueva" + i, ago(24 * 10)) : user(String(50 + i), "r" + i), likes: 1, rts: 0, replies: 0, quotes: 0, reply: "9001", h: 5,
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

const ex = X.explain(byId["9001"], cR, m, ES);
console.log("explicación:", ex);
assert.strictEqual(ex.title, "Polémico");
assert(/^2 respuestas por cada me gusta · \d+ veces lo habitual/.test(ex.why[0]), ex.why[0]);
assert(ex.alerts.some((a) => a.includes("dicen exactamente lo mismo")));
assert.strictEqual(X.explain(byId["9002"], cN, X.extraMetrics(byId["9002"], [], now), ES).why[0].startsWith("1 respuesta por cada"), true);
// compatibilidad con líneas base antiguas (solo número)
assert.strictEqual(X.baselineStats(Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.r])), "x").rl, null);

// inglés: mismas cifras, textos y formato numérico distintos
const exEn = X.explain(byId["9001"], cR, m, EN);
console.log("english:", exEn.badge, "|", exEn.why[0], "|", exEn.alerts[0]);
assert.strictEqual(exEn.title, "Controversial");
assert(/^2 replies per like · \d+× the account's usual$/.test(exEn.why[0]), exEn.why[0]);
assert.strictEqual(EN.tr("alert.newAccount", { count: 1 }), "The author's account was only 1 day old when this was posted.");
assert.strictEqual(ES.tr("alert.newAccount", { count: 20 }), "La cuenta del autor tenía solo 20 días cuando publicó esto.");

// --- regresiones de la auditoría ---
const age24 = ago(24);
const mk = (o) => ({ id: "x" + Math.random(), authorId: "9", createdAt: age24, bookmarks: 0, ...o });
// A4: "dunk" por citas con línea base -> ya no sale normal
const sq = {}; for (let i = 0; i < 10; i++) sq["1" + i] = X.sampleOf({ replies: 30 + i, likes: 600, quotes: 8, retweets: 100 });
assert.notStrictEqual(X.classify(mk({ replies: 45, likes: 600, quotes: 400, retweets: 60 }), sq, now).level, "normal", "dunk por citas");
// M3: pregunta (muchas respuestas, pocas citas) sin línea base -> como mucho "discutido"
assert.strictEqual(X.classify(mk({ replies: 180, likes: 120, quotes: 2, retweets: 10 }), {}, now).level, "discutido");
// M3: tweet joven no entra en la línea base
assert.strictEqual(X.eligibleForBaseline(mk({ replies: 30, likes: 600, quotes: 8, retweets: 100, createdAt: ago(3) }), now), false);
// M4: dos parejas de textos cortos no disparan el aviso
const shortDup = ["jajajajajaja", "jajajajajaja", "totalmente de acuerdo", "totalmente de acuerdo"].map((text, i) => ({ text, authorId: "7" + i }));
assert.strictEqual(X.extraMetrics(byId["9001"], shortDup, now).duplicateReplies, 0);
// M4: el propio autor repitiendo no cuenta
const selfDup = [1, 2, 3].map((i) => ({ text: "Esto es una frase larga que repito yo mismo", authorId: "1" }));
assert.strictEqual(X.extraMetrics(byId["9001"], selfDup, now).duplicateReplies, 0);
// B1: frases con ratio ~1
assert.strictEqual(X.explain(mk({ replies: 97, likes: 100, quotes: 0, retweets: 0 }), { level: "normal" }, X.extraMetrics(mk({ replies: 97, likes: 100, quotes: 0, retweets: 0 })), ES).why[0], "Más o menos tantas respuestas como me gusta");
// A5: sanitize rechaza basura y prototipos
assert.strictEqual(X.sanitize({ id: "__proto__", replies: 1, likes: 1, quotes: 1, retweets: 1, bookmarks: 0 }), null);
assert.strictEqual(X.sanitize({ id: "123", replies: "30", likes: 1, quotes: 1, retweets: 1, bookmarks: 0 }), null);
assert.strictEqual(X.sanitize({ id: "123", authorId: "__proto__", replies: 1, likes: 1, quotes: 1, retweets: 1, bookmarks: 0 }).authorId, null);
assert.strictEqual(X.sanitize({ id: "123", replies: 1, likes: 1, quotes: 1, retweets: 1, bookmarks: 0, text: 5 }).text, "");
assert.strictEqual(ES.num(2.7), "2,7"); assert.strictEqual(EN.num(2.7), "2.7");
assert.strictEqual(I.resolveLang("auto", "en-GB"), "en"); assert.strictEqual(I.resolveLang("auto", "de-DE"), "en");
assert.strictEqual(I.resolveLang("auto", "es-MX"), "es"); assert.strictEqual(I.resolveLang("en", "es-ES"), "en");
// todas las claves existen en ambos idiomas
for (const k of Object.keys(I.LOCALES.es)) assert(k in I.LOCALES.en, "falta en en: " + k);
for (const k of Object.keys(I.LOCALES.en)) assert(k in I.LOCALES.es, "falta en es: " + k);

// Chrome inyecta cada archivo una sola vez por página: no puede repetirse entre content_scripts
const files = require("../ext/manifest.json").content_scripts.flatMap((c) => c.js);
assert.strictEqual(new Set(files).size, files.length, "archivo repetido en content_scripts");

// --- auditoría 2 ---
const wrapped = { __typename: "TweetWithVisibilityResults", limitedActionResults: { a: 1 }, tweet: tw({ id: "9100", likes: 60, rts: 1, replies: 1, quotes: 0 }) };
assert.strictEqual(X.collectTweets(wrapped)[0].limitedReplies, true, "conserva la restricción del envoltorio");
const noCount = tw({ likes: 60, rts: 1, replies: 1, quotes: 0 });
delete noCount.legacy.reply_count;
assert.strictEqual(X.extractTweet(noCount), null, "sin un contador no se puntúa");
const oneDated = Array.from({ length: 10 }, (_, i) => ({ id: "r" + i, text: "x", createdAt: ago(1), authorCreatedAt: i ? null : ago(48) }));
const shareAlerts = X.alerts(byId["9001"], X.extraMetrics(byId["9001"], oneDated, now), ES);
assert.deepStrictEqual(shareAlerts, [], "una sola fecha conocida no basta para el aviso de cuentas nuevas");

// --- formato sin sesión (nombres de campos vistos en x.com el 2026-12-27; valores inventados) ---
const guest = X.extractTweet({ __typename: "Tweet", rest_id: "9200", views: { count: "5000" },
  counts: { favorite_count: 100, reply_count: 40, retweet_count: 10, quote_count: 7, bookmark_count: 2 },
  details: { full_text: "hola", created_at_ms: now - 3.6e6 }, legacy: { lang: "es" }, reply_to_results: { rest_id: "9199" },
  core: { user_results: { result: { rest_id: "5", core: { screen_name: "nueva" }, relationship_counts: { followers: 321 }, verification: { is_blue_verified: true } } } } });
assert.deepStrictEqual(
  [guest.likes, guest.replies, guest.retweets, guest.quotes, guest.bookmarks, guest.views, guest.followers, guest.author, guest.authorId, guest.text, guest.inReplyTo, guest.conversationId, guest.verified, Date.parse(guest.createdAt)],
  [100, 40, 10, 7, 2, 5000, 321, "nueva", "5", "hola", "9199", "9199", true, now - 3.6e6]);

// --- chips bajo la etiqueta ---
const viral = { views: 30000, followers: 5000, quotes: 12 };
assert.deepStrictEqual(X.chips(viral, ES), ["×6 sus seguidores", "12 citas"]);
assert.deepStrictEqual(X.chips({ ...viral, views: 4000, followers: 100, quotes: 9 }, ES), [], "pocas vistas y pocas citas: nada");
assert.deepStrictEqual(X.chips({ ...viral, followers: null }, EN), ["12 quotes"], "sin seguidores no hay ratio");

// --- content.js en jsdom ---
const fewId = all.find((t) => t.inReplyTo).id; // 1 me gusta: pocos datos
const tweetsHtml = ["9001", "9002", "9004", fewId].map((id) =>
  `<article data-testid="tweet">${id === "9001" ? '<div class="head"><div data-testid="User-Name">n</div><div class="icons"><div><button data-testid="caret"></button></div></div></div>' : ""}<a href="/x/status/${id}"><time>t</time></a><div role="group"><span>acciones</span></div></article>`).join("");
const dom = new JSDOM(`<body>${tweetsHtml}</body>`, { url: "https://x.com/home", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
const store = { lang: "es", baselines: { 77: { 5: -2 } } }; // incluye formato antiguo para probar la migración
w.chrome = {
  storage: { local: {
      get: async (k) => (k === null ? { ...store } : Array.isArray(k) ? Object.fromEntries(k.map((x) => [x, store[x]])) : { [k]: store[k] }),
      set: async (o) => Object.assign(store, o),
      remove: async (ks) => [].concat(ks).forEach((k) => delete store[k]) },
    onChanged: { addListener: (fn) => (w.__onStorage = fn) } },
  runtime: { onMessage: { addListener: (fn) => (w.__onMsg = fn) } },
};
w.eval(fs.readFileSync(path.join(__dirname, "../ext/lib.js"), "utf8"));
w.eval(fs.readFileSync(path.join(__dirname, "../ext/locales.js"), "utf8"));
w.eval(fs.readFileSync(path.join(__dirname, "../ext/content.js"), "utf8"));
const send = (data) => w.dispatchEvent(new w.MessageEvent("message", { data, source: w, origin: "https://x.com" }));
send({ __xconflict: 1, op: "HomeTimeline", tweets: all });

setTimeout(() => {
  const badges = [...w.document.querySelectorAll(".xc-badge")];
  const lv = Object.fromEntries(badges.map((b) => [b.dataset.id, b.dataset.level]));
  console.log("badges:", badges.map((b) => `${b.dataset.id}=${b.textContent}`));
  assert.deepStrictEqual(lv, { 9001: "ratio", 9004: "ratio", [fewId]: "insuficiente" }, "Normal oculto por defecto");
  assert(badges.find((b) => b.dataset.id === "9001").textContent.includes("⚑"), "señala respuestas duplicadas");
  assert.strictEqual(w.document.querySelector(".head + .xc-chips").textContent, "90 citas", "chips bajo la cabecera");
  assert.strictEqual(w.document.querySelectorAll(".xc-chips").length, 2); // 9001 y 9004
  assert(w.document.querySelector(".head > .xc-badge + .icons"), "badge en la cabecera, antes de los iconos");
  assert(w.document.querySelector('[role="group"] > .xc-badge[data-id="9004"]'), "sin cabecera reconocible cae a la barra de acciones");

  // datos falsificados desde la página: se descartan sin contaminar nada
  send({ __xconflict: 1, op: "HomeTimeline", tweets: [{ id: "555", authorId: "__proto__", replies: 1, likes: 1, quotes: 1, retweets: 1, bookmarks: 0, createdAt: ago(48) }, { id: "556", replies: "9" }, null] });
  assert.strictEqual(({})["555"], undefined, "sin prototype pollution");
  let st; w.__onMsg({ type: "stats" }, null, (r) => (st = r));
  assert.strictEqual(st.diag.rejected, 2); console.log("diag:", JSON.stringify(st.diag));

  // la cabecera aparece tarde: el badge que cayó abajo sube en el siguiente pintado
  const late = w.document.querySelector('.xc-badge[data-id="9004"]').closest("article");
  late.insertAdjacentHTML("afterbegin", '<div class="late"><div data-testid="User-Name">n</div><div class="icons"><button data-testid="caret"></button></div></div>');

  badges[0].click();
  const pop = w.document.querySelector(".xc-pop");
  assert(pop, "popover abierto");
  assert.strictEqual(pop.getAttribute("role"), "dialog");
  assert.strictEqual(badges[0].getAttribute("aria-expanded"), "true");
  pop.querySelector('.xc-vote[aria-pressed]').click();
  assert.strictEqual(store["l:9001"].v, 1, "guarda la valoración");
  console.log("popover:", pop.textContent.slice(0, 200));
  assert(pop.textContent.includes("11 tweets anteriores"), "usa línea base del autor tras cargar storage");
  w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  assert(!w.document.querySelector(".xc-pop"), "Esc cierra el panel");

  let exported;
  w.__onMsg({ type: "export" }, null, (r) => (exported = r));
  assert.strictEqual(exported.length, all.length + 1); // + el registro "555", aceptado pero sin autor
  assert.ok(exported.every((r) => !("text" in r)), "el CSV no debe incluir el texto de los tweets");
  // re-ingesta con contadores nuevos actualiza el badge
  const upd = { ...byId["9002"], replies: 2000, quotes: 400 };
  send({ __xconflict: 1, op: "TweetDetail", tweets: [upd] });
  // X recicla un <article> para un tweet del que aún no hay datos
  const reused = w.document.querySelector(`.xc-badge[data-id="${fewId}"]`).closest("article");
  reused.querySelector("a").setAttribute("href", "/x/status/424242");
  reused.appendChild(w.document.createElement("div"));
  setTimeout(() => {
    assert(!reused.querySelector(".xc-badge"), "no deja la etiqueta de otro tweet");
    assert(w.document.querySelector('.late > .xc-badge[data-id="9004"] + .icons'), "badge sube a la cabecera tardía");
    assert.strictEqual(w.document.querySelector('.xc-badge[data-id="9002"]').dataset.level, "ratio");
    setTimeout(() => {
      assert(store["b:1"] && store["b:77"] && !store.baselines, "guarda por autor y migra el formato antiguo");
      assert(!store["b:__proto__"], "no persiste autores falsos");
      // reset desde el popup (otra pestaña): llega por onChanged y borra la memoria
      w.__onStorage({ "b:1": { oldValue: store["b:1"], newValue: undefined } }, "local");
      let st2; w.__onMsg({ type: "stats" }, null, (r) => (st2 = r));
      assert.strictEqual(st2.authors, 2, "reset propagado entre pestañas: " + st2.authors);
      w.__onStorage({ lang: { newValue: "en" } }, "local");
      setTimeout(() => {
        const txt = w.document.querySelector('.xc-badge[data-id="9001"]').textContent;
        assert(txt.startsWith("🔥 Controversial"), "cambio de idioma en caliente: " + txt);
        failingStorage();
      }, 100); }, 2200);
  }, 100);
}, 100);

// Si el almacenamiento está lleno, la migración no borra los datos antiguos
function failingStorage() {
  const d = new JSDOM("<body></body>", { url: "https://x.com/home", runScripts: "outside-only", pretendToBeVisual: true });
  const old = { baselines: { 77: { 5: -2 } } };
  let tried = 0;
  d.window.chrome = {
    storage: { local: {
        get: async () => ({ ...old }),
        set: async () => { tried++; throw new Error("QUOTA_BYTES quota exceeded"); },
        remove: async (ks) => [].concat(ks).forEach((k) => delete old[k]) },
      onChanged: { addListener: () => {} } },
    runtime: { onMessage: { addListener: () => {} } },
  };
  for (const f of ["lib.js", "locales.js", "content.js"]) d.window.eval(fs.readFileSync(path.join(__dirname, "../ext", f), "utf8"));
  setTimeout(() => {
    assert(tried > 0 && old.baselines, "no borra el original si no pudo guardar la copia");
    console.log("OK todos los tests");
    process.exit(0);
  }, 100);
}
