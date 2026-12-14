<div align="center">

# Entrevelo

**Todos saben la palabra. Menos uno.**

PWA del juego del impostor para jugar en la vida real, pasando un solo móvil de mano en mano.

</div>

## Principio

La app **solo reparte y revela roles en secreto**. La partida —pistas, debate, sospechas y votación— se desarrolla en la mesa, entre personas. Entrevelo no vota, no arbitra, no dirige el debate y no sabe quién gana; su progresión tampoco finge victorias. El reloj de la pantalla de debate es ambiental y opcional: no impone tiempos.

## Cómo se juega

1. Añade los jugadores de la mesa y elige un preset o tus protocolos.
2. Pasad el móvil en el orden de la lista de jugadores (numerado en pantalla): cada uno confirma «Soy X, ver mi carta» y mira su carta en secreto (la palabra si es civil; una pista si es impostor).
3. Jugad en la mesa: describid la palabra sin decirla, sospechad y votad en persona.
4. Cuando la mesa lo decida, mantened pulsado para revelar el resultado de la ronda.

## Qué incluye

### Reparto justo y secreto
- **Modo discreto (activado por defecto)**: al revelar, color, borde, aura, vibración y sonido son idénticos para todos los roles; nadie deduce nada mirando de reojo ni notando la mesa. El contenido secreto no se monta en el DOM hasta completar el gesto de revelado.
- **Puerta neutra**: antes de la primera carta siempre, y entre cartas si «pasar el teléfono» está activo; espera el toque de quien recibe, no avanza sola, y sobrevive a una recarga nombrando a quien recibe.
- Dos métodos de revelado: mantener pulsado o deslizar, con alternativa de teclado (mantener Enter/Espacio) y botón explícito «Mostrar carta» en el método swipe.
- **INFINITUM**: selección de impostor con memoria (paranoia, cuarentena, sinergias) para repartos equilibrados a lo largo de la noche, sin que la app dirija la partida.
- 52 categorías canónicas con ID estable y 3.045 pares civil/impostor (ninguna baja de 25 pares; el validador lo exige), sin palabras civiles duplicadas dentro de una categoría ni pares exactos repetidos entre categorías (también lo exige el validador), y anti-repetición configurable; favoritos, bloqueos temporales, presets de categorías y colecciones.

### Protocolos (opcionales, combinables)
Renuncia, Nexus, Magistrado, Arquitecto, Oráculo, Sifón, Prisma (y Prisma Lite), Vanguardia, modo Memoria, eventos troll y modo fiesta. Cada protocolo se explica la primera vez que le toca a alguien, en su carta o en la configuración, con acceso al manual integrado.

### Presets de experiencia
Primera vez, Clásico, Fiesta y Paranoia configuran protocolos, categorías e impostores de un toque, respetando elegibilidades y con modo discreto siempre. Tocar algo después pasa a «Personalizado» y siempre se puede deshacer. Fiesta no activa bebida ni castigos por defecto.

### Categorías propias
Crea temas de tu mesa con pares civil/impostor/pista, con validación. Se pueden exportar e importar en JSON para compartirlos; al importar, si una categoría ya existe se fusionan solo los pares nuevos. Entran en selector, favoritos, bloqueos, presets y exhaustión como una categoría más.

### Resumen de la noche
Rondas repartidas, categorías y protocolos vividos, sin ganadores. Las palabras e impostores solo se muestran tras confirmación anti-spoiler explícita, y nunca de una ronda en curso sin confirmar. Compartir sin spoilers por defecto.

### Progresión sin victorias
XP, niveles, prestigio, medallas, trofeos y coleccionables por presencia, variedad y protocolos vividos. Ningún logro depende de ganar —la app no sabe quién ganó— y lo ya ganado nunca se quita al migrar datos.

### Integridad de datos
- **Ronda transaccional**: generar una ronda no confirma nada; estadísticas, historial y exhaustión de palabra se aplican una sola vez al completar el revelado, con el estado final de los protocolos. Abandonar antes no quema la palabra.
- **Persistencia versionada** en `localStorage`: datos saneados al cargar, migraciones desde formatos antiguos, respaldo de claves corruptas y poda si se llena el almacenamiento.
- **Restauración anti-spoiler**: si la app se recarga a mitad de revelado, vuelve con una pantalla neutra «pasa el móvil a…» sin mostrar ningún rol.

### Accesibilidad
- Zoom permitido; texto mínimo de 11px en etiquetas; objetivos táctiles principales de al menos 44px; foco visible global.
- Revelado por teclado y lector de pantalla sin filtrar el secreto antes de revelar (anuncio `aria-live` solo tras revelar).
- Diálogos y drawers con `role="dialog"`, trampa de foco, Escape para cerrar, restauración del foco y contenido cerrado fuera de tabulación (`inert`).
- Switches, selectores, steppers y slider de volumen con roles ARIA; sin botones anidados.
- Ajustes de **texto grande** y **contraste reforzado** en Ajustes → Visual. Los 28 temas cumplen AA (texto ≥4,5:1 sobre la tarjeta) y un test lo vigila (`npm run test:contrast`).
- `prefers-reduced-motion` respetado en CSS, fondo canvas y confetti.

### Rendimiento y sonido
- Vistas con lazy loading; confetti en chunk diferido que solo se descarga al disparar un efecto; categorías en chunk de datos propio.
- Bundle medido (tercera oleada): arranque ~200 KB gzip de JS (React 45, categorías 67, progresión 33, app 33, iconos 10) y precache de 54 entradas (~1,6 MB con fuentes). Categorías y progresión entran en el arranque a propósito: el saneado de datos guardados y la primera pantalla los necesitan síncronos, y al ser PWA precacheada el coste es solo de primera visita; hacerlos asíncronos complicaría la restauración anti-spoiler sin beneficio en mesa.
- Arrastre de cartas sin re-render por movimiento (refs + transform directo); reloj ambiental con estado local; fondo canvas con DPR acotado y sin reiniciar partículas al cambiar de jugador o fase.
- **Modo ligero** con preferencia Automático/Siempre/Nunca: en automático mide el frame time y se activa solo si el dispositivo va lento de forma sostenida, con histéresis.
- Fuentes auto-hospedadas vía `@fontsource` (subconjunto latin, pesos usados por los temas) y precacheadas: sin dependencia de Google Fonts en la primera carga ni sin conexión.
- Sonido sintetizado con WebAudio, sin archivos: ambiente generado opcional y efectos neutros idénticos para todos los roles. Solo suena tras un gesto y se pausa en segundo plano.

## PWA y uso sin conexión

Entrevelo es instalable como PWA. El service worker precachea la app (JS, CSS, iconos y fuentes woff2) para funcionar sin conexión tras la primera visita. Las actualizaciones se difieren: nunca recargan a mitad de partida; se aplican al volver a la pantalla de configuración.

## Datos

Todo vive en el dispositivo (`localStorage`): jugadores, banco de perfiles, ajustes, historial, progresión, presets y categorías propias. No hay cuentas ni servidor. Borrar los datos del sitio en el navegador borra también la partida guardada; exporta tus categorías propias si quieres conservarlas.

## Desarrollo

Requisitos: Node.js 18+ y npm.

```bash
npm install
npm run dev        # servidor de desarrollo (genera iconos PWA antes)
npm run typecheck  # tsc --noEmit
npm test           # balance + categorías + integridad + fases 3/4 + revisión + flujos + contraste
npm run build      # typecheck + build de producción con PWA
npm run preview    # sirve el build de producción
npm run simulate   # solo la simulación de balance
```

Tests individuales: `npm run validate:categories`, `npm run test:integrity`, `npm run test:fase3`, `npm run test:fase4`, `npm run test:revision`, `npm run test:flows`, `npm run test:contrast`.

Stack: React 18 + TypeScript + Vite 5 + Tailwind CSS 3 + vite-plugin-pwa. Iconos Lucide. Los iconos PWA se generan en build (`scripts/generate-icons.mjs`), no se versionan binarios.

## Limitaciones conocidas

- Un solo dispositivo: el reparto es pass-and-play. No hay sincronización entre móviles.
- Los datos son locales al navegador/dispositivo; no se sincronizan entre dispositivos.
- El sonido ambiente es un colchón generado muy suave, no música.
- Sin prueba visual exhaustiva en todos los temas/dispositivos: si un tema se ve mal en tu móvil, el modo ligero y el contraste reforzado ayudan.

## Propuesta pendiente de decisión: multi-dispositivo por QR

Idea aparcada, **no implementada**: que cada jugador escanee un QR con su propio móvil para ver su carta sin pasar el teléfono. Requiere decidir con el grupo si compensa: añade superficie de spoiler (notificaciones, capturas), dependencia de red local o de un relé, y cambia la dinámica de mesa que Entrevelo protege. Hasta que se decida, el reparto sigue siendo en un solo dispositivo.

## Licencia

Proyecto privado. Todos los derechos reservados © 2026.
