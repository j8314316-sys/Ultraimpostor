# Modo Material Design (Material 3)

Decisión de Jose, 2026-12-16: ajuste que cambia la app a Material Design
de forma profunda (UI, animaciones, interfaz y sensación), no un tema de
colores más. Referencia: https://m3.material.io/.

## Cómo funciona

- Ajustes → Visual → «Modo Material Design», con esquema Automático
  (sigue la luz del tema guardado), Claro u Oscuro. Apagado de fábrica.
- `utils/material.ts`: tokens por roles (semilla violeta primario +
  dorado terciario, del icono velo) en claro y oscuro. El `ThemeConfig`
  que reciben todas las pantallas se sustituye por estos roles.
- `material.css`: capa de componentes bajo `[data-material="on"]` en
  `<html>`. Al apagar se retira el atributo y tema y fuente guardados
  vuelven exactamente como estaban; nunca se tocan.
- La fuente general elegida sigue mandando; M3 aporta escala
  tipográfica (pesos 400/500, sin mayúsculas de grito).

## Qué se tradujo a M3

- Forma por componente (4/8/12/16/28/full), elevación tonal, state
  layers (8/10/12 %), ripple finito, movimiento emphasized con techo
  de 500 ms, foco primario, objetivos de 48 e iconos de 24.
- Botones filled/tonal/outlined/text por jerarquía; Empezar y Listo
  como extended FAB; navigation bar sin doble indicador; tabs
  primarias con indicador de 3 px; segmented outlined con check en
  ajustes, modos y Memoria; chips de 32 con icono 18; switch 52×32
  con mando 16→24 y check; slider de volumen como pista de 4;
  search bar pastilla; campo de nombre outlined; stepper outlined.
- Cards tonales sin sombra dura ni resplandor; carta de revelación en
  superficie tonal plana con la misma geometría (364 px a 412),
  silueta igualada y secreto fuera del DOM.
- Diálogos centrados radio 28 completo, hojas con asa, snackbar
  inverso de 48 con acción, velo scrim al 32 %, sin backdrop-blur.
- Restos pre-M3 neutralizados en todas las pantallas: sombras duras,
  radios 24/32, pesos 800/900, tracking ancho, escala al presionar,
  translúcidos `bg-white/5`/`bg-black/25` y tintes Tailwind a roles
  error/tertiary; cabecera plana sin degradado ni halo; pausa de agua,
  perfil y desbloqueos en roles en claro y oscuro.

## Lo que no entró y por qué

Date/time pickers, carousel, tooltips, FAB menu, split buttons y
navigation rail/drawer no encajan en una app de mesa en móvil. Nada de
esto añade pasos al paso de cartas ni pone el móvil en medio de la
conversación: el principio de solo revelar roles manda también en M3.

## Verificación

Guardas en `scripts/test-interfaz.mjs` (saneado, sustitución de tema,
restauración exacta, tokens, anatomía, contraste AA por aritmética y
cada pasada de profundización). El ojo final es el OnePlus 9 de Jose:
claro y oscuro, principal, ajustes, una ronda en hold y swipe, y
apagar el modo para comprobar la vuelta exacta.

## Continuación 2026-12-16 (segunda parte de la sesión de 2 h)

- Label flotante visible en el campo de nombre (anatomía outlined
  completa: sube a la muesca al enfocar o con texto, error en rol
  error), Magistrado e insignia de alcalde en roles terciarios y
  botón de descifrar como tonal terciario grande. Fuera el dorado
  fijo #FFD700 y el cristal de esas pantallas.
- Extended FAB que se encoge a FAB (56, solo icono) al bajar por la
  principal y se despliega al volver arriba, con histéresis
  (260/140 px). Mismo botón y mismo toque; la etiqueta sigue en el
  DOM para el lector. Encaja sin tapar más contenido que antes.
- Auditoría visual: sin navegador disponible en esta máquina (ni
  Chromium ni Playwright), así que no hubo captura en vivo a
  412×915; auditoría estática de paneles fijos y aritmética en
  código. ErrorBoundary y PrestigeSequence pasaron a roles (eran
  velo negro con texto pizarra fijo). Queda pendiente la mirada en
  vivo en claro y oscuro, en el OnePlus de Jose.
- Estados vacíos (banco, ajustes, categorías, manual) y menú de
  autocompletado con patrón M3; filas y tarjetas sin escala al
  presionar.

### Material Symbols: evaluado, no implementado

Medido el 2026-12-16 con el paquete `material-symbols` 0.51.0:
la fuente Rounded completa pesa 5.440.120 B en woff2. La app usa
104 iconos Lucide distintos en 52 archivos. Subset real de 104
glifos: 102.312 B con ejes variables (FILL/wght/GRAD/opsz) o
7.572 B con ejes fijados a wght 400, FILL 0, GRAD 0, opsz 24
(haría falta un segundo subset o el eje FILL para el estado
seleccionado de la navigation bar). El coste de carga sería
asumible incluso en precache (+~100 KiB variable, +~8 KiB fijo).

No se implementó por coste de sustitución, no de carga: mapear
104 iconos a glifos equivalentes y mantener doble render (Lucide
fuera de M3, Symbols dentro) toca 52 archivos y arriesga
semántica visual en pantallas confirmadas, solo para el modo M3.
Los iconos actuales ya van a tamaño M3 (24 en navegación/FAB, 18
en botones etiquetados). Si Jose lo quiere, la vía es un
componente Icono con mapa Lucide→Symbols y subset generado en
build con fonttools, en una pasada propia.
- Confirmaciones como diálogo M3 (destructiva en rol error,
  cancelar como botón de texto), entradas emphasized sin zoom,
  filas de ajustes como ítems de lista M3 con leading circular y
  progreso lineal M3 (pista de 4, indicador primario).

## Tercera parte (2026-12-16, cierre de la sesión de 2 h)

- Revisión externa con Antigravity: intentada en modo plan, sin
  cuota (429, restablece en ~71 h). No se reintentó; la auditoría
  fue propia.
- Motion de contenedor: indicador de navigation bar deslizante
  (pastilla 64×32), entradas de hoja/diálogo/snackbar emphasized,
  fade-through de paneles y foco con state layer.
- Barrido de restos en secundarias: prestigio, desbloqueo y perfil
  legibles en claro; Centinela sin cristal inline; Pandora y Fiesta
  en roles; velos a scrim; tabs con inline ya no derrotan la
  selección M3; menús, error y carga con patrón M3.
- Restos menores de la auditoría cerrados el 2026-12-17 en local:
  la tile de categoría seleccionada lleva una sola señal (fondo,
  anillo y check del botón; contenedor y anillo interno apagados
  en M3) y el buscador del manual es una sola pastilla, sin la
  caja con borde que lo envolvía.
- Pendientes reales: mirada en vivo en el OnePlus (sin navegador
  en esta máquina) y Material Symbols como pasada propia si Jose
  lo quiere.
