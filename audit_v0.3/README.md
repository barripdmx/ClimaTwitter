# X Conflicto (v0.1)

Extensión de Chrome que marca los tweets con reacción polarizada ("ratio") a partir de los datos que x.com ya carga. No hace peticiones propias.

## Instalación
1. Descomprime el zip.
2. Abre `chrome://extensions` y activa el **Modo desarrollador**.
3. Pulsa **Cargar descomprimida** y elige la carpeta.
4. Recarga x.com.

## Qué muestra
Un badge en la barra de acciones de cada tweet: `normal`, `discutido`, `ratio` o `pocos datos` (menos de 50 interacciones).
- `*`: el tweet tiene menos de 2 h y la clasificación es provisional.
- `⚑`: hay alertas (respuestas restringidas, nota de la comunidad, tweet editado, cuenta nueva, respuestas con texto repetido o muchas respuestas de cuentas nuevas).

Al pulsar el badge se abre un panel con los ratios, la tasa de interacción, guardados/likes, retweets/likes y vistas por hora.

## Cómo puntúa
`raw = 0.6·ln((resp+1)/(likes+5)) + 0.4·ln((citas+1)/(RT+5))`
- Si el autor tiene al menos 8 tweets originales con 50 interacciones o más vistos por la extensión, se usa un z-score robusto (mediana/MAD) frente a su propia línea base: `discutido` a partir de z ≥ 1 y `ratio` a partir de z ≥ 2.
- Si no los tiene, se usan umbrales globales provisionales: `discutido` a partir de raw ≥ −1.4 y `ratio` a partir de raw ≥ −0.7.

**Los pesos y los umbrales no están calibrados.** Se ajustan en `CFG` (lib.js).

## Limitaciones conocidas
- Las rutas del JSON de GraphQL se han probado con datos sintéticos que imitan la estructura conocida, no contra x.com en vivo. Si no aparecen badges, compara un `HomeTimeline` o `TweetDetail` en la pestaña Network con `extractTweet()`.
- Detecta reacción polarizada, no toxicidad: las preguntas, los sorteos y los memes muy citados pueden dar falsos positivos.
- Las alertas sobre respuestas solo funcionan en la vista de detalle, porque solo ahí se cargan las respuestas.
- La línea base y la exportación solo incluyen lo que hayas visto navegando.

## Exportar
El popup permite descargar un CSV con todos los tweets vistos en la pestaña, sus métricas y su nivel. Sirve para etiquetar a mano y calibrar los umbrales.
