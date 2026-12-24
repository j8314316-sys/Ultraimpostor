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
- Dos métodos de revelado: mantener pulsado o deslizar, con alternativa de teclado/lector de pantalla que alterna mostrar/ocultar (Enter/Espacio o doble toque, sin mantener) y botón explícito «Mostrar carta» en el método swipe.
- **INFINITUM**: selección de impostor con memoria (paranoia, cuarentena, sinergias) para repartos equilibrados a lo largo de la noche, sin que la app dirija la partida.
- 53 categorías canónicas con ID estable y 3.031 pares civil/impostor (ninguna baja de 25 pares; el validador lo exige), sin palabras civiles duplicadas dentro de una categoría ni pares repetidos entre categorías (tampoco invertidos) (también lo exige el validador), y anti-repetición configurable; favoritos (con «Solo favoritas» de un toque y deshacer), bloqueos temporales, presets de categorías y colecciones.

### Protocolos (opcionales, combinables)
Renuncia, Nexus, Magistrado, Arquitecto, Oráculo, Sifón, Prisma (y Prisma Lite), Vanguardia, modo Memoria, eventos troll y modo fiesta (120 mensajes, bebida siempre opt-in). Varios son probabilísticos a propósito: el Magistrado se anuncia en torno al 85 % de las rondas elegibles (su ausencia no delata un Troll) y el receptor de una Renuncia se elige fuera de la cuarentena de INFINITUM, para no repetir impostor de una ronda a la siguiente. Cada protocolo se explica la primera vez que le toca a alguien, en su carta o en la configuración, con acceso al manual integrado.

### Presets de experiencia
Primera vez, Clásico, Fiesta y Paranoia configuran protocolos, categorías e impostores de un toque, respetando elegibilidades y con modo discreto siempre. Tocar algo después pasa a «Personalizado» y siempre se puede deshacer. Fiesta no activa bebida ni castigos por defecto.

### Categorías propias
Crea temas de tu mesa con pares civil/impostor/pista, con validación. Se pueden exportar e importar en JSON para compartirlos; al importar, si una categoría ya existe se fusionan solo los pares nuevos. Entran en selector, favoritos, bloqueos, presets y exhaustión como una categoría más.

### Resumen de la noche
Rondas repartidas, categorías y protocolos vividos, sin ganadores. Las palabras e impostores solo se muestran tras confirmación anti-spoiler explícita, y nunca de una ronda en curso sin confirmar. Compartir sin spoilers por defecto.

### Progresión sin victorias
XP, niveles, prestigio, medallas, trofeos y coleccionables por presencia, variedad y protocolos vividos (para la XP cuentan hasta 4 protocolos por ronda: cargar la mesa de protocolos no acelera la progresión). Ningún logro depende de ganar —la app no sabe quién ganó— y lo ya ganado nunca se quita al migrar datos.

### Integridad de datos
- **Ronda transaccional**: generar una ronda no confirma nada; estadísticas, historial y exhaustión de palabra se aplican una sola vez al completar el revelado, con el estado final de los protocolos. Abandonar antes no quema la palabra.
- **Persistencia versionada** en `localStorage`: datos saneados al cargar, migraciones desde formatos antiguos, respaldo de claves corruptas y poda si se llena el almacenamiento.
- **Restauración anti-spoiler**: si la app se recarga a mitad de revelado, vuelve con una pantalla neutra «pasa el móvil a…» sin mostrar ningún rol; si se recarga en el debate, vuelve a la pantalla neutra de quién empieza, reloj y «Descifrar» (solo se persisten datos neutros de mesa, nunca palabra ni roles, y la vista previa histórica sigue sellada hasta descifrar).

### Accesibilidad
- Zoom permitido; texto mínimo de 11px en etiquetas; objetivos táctiles principales de al menos 44px; foco visible global.
- Revelado por teclado y lector de pantalla (TalkBack) con anuncios automáticos neutros: la carta se alterna con doble toque o Enter/Espacio para poder recorrerla, los anuncios `aria-live` son neutros («Carta revelada», nunca rol ni palabra) y descifrar el resultado también funciona con doble toque. Pestañas con patrón tablist completo (flechas, Inicio/Fin).
- Diálogos y drawers con `role="dialog"`, trampa de foco, Escape para cerrar, restauración del foco y contenido cerrado fuera de tabulación (`inert`).
- Switches, selectores, steppers y slider de volumen con roles ARIA; sin botones anidados.
- Ajustes de **texto grande** y **contraste reforzado** en Ajustes → Visual. En los 29 temas, el texto principal y secundario cumplen AA sobre la tarjeta efectiva (≥4,5:1, peor parada del fondo) y un test lo vigila (`npm run test:contrast`); no es una certificación AA de cada superficie y estado de la interfaz.
- `prefers-reduced-motion` respetado en CSS, fondo canvas y confetti.

### Rendimiento y sonido
- Vistas con lazy loading; confetti en chunk diferido que solo se descarga al disparar un efecto; el catálogo de categorías (3.031 pares) y el motor de progresión también van diferidos y se precargan en reposo/revelado, fuera del arranque.
- Precache medido tras el PR #54 (2026-12-20): 105 entradas / 2.312,81 KiB según el plugin PWA. El saneado de datos guardados no espera al catálogo: un manifiesto ligero (IDs, nombres y conteos) valida selección, favoritas, presets e historial al arrancar, y generar/reanudar una ronda espera a la carga con aviso si el chunk falla.
- Arrastre de cartas sin re-render por movimiento (refs + transform directo); reloj ambiental con estado local; fondo canvas con DPR acotado y sin reiniciar partículas al cambiar de jugador o fase.
- **Modo ligero** con preferencia Automático/Siempre/Nunca: en automático mide el frame time y se activa solo si el dispositivo va lento de forma sostenida, con histéresis.
- Fuentes auto-hospedadas vía `@fontsource` (subconjunto latin), sin dependencia de Google Fonts. Sora y las fuentes de tema van en el precache; Manrope, Plus Jakarta Sans, Figtree e Inter se cachean al elegirlas (CacheFirst), así que sin conexión y sin haberlas usado antes se ve la fuente de reserva.
- Sonido sintetizado con WebAudio, sin archivos: ambiente generado opcional y efectos neutros idénticos para todos los roles. Solo suena tras un gesto y se pausa en segundo plano.

## PWA y uso sin conexión

Entrevelo es instalable como PWA desde Ajustes → Sistema → «Instalar Entrevelo» (diálogo nativo en Android; instrucciones Compartir → Añadir a pantalla de inicio en iOS/iPadOS, con splash propio). El service worker precachea la app (JS, CSS, iconos y la mayoría de fuentes woff2; ver arriba) para funcionar sin conexión tras la primera visita, comprueba versiones nuevas cada hora y al volver a primer plano, y las actualizaciones se difieren: nunca recargan a mitad de partida; se aplican al volver a la pantalla de configuración. Si otra pestaña guarda datos, esta avisa sin pisar nada; un error de render muestra una pantalla neutra con recarga manual, sin spoilers.

## Datos

Todo vive en el dispositivo (`localStorage`): jugadores, banco de perfiles, ajustes, historial, progresión, presets y categorías propias. No hay cuentas ni servidor. Borrar los datos del sitio en el navegador borra también la partida guardada; exporta tus categorías propias si quieres conservarlas.

## Desarrollo

Requisitos: Node.js 18+ y npm.

```bash
npm install
npm run dev        # servidor de desarrollo (genera iconos PWA antes)
npm run typecheck  # tsc --noEmit
npm test           # cadena completa: 21 scripts (ver abajo)
npm run build      # typecheck + build de producción con PWA
npm run preview    # sirve el build de producción
npm run simulate   # solo la simulación de balance
```

Tests individuales: `npm run validate:categories`, `npm run test:integrity`, `npm run test:fase3`, `npm run test:fase4`, `npm run test:revision`, `npm run test:flows`, `npm run test:contrast`, `npm run test:performance`, `npm run test:fiesta`, `npm run test:pure`, `npm run test:combinaciones`, `npm run test:qa-interfaz`, `npm run test:accesibilidad`, `npm run test:catalogo`, `npm run test:pwa`, `npm run test:balance`, `npm run test:seguridad`, `npm run test:migracion`, `npm run test:interfaz`, `npm run test:dificultad`. La cadena `npm test` los ejecuta todos más `simulate`.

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
