# Cabeceras de seguridad / CSP en Vercel

Estado: preparado y verificado en local el 2026-12-18 y ajustado
el 2026-12-19 tras revisión externa en modo plan de Antigravity
(rama `feat/entrevelo-csp-vercel-final`), **sin desplegar**. Cierra la propuesta
del bloque extra 5 de `docs/MANANA-2026-12-14.md`, corrigiendo dos
defectos que aquella propuesta tenía (abajo). Al desplegar, toca la
comprobación en el OnePlus 9 del final: una CSP mal puesta deja la
app en blanco en la mesa, y eso solo se ve en dispositivo.

## Qué se sirve

`vercel.json` aplica estas cabeceras a todas las rutas (`/(.*)`),
incluidos `index.html`, assets, `manifest.webmanifest` y `sw.js`:

- `Content-Security-Policy`:
  `default-src 'none'; script-src 'self' 'sha256-DQpPhvBj34y8MS9zIxKBRSd21om6B/qsk5dK6Ty97Ks='; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy` restrictiva (cámara, micro, ubicación, pago,
  USB/Bluetooth/serie/HID, sensores, lectura de portapapeles… a
  `()`), dejando en `(self)` lo que la app usa
  (`clipboard-write`, `screen-wake-lock`, `battery`) y, desde la
  revisión del 2026-12-19, `fullscreen` y `web-share`: ambas exigen
  gesto explícito del usuario con UI nativa y nadie puede embeber
  la app (`frame-ancestors 'none'`), así que permitirlas al propio
  origen no abre superficie y no cierra compartir nativo ni
  pantalla completa web el día que se quieran. No afectan a la PWA
  instalada, que ya va en standalone por el manifest.
- `X-Frame-Options: DENY` (redundante con `frame-ancestors`, para
  navegadores viejos) y `Cross-Origin-Opener-Policy: same-origin`
  (la app no abre ventanas ni popups) y
  `Cross-Origin-Resource-Policy: same-origin` (revisión
  2026-12-19: refuerzo coherente, la app no embebe recursos en
  otros orígenes ni los carga de fuera).

## Por qué así: auditoría de lo que la app necesita

La app no hace red saliente ni carga URLs externas (lo vigila
`scripts/test-seguridad.mjs`); todo es `'self'` salvo dos cosas:

1. **El script inline de primer pintado** de `index.html` lee el
   `theme-color` guardado en `localStorage` antes del primer
   pintado. La propuesta original (`script-src 'self'` a secas) lo
   habría bloqueado: un tema claro guardado arrancaría con la
   franja negra del meta estático. Se autoriza por su **hash
   sha256 exacto**, sin `'unsafe-inline'` en `script-src`. Vite
   copia ese script tal cual a `dist/index.html` (comprobado tras
   build: mismo hash). Si algún día se edita el script,
   `npm run test:seguridad` falla e imprime el hash nuevo a pegar
   en `vercel.json`: rompe el test, no la app en la mesa.
2. **`worker-src blob:`** porque `canvas-confetti` crea su Worker
   desde un Blob (`new Worker(URL.createObjectURL(...))`). La
   propuesta original (`worker-src 'self'`) lo habría bloqueado;
   la librería tiene fallback al hilo principal, pero el confetti
   del revelado daría tirones. Un Worker blob solo lo puede crear
   código que ya se está ejecutando, y `script-src` sigue cerrado,
   así que no abre superficie nueva. El service worker va en
   `'self'` (y su `importScripts` de Workbox, también `'self'`).

El resto sale de la auditoría del fuente y de `dist/`:

- `style-src 'self' 'unsafe-inline'`: hay un `<style>` en
  `index.html`, `<style>` en 7 componentes (keyframes) y atributos
  `style` por toda la interfaz (1.239 `style={{` en 56 archivos,
  colores de tema dinámicos). No es hasheable de forma estable
  (además Vite reescribe el `<style>` de `index.html` al construir:
  el hash de `dist` difiere del de fuente). Es el único
  `'unsafe-inline'` de la política (revisado el 2026-12-19: se
  mantiene por los `<style>` de componentes); en `script-src` no
  hay ninguno
  ni `'unsafe-eval'` (sin `eval`/`new Function` en fuente ni dist).
- `img-src 'self' data:`: iconos/splash propios y 4 fondos SVG
  `data:image/svg+xml` (ruido/patrones en Background, IdentityCard,
  SettingsDrawer y CardShuffle). Sin imágenes `blob:`.
- `font-src 'self'`: fuentes auto-hospedadas woff2 (Fontsource).
- `connect-src 'self'`: la app no hace `fetch`, pero el service
  worker sí descarga el precache y las fuentes runtime del mismo
  origen; sin esto la PWA no se actualizaría ni funcionaría sin
  conexión tras la primera visita.
- `manifest-src 'self'`, `media-src 'none'` (audio sintetizado con
  WebAudio, sin archivos; la voz Fiesta es TTS del sistema),
  `object-src`/`frame-src`/`form-action 'none'` (no hay plugins,
  iframes ni formularios), `base-uri 'none'` (no hay `<base>`).
- Descargas de exportaciones (6 sitios con Blob + `a[download]`):
  una descarga `blob:` no la gobierna ninguna directiva de esta
  política (no hay `navigate-to`), sigue funcionando.
- Vibración, `speechSynthesis` y `AudioContext` no tienen
  directiva de Permissions-Policy que los corte. `autoplay` se
  deja fuera a propósito: podría interferir con el audio
  sintetizado y no aporta nada aquí.

## Lo que se deja fuera, y por qué

- **HSTS**: Vercel ya sirve `Strict-Transport-Security:
  max-age=63072000; includeSubDomains; preload` en producción
  (comprobado con `curl -I` el 2026-12-18). Duplicarlo en
  `vercel.json` solo arriesga cabeceras repetidas.
- **`upgrade-insecure-requests`**: revisado de nuevo el
  2026-12-19 y se deja fuera a propósito: todo es
  relativo/`'self'`, Vercel ya fuerza HTTPS con HSTS, y la
  directiva solo podría dar sorpresas en previews y en el
  servidor local de verificación por HTTP.
- **COEP**: sin necesidad de aislamiento (nada de
  `SharedArrayBuffer`); beneficio nulo y un riesgo más sobre el
  service worker. CORP sí entró (arriba).
- **`Cache-Control`**: no se toca. La caché de `index.html`/`sw.js`
  es lo que hace que las actualizaciones de la PWA lleguen cuando
  deben; cambiarla desde aquí podría retrasarlas.

## Guardas

`scripts/test-seguridad.mjs` comprueba: `vercel.json` válido con
cabeceras para todas las rutas, directivas clave presentes,
`'unsafe-inline'` solo en `style-src`, nada de `'unsafe-eval'`,
`script-src` con `'self'` + el hash exacto del script inline de
`index.html` (recalculado en cada test), y que Permissions-Policy
deja `clipboard-write`/`screen-wake-lock`/`battery`/`fullscreen`/
`web-share` en `(self)` y COOP/CORP en `same-origin`.

## Tras desplegar: qué mirar en el OnePlus 9

1. Con un tema **claro** guardado, cerrar y reabrir la app: la
   barra de estado debe nacer del color del tema, sin franja negra
   (es el script inline autorizado por hash).
2. La PWA instalada abre y navega normal; en modo avión tras una
   visita en línea sigue abriendo (precache del SW).
3. Actualización: tras el despliegue, al volver a la pantalla de
   configuración la app debe recoger la versión nueva como
   siempre (nunca a mitad de partida).
4. Exportar ajustes/categorías (descarga) y copiar al portapapeles
   (ajustes, resumen de la noche) funcionan.
5. Confetti al revelar/resultados fluido (Worker blob), pantalla
   encendida durante el revelado (wake lock), vibración y, si se
   usa, voz Fiesta y sonido sintetizado.

Si algo fallara: revertir el commit (o borrar `vercel.json`) y
redesplegar. Ojo, la PWA ya instalada sirve el `index.html`
precacheado con sus cabeceras hasta que el ciclo de actualización
del SW recoge el despliegue nuevo al volver a configuración;
borrar los datos del sitio en Brave es la salida inmediata.
