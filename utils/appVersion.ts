/** Versión visible de la app: fuente única para setup, Centinela y diagnóstico. */
export const APP_VERSION = '12.14';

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
        version: '12.14',
        date: '2026-12-24',
        notes: [
            '«Descifrar» tiene un aura: un resplandor suave del color del tema rodea el botón en la pantalla del reloj y respira despacio; en reposo, en modo ligero o con movimiento reducido se queda quieto.',
            '«Puede empezar» puede entrar con animación, a elegir en Ajustes → Sonido y efectos: el velo se abre, foco de mesa o sello que cae. De fábrica sigue sin animación, como siempre, y dura lo mismo salga quien salga.',
            'En el reposo del reloj ahora todo desaparece con un fundido y solo queda el reloj en el centro de la pantalla; al tocar, todo vuelve como estaba.',
        ],
    },
    {
        version: '12.13',
        date: '2026-12-24',
        notes: [
            'Nueva categoría oficial «Navidad en la mesa», con 40 palabras de estas fechas: belén, turrón, campanadas, amigo invisible… También entra en la colección «Sabor de España».',
            'Si recargáis la app en pleno debate, vuelve la pantalla de siempre —quién puede empezar, el reloj donde iba y «Descifrar»— sin enseñar ningún rol hasta que la mesa decida descifrar.',
            'En modo discreto, elegir la pista del Oráculo ya no añade una espera que delate a quién le tocó decidir: su turno tarda lo mismo que los demás.',
            'Importar categorías propias ya no toca vuestra selección: si solo teníais algunas marcadas, las importadas quedan sin seleccionar hasta que las marquéis; sin filtro, o con todas marcadas, entran en juego.',
        ],
    },
    {
        version: '12.12',
        date: '2026-12-20',
        notes: [
            'Guardar un perfil ya dice la verdad: si no cabe en el dispositivo, avisa de que queda solo en esta sesión en vez de decir «guardado».',
            'Al importar categorías propias, el aviso dice cuáles entran en juego; y borrar una mientras se importa ya no la resucita.',
            'Si reanudas una ronda tras recargar, conserva la Memoria, la compensación de Vanguardia y las categorías con las que se repartió, aunque hayas cambiado ajustes entre medias.',
            'El manual aclara que recorrer tu carta con el lector de pantalla la lee en voz alta: con auriculares, no en altavoz.',
        ],
    },
    {
        version: '12.11',
        date: '2026-12-20',
        notes: [
            'El «Descanso de impostores» ahora mira de verdad las dos últimas rondas: antes leía las más antiguas del historial y descansaba a quien no tocaba.',
            'En la animación de reparto, un doble toque al saltar ya no confirma la puerta por accidente: hay que tocar «Soy…» a propósito.',
            'La pantalla de cartas ya no se desplaza: en cualquier método (mantener, deslizar o Memoria) la carta, el botón «Siguiente jugador» y el pie caben enteros sin hacer scroll, también con la decisión estirada.',
            'Centinela ya no borra el historial si importas el archivo equivocado, y el historial descargado se puede volver a importar tal cual. «Reset Estadísticas» ahora borra el historial entero de verdad.',
            'La ruptura Ciego sortea de verdad sin memoria también con dos impostores, y en Memoria la palabra secreta ya no puede aparecer disfrazada con otra grafía entre los distractores.',
            'Con el reloj de debate en marcha la pantalla se mantiene encendida aunque apagues el reposo del reloj o revises tu carta; el primer toque en reposo sigue solo despertando, también si es un toque largo.',
            'En tus categorías propias, una pista que contenga la palabra civil o la del impostor ya no se puede guardar, y los avisos al guardar se leen aunque todo vaya bien.',
            'Los presets se pueden deshacer también al reabrir su pantalla, y deshacer ya no pisa tus favoritas ni tus ajustes de Fiesta tocados después.',
            'Fiesta: la pausa de agua empieza a contar al volver a la sala, no durante el debate; Resaca también baja a agua al pasar el móvil y al cerrar la ronda, y el brindis de cierre cuenta bien las rondas de la noche.',
            'Ajustes se lee bien en todos los temas, con Material activo el selector de temas se bloquea sin tocar el guardado, y los mensajes Fiesta ya no irrumpen sobre el reparto ni los diálogos.',
            'Con mesas grandes el resumen Fiesta dice «Bufón ×2» en vez de repetir el nombre, y las estadísticas ya no dicen que no hay rondas cuando el historial sí las tiene.',
            'La app arranca directamente con tu Material, fuente, contraste y texto grande, sin fogonazo inicial; buscar en ajustes y en el manual va más ligero, y en modo ligero los resplandores se funden en vez de quedar como manchas sólidas.',
        ],
    },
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
