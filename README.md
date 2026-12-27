# Clima Twitter

Extensión de navegador para **x.com** que marca los tweets con más debate de lo normal y explica el porqué en lenguaje llano.

Funciona en **Chrome** (y navegadores basados en Chromium) y en **Firefox**. Versión 0.5.0.

> No está afiliada a X Corp.

## Qué hace

Cuando un tweet recibe muchas respuestas y citas en comparación con sus me gusta y retweets, normalmente la gente está discutiendo o discrepando. La extensión pone una etiqueta arriba a la derecha del tweet, junto al botón ⋯:

| Etiqueta | Significado |
|---|---|
| **Normal** (verde) | Las respuestas y citas van en proporción a los apoyos. Está **oculta por defecto**; se activa desde el menú de la extensión. |
| **⚠️ Discutido** (amarillo) | Hay más respuestas y citas de lo habitual. Hay debate, aunque no necesariamente rechazo. |
| **🔥 Polémico** (rojo) | Muchas más respuestas y citas que apoyos. Suele indicar que la gente responde para discrepar o criticar. |
| **Pocos datos** (gris) | Menos de 50 interacciones. Todavía no se puede valorar. |

Una bandera **⚑** indica que el tweet tiene además algún aviso: respuestas limitadas, nota de la comunidad, tweet editado, cuenta con menos de 90 días, respuestas idénticas de cuentas distintas, o muchas respuestas de cuentas nuevas.

Al pulsar la etiqueta se abre un panel con la explicación, los avisos y los números.

Debajo pueden salir dos datos en gris con letra roja: **×N sus seguidores** (vistas de al menos 5 veces sus seguidores, y 5.000 o más) y **N citas** (a partir de 10).

### Ejemplos reales

**Normal**

![Ejemplo Normal](docs/ejemplo-normal.png)

**Discutido**

![Ejemplo Discutido](docs/ejemplo-discutido.png)

**Polémico**

![Ejemplo Polémico](docs/ejemplo-polemico.png)

## Instalación

Todavía no está en ninguna tienda de extensiones, así que se instala a mano. Primero descarga el proyecto: en esta página, **Code → Download ZIP**, y descomprímelo en una carpeta que no vayas a borrar.

### Chrome (o Edge, Brave…)

Necesitas Chrome 111 o superior, en ordenador.

1. Escribe `chrome://extensions` en la barra de direcciones.
2. Activa **Modo de desarrollador** (arriba a la derecha).
3. Pulsa **Cargar descomprimida** y elige la carpeta **`ext`** del proyecto (la que contiene `manifest.json`).
4. Se abrirá una página de bienvenida.
5. Abre x.com, o recarga la pestaña si ya estaba abierta.

La carpeta tiene que seguir en su sitio: si la mueves o la borras, la extensión deja de funcionar. Tras cambiar algo del código, pulsa ↻ en la tarjeta de la extensión y recarga x.com.

### Firefox

Necesitas Firefox 128 o superior, en ordenador.

1. Escribe `about:debugging#/runtime/this-firefox` en la barra de direcciones.
2. Pulsa **Cargar complemento temporal…**.
3. Elige el archivo **`manifest.json`** de la carpeta **`ClimaTwitter_firefox`** del proyecto.
4. Abre x.com, o recarga la pestaña si ya estaba abierta.

**Limitación:** en Firefox la instalación es temporal. Al cerrar el navegador se borra y hay que repetir los pasos. Una instalación permanente requiere que Mozilla firme la extensión.

Si no salen etiquetas en Firefox: `about:addons` → la extensión → **Permisos** → activa el acceso a x.com.

## Uso

Navega por X como siempre. Pulsa una etiqueta para ver la explicación. Desde el icono de la extensión (en la barra del navegador, o dentro del icono del puzle) puedes:

- Cambiar el idioma (automático, español o inglés).
- Mostrar también la etiqueta **Normal**.
- Exportar a CSV los tweets cargados en la pestaña.
- Exportar tus valoraciones 👍/👎 de las etiquetas, que servirán para ajustar los umbrales.
- Borrar el historial aprendido por autor.
- Ver el diagnóstico: si la extensión está leyendo los datos de X.

## Cómo funciona

1. Lee los datos de los tweets que la propia página de X ya descarga. **No hace peticiones propias.**
2. Calcula `0,6·ln((respuestas+1)/(me gusta+5)) + 0,4·ln((citas+1)/(retweets+5))`.
3. Compara ese valor con el historial del autor (mediana y MAD, a partir de 8 tweets propios vistos) o, sin historial, con umbrales generales. Para marcar «Polémico» sin historial exige además muchas citas.
4. Pinta la etiqueta y guarda el historial por autor en tu navegador.

## Privacidad

- Todo se calcula en tu navegador. No envía nada a ningún sitio y no tiene analítica.
- Solo usa el permiso de almacenamiento (y acceso a x.com para actuar en esa web).
- Guarda en tu equipo el historial por autor (cifras, no textos), tus valoraciones y tus preferencias.
- Los CSV solo se crean cuando pulsas exportar.

## Limitaciones conocidas

- Mide la reacción de la gente, no el contenido: no detecta insultos ni noticias falsas.
- Los umbrales son provisionales: se calibraron con datos simulados, no con datos reales, así que puede equivocarse.
- Si X cambia su web, la extensión puede dejar de reconocer los tweets.
- Probada con datos sintéticos, en Chromium y Firefox con un x.com simulado, y a ojo en x.com real con Chrome. En Firefox sobre x.com real, sin probar.

## Estructura

- `ext/`: la extensión para Chrome.
- `ClimaTwitter_firefox/`: copia de `ext/` con otro `manifest.json` para Firefox.
- `test/`: pruebas. `cd test && npm i && node test.js` debe imprimir «OK todos los tests».
- `Clima_Twitter_Guia.pdf`: guía de funcionamiento, instalación y uso.
- `CLAUDE.md`: contexto técnico y decisiones de diseño.
- `audit_v0.3/`: copia histórica que se dio a un auditor externo.
