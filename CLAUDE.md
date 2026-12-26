# Clima Twitter — contexto del proyecto

Extensión Chrome MV3 para x.com que marca tweets con más debate de lo normal ("Discutido" / "Polémico") a partir de ratios respuestas/me gusta y citas/retweets, y explica el porqué en lenguaje llano. Autor: Javi (@BarriPdmx). Responde SIEMPRE en español. Prefiere crítica honesta a validación, cambios mínimos (sin overengineering) y separar lo comprobado de lo inferido.

## Estado (v0.5.0)
- Construida y probada solo con datos sintéticos: `node test/test.js` (jsdom) pasa; capturas con Playwright sobre `test/mock.html`.
- Probada en x.com real solo a ojo. Los nombres de campos del parser (`extractTweet` en `ext/extract.js`) están escritos de memoria. Prioridad 1: validar con respuestas GraphQL reales (HomeTimeline, TweetDetail, UserTweets...) guardadas desde la pestaña Network. No afirmar que funciona hasta comprobarlo.
- Carga comprobada el 2026-12 en Chromium (Playwright) con un x.com simulado: la etiqueta aparece. Antes fallaba porque `lib.js` estaba en las dos entradas de `content_scripts`. Javi confirmó que en x.com real salen etiquetas. Sin comprobar: que todos los campos del parser se lean bien y la cuota de chrome.storage.
- Umbrales (`CFG` en `ext/lib.js`) calibrados solo por simulación con ruido lognormal supuesto (~6 % "Discutido", ~0 % "Polémico" sin conflicto real). Calibrar con el CSV de valoraciones 👍/👎 del popup.

## Estructura
- `ext/` — la extensión (cargar descomprimida; `manifest.json` en la raíz de `ext/`).
  - `extract.js` parser (`extractTweet`, `collectTweets`); solo MAIN y Node. Un mismo archivo no puede estar en las dos entradas de `content_scripts`: Chrome lo inyecta una sola vez.
  - `lib.js` lógica pura (sanitize, score, classify, explain); mundo aislado y Node.
  - `inject.js` (MAIN world) intercepta fetch/XHR de GraphQL y envía por `postMessage`.
  - `content.js` + `content.css` badges y popover; almacenamiento por autor (`b:<authorId>`), etiquetas `l:<tweetId>`.
  - `locales.js` i18n propio ES/EN (no `chrome.i18n`, para poder cambiar idioma en caliente). `_locales/` solo nombre/descripción.
  - `popup.*`, `welcome.*`, `background.js`, `config.js` (`APP_NAME`, `FOLLOW_HANDLE`).
- `test/` — `test.js`, `mock.html`, `shots.py`, `shots_welcome.py`. Instalar con `npm i` dentro de `test/`.
- `ClimaTwitter_firefox/` — copia de `ext/` solo con otro `manifest.json` (background.scripts, gecko id). Tras cambiar `ext/`, recopiar y mantener ese manifest. Probada en Firefox 162 con BiDi y x.com simulado.
- `audit_v0.3/` — copia que se dio al auditor externo (referencia histórica).

## Decisiones de diseño (no revertir sin motivo)
- Score: `0.6·ln((replies+1)/(likes+5)) + 0.4·ln((quotes+1)/(retweets+5))`; base por autor con mediana+MAD, mínimo 8 muestras, solo tweets no-respuesta, ≥50 interacciones y ≥12 h. Nivel = min(z, tamaño de efecto). Sin base: umbrales globales + puerta de citas (una pregunta con muchas respuestas no es "Polémico").
- Todo dato que llega del MAIN world pasa por `sanitize()` (tipos estrictos, ids numéricos, `Object.create(null)`, límites de ritmo). No relajarlo.
- CSV: `'` delante de fórmulas, `;` y coma decimal en ES.
- Invitación a seguir en la instalación: opcional, sin tono obligatorio; la extensión funciona igual si no sigue.
- Sin permisos de host; solo `storage`. Sin analítica propia (las estadísticas de instalación vienen del panel de la Chrome Web Store).

## Pendiente / ideas
1. Validar parser con payloads reales (HAR/JSON) y añadir fixtures reales a `test/`.
2. Cargar en Chrome real y comprobar el diagnóstico del popup.
3. Nombre: "Clima Twitter" puede rechazarse en la CWS por marca registrada; alternativa descriptiva "Clima para Twitter / Clima for Twitter" (cambiar `config.js` y los dos `messages.json`).
4. Para publicar: capturas 1280×800, textos de ficha ES/EN, política de privacidad breve, declaración de propósito único.
5. Revisión del inglés por un nativo. Auditoría externa con Gemini/Agy pendiente.
6. Riesgo de términos de X: hecho, el CSV ya no incluye el texto de los tweets (`content.js`, mensaje `export`; test en `test/test.js`). Las condiciones de X no se han releído.
7. Mejoras propuestas por el auditor: base por tamaño de cuenta, instantáneas temporales, insignia separada respuestas/citas, duplicados difusos, tono de las respuestas.

## Comandos
- `cd test && npm i && node test.js` → debe imprimir "OK todos los tests".
- `node --check ext/*.js` para sintaxis.
- Capturas: `python3 test/shots.py` (necesita Playwright y Chrome).
