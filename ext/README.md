# Clima Twitter (v0.5)

Extensión de Chrome que señala los tweets que generan más debate de lo normal ("ratio") y explica por qué, con los datos que x.com ya carga. Todo se calcula en el navegador y no hace peticiones propias. No está afiliada a X Corp.

## Instalación (desarrollo)
1. Descomprime el zip.
2. Abre `chrome://extensions` y activa el **Modo desarrollador**.
3. Pulsa **Cargar descomprimida** y elige la carpeta.
4. Recarga x.com.

Requiere Chrome 111 o superior.

## Qué muestra
- **⚠️ Discutido** / **🔥 Polémico**: una etiqueta en la cabecera del tweet, junto al botón ⋯. "Normal" está oculto por defecto y se activa desde el popup.
- **Pocos datos** (gris): menos de 50 interacciones, todavía no se valora.
- **⚑**: hay alertas (respuestas limitadas, nota de la comunidad, tweet editado, cuenta nueva, respuestas idénticas de varios autores, muchas respuestas de cuentas nuevas).
- **Panel**: al pulsar la etiqueta se abre una explicación con 👍/👎 para valorar si la clasificación es correcta. Se cierra con Esc.
- **Popup**: idioma, mostrar "Normal", exportar los tweets vistos, exportar tus valoraciones, borrar lo aprendido y diagnóstico.

## Cómo puntúa
`raw = 0.6·ln((resp+1)/(likes+5)) + 0.4·ln((citas+1)/(RT+5))`

**Con línea base del autor** (al menos 8 tweets originales suyos, con 12 h o más y 50 interacciones o más):
- Se calcula un z-score robusto (mediana/MAD).
- Además se exige un efecto visible en las respuestas/me gusta **o** en las citas/retuits frente a lo habitual del autor.
- `discutido`: z ≥ 1,75 y efecto ×2.
- `polémico`: z ≥ 3 y efecto ×3,5.
- En una simulación con ruido lognormal (σ = 0,5), sin conflicto real, sale ~6 % "discutido" y ~0 % "polémico".

**Sin línea base**: se usan los umbrales globales (raw ≥ −1,4 / −0,7). "Polémico" exige también una proporción alta de citas; así las preguntas con muchas respuestas no salen como polémicas.

**Los umbrales no están calibrados con datos reales.** Para eso sirven las valoraciones 👍/👎: exporta tus valoraciones desde el popup y ajusta `CFG` en `lib.js`.

## Datos y almacenamiento
- Hay una clave por autor (`b:<id>`), con un máximo de 1.500 autores. Cuando se supera, se eliminan los que llevan más tiempo sin verse.
- Las valoraciones se guardan como `l:<tweetId>`. Las preferencias se guardan como `lang` y `opts`.
- Las pestañas se sincronizan por `storage.onChanged`. "Borrar lo aprendido" afecta a todas.
- Todo lo que llega desde la página se valida (`sanitize`) y se limita por mensaje y por minuto.

## Limitaciones conocidas
- **Parser no validado en vivo.** Las rutas del JSON de GraphQL no se han validado contra x.com en vivo. Si no aparecen etiquetas, mira el **Diagnóstico** del popup: si X envía respuestas pero no se reconoce ningún tweet, ha cambiado el formato.
- **Mide reacción, no contenido.** Detecta una reacción polarizada, no toxicidad.
- **Alertas sobre respuestas.** Las alertas sobre respuestas solo funcionan en la vista de detalle.

## Idiomas
Español e inglés. Se eligen en el popup o en la bienvenida (*Automático* sigue al navegador). Los textos están en `locales.js`. El nombre y la descripción de la tienda están en `_locales/<idioma>/messages.json`. El nombre visible y el usuario de X se configuran en `config.js`.
