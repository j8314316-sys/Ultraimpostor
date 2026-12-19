/** Versión visible de la app: fuente única para setup, Centinela y diagnóstico. */
export const APP_VERSION = '12.10';

export interface ReleaseNotesEntry {
    version: string;
    /** Fecha de la versión en formato AAAA-MM-DD, si se conoce. */
    date?: string;
    /** Novedades en lenguaje de mesa: qué se nota al jugar. */
    notes: string[];
}

/**
 * Notas de versión, de la más reciente a la más antigua.
 * Se leen en Ajustes → Sistema y datos → Notas de versión.
 *
 * CRITERIO PERMANENTE (Jose, 2026-12-19): cada pasada que se
 * fusione a main actualiza estas notas en la misma pasada, en
 * lenguaje de mesa y sin jerga interna. Si lo fusionado se nota
 * al jugar o cambia lo que la mesa ve, sube APP_VERSION (salto
 * menor: 12.5 → 12.6) y añade una entrada nueva al principio con
 * esa versión; si es un arreglo invisible, añade su línea a la
 * entrada actual. La interfaz no hay que tocarla; una guarda de
 * test exige que la primera entrada coincida con APP_VERSION.
 */
export const RELEASE_NOTES: ReleaseNotesEntry[] = [
    {
        version: '12.10',
        date: '2026-12-20',
        notes: [
            'Nuevo ajuste «Dificultad de la palabra» en Ajustes → Juego: Fácil, Normal, Difícil o Automático. Normal es el juego de siempre; Fácil y Difícil piden palabras de su tercio dentro de cada categoría, y Automático empieza suave y va apretando según avanza la noche sin quedarse clavado en un extremo.',
        ],
    },
    {
        version: '12.9',
        date: '2026-12-20',
        notes: [
            'Nueva animación de reparto con cuatro estilos en Ajustes → Sonido y efectos: El sobre lacrado, Órbita de INFINITUM, La mesa del ilusionista y Expediente intervenido, o sin animación. La última carta del barajado es la misma que queda cerrada al pasar el móvil, se puede saltar en cualquier momento y se puede previsualizar antes de jugar.',
        ],
    },
    {
        version: '12.8',
        date: '2026-12-19',
        notes: [
            'Al decidir en Renuncia, Sifón o Prisma, la carta se estira con una animación suave para ver todas las opciones de un vistazo, sin desplazar: la cabecera se compacta y la fila de abajo se encoge a una línea mientras decides.',
            'La píldora «Suelta para ocultar» ya no se pisa con el aviso de rol transferido ni con ningún otro distintivo de la carta.',
        ],
    },
    {
        version: '12.7',
        date: '2026-12-19',
        notes: [
            'Las cartas de decisión de Renuncia y Sifón ya no se cortan ni se pisan: cada opción se lee entera y, si no caben, se desplaza dentro de la carta con el botón de confirmar siempre a la vista.',
            'La píldora de testigo y la caja de información privilegiada ya no quedan tapadas por el icono ni por el botón Ocultar.',
        ],
    },
    {
        version: '12.6',
        date: '2026-12-19',
        notes: [
            'El manual ahora es una colección de expedientes ilustrados: cada protocolo y modo con su escena, también sin conexión.',
            'Las notas de versión se han mudado a Ajustes → Sistema y datos, y se actualizarán con cada cambio.',
            'Tus categorías propias ya no dicen «guardada» si no cupo en el dispositivo: quedan en esta sesión y conservas el texto para reintentarlo.',
            'Salir o recargar a mitad de debate sigue sin delatar a nadie, incluso si el teléfono se queda sin espacio al guardar.',
            'Sin pistas en una categoría, Prisma y Sifón ya no inventan una filtración: no hay testigo ni robo de una pista que no existe.',
            'Nombres largos, rondas restauradas y copias de versiones futuras quedan mejor protegidos: nada se borra ni se mezcla por accidente.',
            'Nuevo ajuste «Descanso de impostores» en Ajustes → Juego: si lo activáis, quien fue impostor en las últimas dos rondas tiene menos probabilidad de repetir.',
        ],
    },
    {
        version: '12.5',
        date: '2026-12-19',
        notes: [
            'La pantalla del reloj descansa sola: se atenúa al minuto sin tocar, se desplaza unos píxeles para cuidar la pantalla y el primer toque solo la despierta, sin pausar la ronda.',
            'El reloj se lee de un vistazo, más grande, y descifrar es mantener pulsado «Descifrar» mientras se llena el anillo.',
            'Protocolos y modos agrupados por lo que cambian: Información, Roles y Mesa.',
            'En Ajustes puedes decidir cuánto se protege a quien empieza: probabilidad de que abra el impostor sin Vanguardia, y con Vanguardia, segunda pista o una categoría que no es.',
            'Nuevo tema Negro OLED, negro de verdad para pantallas OLED, y la carta dice «Tu rol», sin aro de guiones y con la píldora «Suelta para ocultar» lejos del dedo.',
            'Progresión renovada: resumen de la mesa, ordenación y ficha de cada agente a pantalla completa con su próximo desbloqueo.',
            'Salir al menú a mitad de debate ya no delata a nadie: las estadísticas no se mueven hasta descifrar.',
        ],
    },
];
