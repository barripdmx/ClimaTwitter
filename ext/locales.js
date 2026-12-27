// Textos de la interfaz. Para añadir un idioma: copiar el bloque "en", traducir y añadirlo a LANGS.
// Un valor {one, other} es plural: se elige con Intl.PluralRules según la variable `count`.
(function (root) {
  const LOCALES = {
    es: {
      "level.ratio.title": "Polémico",
      "level.ratio.text": "Recibe muchas más respuestas y citas que apoyos. Suele indicar que la gente responde para discrepar o criticar.",
      "level.discutido.title": "Discutido",
      "level.discutido.text": "Tiene más respuestas y citas de lo habitual. Hay debate, aunque no necesariamente rechazo.",
      "level.normal.title": "Reacción normal",
      "level.normal.badge": "Normal",
      "level.normal.text": "Las respuestas y citas están en proporción a los apoyos que recibe.",
      "level.insuficiente.title": "Pocos datos",
      "level.insuficiente.text": "Tiene menos de {min} interacciones; todavía no se puede valorar.",

      "why.replies.more": { one: "{x} respuesta por cada me gusta", other: "{x} respuestas por cada me gusta" },
      "why.replies.less": "1 respuesta por cada {x} me gusta",
      "why.replies.none": "Sin respuestas",
      "why.replies.equal": "Más o menos tantas respuestas como me gusta",
      "why.quotes.more": { one: "{x} cita por cada retuit", other: "{x} citas por cada retuit" },
      "why.quotes.less": "1 cita por cada {x} retuits",
      "why.quotes.none": "Sin citas",
      "why.quotes.equal": "Más o menos tantas citas como retuits",
      "vs.times": "{k} veces lo habitual en la cuenta",
      "vs.more": "un {p} % más de lo habitual en la cuenta",
      "vs.same": "igual que lo habitual en la cuenta",
      "vs.less": "un {p} % menos de lo habitual en la cuenta",
      "vs.usualNone": "lo habitual en la cuenta es casi ninguna",

      "alert.limited": "Las respuestas están limitadas (por el autor o por X), así que no son comparables.",
      "alert.note": "Tiene una nota de la comunidad.",
      "alert.edited": "El tweet se ha editado después de publicarse.",
      "alert.newAccount": { one: "La cuenta del autor tenía solo {count} día cuando publicó esto.", other: "La cuenta del autor tenía solo {count} días cuando publicó esto." },
      "alert.duplicates": "{count} respuestas dicen exactamente lo mismo: posible respuesta coordinada.",
      "alert.newShare": "{p} % de las respuestas cargadas vienen de cuentas de menos de {d} días.",

      "chip.reach": "×{x} sus seguidores",
      "chip.quotes": "{n} citas",
      "ctx.views": "{v} visualizaciones",
      "ctx.perHour": "(unas {v} por hora)",
      "ctx.bookmarks": "Mucha gente lo guarda: suele ser contenido útil o de consulta.",
      "ctx.amplification": "Se comparte mucho en proporción a los me gusta.",

      "basis.ref": { one: "Comparado con {count} tweet anterior de {who} que has visto.", other: "Comparado con {count} tweets anteriores de {who} que has visto." },
      "basis.noRef": "Aún has visto pocos tweets de {who}; se compara con una referencia general sin calibrar.",
      "basis.provisional": "Publicado hace {age}: la valoración puede cambiar.",
      "basis.theAccount": "esta cuenta",

      "sec.why": "Por qué",
      "sec.alerts": "A tener en cuenta",
      "sec.context": "Contexto",
      "tech.summary": "Datos técnicos",
      "tech.score": "Puntuación",
      "tech.thresholds": "umbral",
      "tech.effect": "efecto",
      "tech.replies": "Respuestas · me gusta",
      "tech.quotes": "Citas · retuits",
      "tech.bookmarks": "Guardados",
      "tech.engagement": "Interacción / vistas",
      "tech.loaded": "Respuestas cargadas",

      "popup.stats": "{t} tweets en esta pestaña · {a} autores conocidos",
      "popup.open": "Abre una pestaña de x.com.",
      "popup.export": "Exportar CSV (pestaña actual)",
      "popup.reset": "Borrar lo aprendido de los autores",
      "popup.resetDone": "Borrado en todas las pestañas.",
      "popup.noData": "No hay datos: recarga la pestaña de x.com.",
      "popup.follow": "¿Te resulta útil? Novedades en",
      "label.ask": "¿Es correcta esta valoración?",
      "label.yes": "Sí, es correcta",
      "label.no": "No, no es correcta",
      "label.thanks": "Guardado. Gracias.",
      "popup.showNormal": "Mostrar también los tweets normales",
      "popup.exportLabels": "Exportar mis valoraciones ({n})",
      "popup.diag": "Diagnóstico",
      "popup.diagOk": "Funcionando: {r} respuestas de X leídas, {t} tweets reconocidos.",
      "popup.diagNone": "Aún no se ha leído nada de X en esta pestaña. Recárgala.",
      "popup.diagBroken": "X ha enviado {r} respuestas pero no se ha reconocido ningún tweet: probablemente X ha cambiado su formato.",
      "popup.diagStorage": "No se pudo guardar: {e}",
      "popup.diagRejected": "{n} registros descartados por datos no válidos.",
      "lang.label": "Idioma",
      "lang.auto": "Automático",

      "welcome.title": "Ya está lista 👋",
      "welcome.lead": "A partir de ahora, cuando navegues por X verás una pequeña etiqueta junto a los tweets que generan más debate de lo normal.",
      "welcome.how": "Cómo leerla",
      "welcome.normal": "Las respuestas y citas van en proporción a los apoyos. Oculta por defecto; actívala en el menú de la extensión.",
      "welcome.discutido": "Hay más debate de lo habitual en esa cuenta.",
      "welcome.ratio": "Recibe muchas más respuestas y citas que apoyos: probablemente la gente está discrepando.",
      "welcome.note": "Pulsa la etiqueta para ver el porqué. Si aparece ⚑, hay algo más que conviene mirar, como respuestas repetidas o una cuenta recién creada. Todo se calcula en tu navegador con lo que X ya te muestra: no se envía nada a ningún sitio.",
      "welcome.inviteTitle": "Una cosa más, si te apetece",
      "welcome.inviteText": "Soy quien hace esta extensión. Si quieres enterarte de las novedades, proponer ideas o avisarme cuando algo no funcione, puedes seguirme en X. Me ayuda a saber que hay gente usándola.",
      "welcome.follow": "Seguir a @{h}",
      "welcome.skip": "Ahora no, gracias",
      "welcome.optional": "Es totalmente opcional: la extensión funciona exactamente igual tanto si me sigues como si no.",
      "welcome.pageTitle": "{app} instalada",
    },

    en: {
      "level.ratio.title": "Controversial",
      "level.ratio.text": "It gets far more replies and quotes than support. This usually means people are replying to disagree or criticize.",
      "level.discutido.title": "Debated",
      "level.discutido.text": "It has more replies and quotes than usual. There's debate, though not necessarily pushback.",
      "level.normal.title": "Normal reaction",
      "level.normal.badge": "Normal",
      "level.normal.text": "Replies and quotes are in proportion to the support it gets.",
      "level.insuficiente.title": "Not enough data",
      "level.insuficiente.text": "It has fewer than {min} interactions, so it can't be rated yet.",

      "why.replies.more": { one: "{x} reply per like", other: "{x} replies per like" },
      "why.replies.less": "1 reply for every {x} likes",
      "why.replies.none": "No replies",
      "why.replies.equal": "Roughly as many replies as likes",
      "why.quotes.more": { one: "{x} quote per repost", other: "{x} quotes per repost" },
      "why.quotes.less": "1 quote for every {x} reposts",
      "why.quotes.none": "No quotes",
      "why.quotes.equal": "Roughly as many quotes as reposts",
      "vs.times": "{k}× the account's usual",
      "vs.more": "{p}% more than the account's usual",
      "vs.same": "in line with the account's usual",
      "vs.less": "{p}% less than the account's usual",
      "vs.usualNone": "the account usually gets almost none",

      "alert.limited": "Replies are restricted (by the author or by X), so reply counts aren't comparable.",
      "alert.note": "It has a Community Note.",
      "alert.edited": "The post was edited after publishing.",
      "alert.newAccount": { one: "The author's account was only {count} day old when this was posted.", other: "The author's account was only {count} days old when this was posted." },
      "alert.duplicates": "{count} replies say exactly the same thing: possibly coordinated.",
      "alert.newShare": "{p}% of the loaded replies come from accounts less than {d} days old.",

      "chip.reach": "×{x} their followers",
      "chip.quotes": "{n} quotes",
      "ctx.views": "{v} views",
      "ctx.perHour": "(about {v} per hour)",
      "ctx.bookmarks": "Lots of people bookmark it: usually useful or reference content.",
      "ctx.amplification": "It's reposted a lot relative to its likes.",

      "basis.ref": { one: "Compared with {count} earlier post by {who} that you've seen.", other: "Compared with {count} earlier posts by {who} that you've seen." },
      "basis.noRef": "You haven't seen many posts by {who} yet, so it's compared with a general, uncalibrated reference.",
      "basis.provisional": "Posted {age} ago: the rating may change.",
      "basis.theAccount": "this account",

      "sec.why": "Why",
      "sec.alerts": "Worth noting",
      "sec.context": "Context",
      "tech.summary": "Technical details",
      "tech.score": "Score",
      "tech.thresholds": "threshold",
      "tech.effect": "effect",
      "tech.replies": "Replies · likes",
      "tech.quotes": "Quotes · reposts",
      "tech.bookmarks": "Bookmarks",
      "tech.engagement": "Engagement / views",
      "tech.loaded": "Loaded replies",

      "popup.stats": "{t} posts in this tab · {a} known authors",
      "popup.open": "Open an x.com tab.",
      "popup.export": "Export CSV (current tab)",
      "popup.reset": "Clear what was learned about authors",
      "popup.resetDone": "Cleared in every tab.",
      "popup.noData": "No data: reload the x.com tab.",
      "popup.follow": "Finding it useful? Updates at",
      "label.ask": "Is this rating right?",
      "label.yes": "Yes, it's right",
      "label.no": "No, it's wrong",
      "label.thanks": "Saved. Thanks.",
      "popup.showNormal": "Also show normal posts",
      "popup.exportLabels": "Export my ratings ({n})",
      "popup.diag": "Diagnostics",
      "popup.diagOk": "Working: {r} X responses read, {t} posts recognized.",
      "popup.diagNone": "Nothing read from X in this tab yet. Reload it.",
      "popup.diagBroken": "X sent {r} responses but no post was recognized: X has probably changed its format.",
      "popup.diagStorage": "Could not save: {e}",
      "popup.diagRejected": "{n} records discarded as invalid.",
      "lang.label": "Language",
      "lang.auto": "Automatic",

      "welcome.title": "You're all set 👋",
      "welcome.lead": "From now on, as you browse X you'll see a small label next to posts that spark more debate than usual.",
      "welcome.how": "How to read it",
      "welcome.normal": "Replies and quotes are in proportion to the support. Hidden by default; turn it on from the extension menu.",
      "welcome.discutido": "There's more debate than usual for that account.",
      "welcome.ratio": "It gets far more replies and quotes than support: people are probably disagreeing.",
      "welcome.note": "Click the label to see why. If ⚑ appears, there's something else worth checking, such as repeated replies or a brand-new account. Everything is calculated in your browser from what X already shows you: nothing is sent anywhere.",
      "welcome.inviteTitle": "One more thing, if you like",
      "welcome.inviteText": "I'm the person behind this extension. If you'd like to hear about updates, suggest ideas or tell me when something breaks, you can follow me on X. It helps me know people are using it.",
      "welcome.follow": "Follow @{h}",
      "welcome.skip": "Not now, thanks",
      "welcome.optional": "Completely optional: the extension works exactly the same whether you follow me or not.",
      "welcome.pageTitle": "{app} installed",
    },
  };

  const LANGS = { es: "Español", en: "English" };

  // "auto" => idioma del navegador si está soportado; si no, inglés.
  function resolveLang(pref, navLang) {
    if (pref && LOCALES[pref]) return pref;
    const base = String(navLang || "en").toLowerCase().split("-")[0];
    return LOCALES[base] ? base : "en";
  }

  function makeT(lang) {
    const dict = LOCALES[lang] || LOCALES.en;
    const locale = lang === "es" ? "es-ES" : "en-US";
    const plural = new Intl.PluralRules(locale);
    const nf = (d) => new Intl.NumberFormat(locale, { maximumFractionDigits: d });
    const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
    function tr(key, vars = {}) {
      let m = dict[key] ?? LOCALES.en[key] ?? key;
      if (typeof m === "object") m = m[plural.select(vars.count ?? vars.x ?? 0)] ?? m.other;
      return m.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : `{${k}}`));
    }
    return { lang, locale, tr, num: (v, d = 1) => nf(d).format(v), compact: (v) => compact.format(v) };
  }

  const api = { LOCALES, LANGS, resolveLang, makeT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.XCI18n = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
