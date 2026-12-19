/** Versión visible de la app: fuente única para setup, Centinela y diagnóstico. */
export const APP_VERSION = '12.5';

export interface ReleaseNotesEntry {
    version: string;
    /** Fecha de la versión en formato AAAA-MM-DD, si se conoce. */
    date?: string;
    /** Novedades en lenguaje de mesa: qué se nota al jugar. */
    notes: string[];
}

/**
 * Notas de versión, de la más reciente a la más antigua.
 *
 * Para publicar una versión nueva: sube APP_VERSION y añade aquí
 * una entrada nueva al principio con esa misma versión y sus
 * notas. La interfaz no hay que tocarla; una guarda de test exige
 * que la primera entrada coincida con APP_VERSION.
 */
export const RELEASE_NOTES: ReleaseNotesEntry[] = [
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
