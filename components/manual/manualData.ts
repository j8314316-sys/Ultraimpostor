import { CardData } from './ManualCard';
import { CodeBlockData } from './ManualCodeBlock';
import { ManualArtName } from './manualArtLoaders';

export interface ManualSubsection {
    title: string;
    content: string;
    cards?: CardData[];
    codeBlocks?: CodeBlockData[];
}

export interface ManualSection {
  id: string;
  title: string;
  content: string;
  subsections: ManualSubsection[];
}

/** Ilustración de expediente del manual (brief artístico de Jose,
 * 2026-12-19): sin texto, un solo teléfono, paleta de la casa.
 * La imagen vive incrustada como datos de texto (WebP en base64) y se
 * carga diferida por escena; ver manualArtLoaders.ts. */
export interface ManualArt {
  name: ManualArtName;
  alt: string;
  format: 'wide' | 'portrait' | 'square';
}

const art = (name: ManualArtName, alt: string, format: ManualArt['format'] = 'wide'): ManualArt => ({
  name,
  alt,
  format,
});

/** Cabecera ilustrada por sección del manual. */
export const manualArtBySection: Record<string, ManualArt> = {
  introduccion: art('introduccion', 'Un grupo de amigos alrededor de una mesa con un único teléfono en el centro; una figura destaca bajo luz roja y el resto queda en tonos fríos.'),
  reglas: art('reglas', 'Varias manos pasan un único teléfono con una carta secreta luminosa en la pantalla.'),
  infinitum: art('infinitum', 'Red abstracta violeta de conexiones entre identidades enmascaradas y cartas.'),
  progresion: art('progresion', 'Medallas, trofeos y emblemas dorados elegantes sobre fondo oscuro.', 'square'),
  estrategias: art('estrategias', 'Personas alrededor de una mesa con miradas cruzadas y cartas ocultas.'),
};

/** Ilustración por subsección, clave «seccion:Título». */
export const manualArtBySubsection: Record<string, ManualArt> = {
  'roles:Civil': art('civil', 'Investigador civil bajo luz verde esmeralda sosteniendo una carta con un símbolo abstracto.', 'portrait'),
  'roles:Impostor': art('impostor', 'Impostor bajo luz roja con una máscara elegante parcialmente fragmentada.', 'portrait'),
  'roles:Arquitecto': art('arquitecto', 'El Arquitecto elige entre dos cartas luminosas doradas.', 'portrait'),
  'roles:Oráculo': art('oraculo', 'El Oráculo elige entre símbolos de pista flotantes de luz cian.', 'portrait'),
  'roles:Magistrado (alcalde)': art('magistrado', 'El Magistrado junto a una balanza dorada de desempate.', 'portrait'),
  'roles:Nexus': art('nexus', 'Dos impostores unidos por hilos rojos que revelan que se conocen.'),
  'modos:Troll (Pandora)': art('pandora', 'Una caja misteriosa libera máscaras y símbolos caóticos.'),
  'modos:Memoria': art('memoria', 'Una carta rodeada de símbolos abstractos que se desvanecen como humo.'),
  'modos:Renuncia': art('renuncia', 'Una máscara roja pasa de una persona a otra en secreto.'),
  'modos:Sifón': art('sifon', 'Un impostor absorbe la luz de las pistas mientras sus compañeros la pierden.'),
  'modos:Prisma y Prisma Lite': art('prisma', 'Una figura ante dos caminos: uno luminoso con información y otro oscuro sin pistas.'),
};

/**
 * Manual de Entrevelo, reescrito desde la lógica real del reparto.
 *
 * Principio que lo ordena todo: la app solo reparte y revela roles en
 * secreto. La partida —describir, sospechar, debatir y decidir— ocurre
 * en la vida real, en la mesa. La app no vota, no arbitra, no sabe
 * quién ha ganado y no dirige la conversación. El temporizador es un
 * reloj ambiental opcional y el iniciador sugerido (Vocalis) es solo
 * eso: una sugerencia que la mesa puede ignorar, aunque el historial
 * de Vocalis asume que se siguió (decisión de Jose, 2026-12-19).
 */
export const manualSections: ManualSection[] = [
  {
    id: 'introduccion',
    title: 'Introducción',
    content: 'Entrevelo reparte roles secretos para el juego del impostor, de 3 a 20 jugadores en un mismo dispositivo. Todos saben la palabra. Menos uno.\n\nLa app se encarga del reparto y del revelado secreto; la partida se juega hablando, en persona.',
    subsections: [
      {
        title: 'Qué hace la app (y qué no)',
        content: 'La app elige la palabra, asigna quién es civil y quién impostor, aplica los protocolos que hayáis activado y guarda el historial de repartos para equilibrar las siguientes rondas.\n\nLa app no recoge votos, no elimina a nadie, no declara ganadores y no sabe cómo ha terminado vuestra partida. Eso lo decidís vosotros en la mesa, con vuestras reglas.',
        cards: [
          {
            type: 'highlight',
            title: 'El principio de Entrevelo',
            content: [
              'El móvil reparte y revela; la mesa juega.',
              'Ningún texto de la app es una orden: las sugerencias (quién podría empezar, el reloj) son opcionales.',
              'La progresión premia participar y vivir protocolos, nunca «ganar», porque la app no conoce el resultado.',
            ]
          }
        ]
      },
      {
        title: 'La ronda, en cuatro pasos',
        content: '1. Preparación: nombres, número de impostores, categorías y protocolos.\n2. Revelado: pasad el móvil; cada uno mira su carta en secreto.\n3. Mesa: describid, preguntad y sospechad en persona. La app solo muestra un reloj ambiental opcional y una sugerencia de quién podría empezar.\n4. Cierre: cuando la mesa lo decida, mantened pulsado para ver la palabra y los impostores… o salid sin revelar, si preferís dejar el misterio. Si la app se recarga durante el debate, vuelve a esa misma pantalla neutra —quién empieza, reloj y «Descifrar»— sin mostrar ningún rol.',
      },
      {
        title: 'Gestos',
        content: 'El móvil se pasa siempre en el orden de jugadores del menú principal, en todos los modos: ningún protocolo baraja ese orden (la animación de reparto es solo visual). En Ajustes → Sonido y efectos puedes elegir su estilo —El sobre lacrado, Órbita de INFINITUM, La mesa del ilusionista o Expediente intervenido— o apagarla; se aplica a la ronda siguiente, se puede previsualizar con un nombre de prueba y se puede saltar en cualquier momento. La última carta del barajado es la misma que queda cerrada en la puerta de pase, y entre turnos no se repite el barajado. Según el método de revelado que elijáis en ajustes, la carta se muestra manteniendo pulsado, deslizando o memorizando unas palabras que desaparecen (Memoria). En la pantalla de cierre, revelar el resultado exige mantener pulsado unos instantes, para que nadie lo destape por accidente.\n\nAntes de la primera carta siempre hay una pantalla neutra de entrega; si activáis «pasar el teléfono», también entre carta y carta aparece una pantalla neutra con el nombre de quien sigue, para entregar el móvil sin miradas accidentales; quien lo recibe confirma tocando «Soy X, ver mi carta» y la puerta no avanza sola. Sin excepciones: todas las decisiones de protocolo aparecen dentro de la misma carta y con el mismo gesto que el resto, para que de fuera no se distinga quién decide. El Arquitecto, cuando sale, es siempre el primer jugador de la lista y elige la palabra en su turno; el Oráculo decide la pista en su turno, antes de que revele el primer impostor y con margen, sin que nadie le pase el móvil fuera de orden.',
        cards: [
          {
            type: 'warning',
            title: 'Privacidad',
            content: 'Nadie debería ver la carta de otro durante el revelado. Y ojo con «revisar rol» si lo activáis: permite abrir la carta de cualquier jugador de la lista, también las ajenas. Usadlo solo si la mesa está de acuerdo.'
          }
        ]
      }
    ]
  },

  {
    id: 'reglas',
    title: 'Reglas básicas',
    content: 'No hay un reglamento impuesto por la app: hay un reparto justo y unas costumbres de mesa que podéis adaptar.',
    subsections: [
      {
        title: 'Preparación',
        content: 'Añadid de 3 a 20 jugadores y elegid cuántos impostores habrá. Como referencia orientativa —no una norma—: 1 impostor funciona bien hasta 6 jugadores, 2 entre 7 y 12, y 3 o más en grupos grandes.\n\nSin filtro de categorías, entran todas. Si marcáis algunas, la palabra saldrá solo de las marcadas.',
      },
      {
        title: 'El revelado',
        content: 'Cada jugador ve su carta en secreto: los civiles, la palabra; el impostor, solo que lo es y, si el modo Pistas está activo, una pista relacionada. Sin Pistas, el impostor no recibe ninguna pista.\n\nAlgunos protocolos piden una decisión secreta en la propia carta (Renuncia, Sifón, Prisma). Esa decisión solo la conoce quien la toma, salvo lo que el propio protocolo filtre a otros jugadores en sus cartas.',
      },
      {
        title: 'En la mesa',
        content: 'A partir de ahí, la partida es vuestra: turnos de descripción, preguntas, acusaciones, votaciones a mano alzada o lo que acordéis.\n\nLa app sugiere un iniciador (protocolo Vocalis) para romper el hielo —«Puede empezar»— y muestra un reloj ambiental que podéis pausar o ignorar. Ninguna de las dos cosas obliga a nada ni pone límite a la conversación; eso sí, para no repetir iniciador la app da por hecho que la sugerencia se siguió, así que cuenta al sugerido como quien empezó.',
      },
      {
        title: 'Cerrar la ronda',
        content: 'Cuando la mesa decida que la ronda ha terminado, mantened pulsado el botón de resultados para ver la palabra, los impostores y un resumen del reparto.\n\nTambién podéis salir sin revelar: la salida pide una doble confirmación y no destapa nada. Mientras una ronda no se descifre ni empiece otra, las estadísticas, la progresión y el resumen de la noche siguen enseñando el estado anterior a esa ronda, para que salir al menú no delate a nadie; al descifrar, o al empezar la siguiente, se actualizan. La app no registra quién ganó en ninguno de los dos casos.',
        cards: [
          {
            type: 'info',
            title: 'Ejemplo de descripciones',
            content: 'Palabra: PIZZA\nCivil: «Lleva queso y tomate».\nCivil: «Suele ser redonda».\nImpostor (con pista «horno»): «Se hace al horno y se comparte».\nLa gracia está en ser reconocible para los civiles sin regalar la palabra al impostor.'
          }
        ]
      }
    ]
  },

  {
    id: 'ejemplos',
    title: 'Ejemplos',
    content: 'Tres repartos posibles para ver cómo se combinan los protocolos. Son ejemplos ilustrativos, no partidas registradas.',
    subsections: [
      {
        title: 'Ronda clásica (5 jugadores, 1 impostor, con Pistas)',
        content: 'Palabra: MÓVIL. Cuatro civiles la ven; el impostor solo recibe una pista, por ejemplo «pantalla».\n\nEn la mesa, los civiles describen sin decir la palabra y el impostor intenta sonar específico con lo poco que sabe. La app no interviene hasta que decidáis revelar el resultado.',
      },
      {
        title: 'Renuncia con transferencia (6 jugadores, 2 impostores)',
        content: 'Renuncia exige al menos 2 impostores. A uno de ellos, al ver su carta, se le ofrece en secreto: aceptar el rol, rechazarlo o transferirlo.\n\nSi transfiere, pasa a ser civil y testigo: sabe que el rol cambió de manos, pero no a quién. El nuevo impostor será un civil que aún no ha revelado su carta, elegido por la app sin anunciarlo. El otro impostor original sigue siéndolo.\n\nSi en cambio rechaza, pasa a civil y su plaza la ocupa un sustituto forzado entre los civiles que aún no han revelado: el número de impostores no baja, y el sustituto sabrá en su carta que recibió el rol.',
        cards: [
          {
            type: 'info',
            title: 'Por qué hacen falta 2 impostores',
            content: 'Con un solo impostor, rechazar o transferir dejaría el reparto sin sentido o delataría el cambio. Por eso Renuncia (y Sifón) solo se ofrecen con 2 o más impostores.'
          }
        ]
      },
      {
        title: 'Prisma (5 jugadores, 1 impostor)',
        content: 'Prisma es el dilema del impostor solitario, y solo aparece si no es el último en revelar.\n\nSobrecarga: recibe dos pistas, pero esas mismas pistas se filtran a los civiles que revelen después de él, salvo al inmediato (si el impostor revela el primero, ese civil lo identificaría). En Prisma Lite, la filtración llega a un solo civil posterior, nunca al inmediato; y si el inmediato es el único civil posterior, esa ronda no hay filtración.\n\nEclipse: juega sin ninguna pista y nadie recibe filtración ni queda como testigo. Es la opción valiente… o la temeraria.',
      }
    ]
  },

  {
    id: 'roles',
    title: 'Roles',
    content: 'Además de civiles e impostores, algunos protocolos añaden papeles especiales. Todos se reparten en secreto, salvo el alcalde del Magistrado, que se anuncia en público.',
    subsections: [
      {
        title: 'Civil',
        content: 'Conoce la palabra secreta. Su carta puede incluir información extra si un protocolo se la filtra (por ejemplo, las pistas de una Sobrecarga de Prisma o de un Sifón).',
      },
      {
        title: 'Impostor',
        content: 'No conoce la palabra. Con el modo Pistas recibe una pista de una palabra; sin Pistas, solo sabe que es el impostor. Algunos protocolos pueden darle dos pistas (Vanguardia, Sobrecarga, Sifón) o ninguna (Eclipse, Silencio).',
      },
      {
        title: 'Arquitecto',
        content: 'Solo puede serlo el primer jugador de la lista: en su turno, dentro de su carta, elige la palabra de la ronda entre dos opciones y después ve su carta como todos. Nadie más sabe qué palabra descartó. Aunque el modo esté activo no aparece en todas las rondas: su aparición es probabilística y, si el primer jugador resulta impostor, esa ronda no hay Arquitecto. Que no salga no demuestra nada: la mayoría de rondas sin Arquitecto son simplemente rondas en las que no tocó.',
      },
      {
        title: 'Oráculo',
        content: 'Un civil que, en su turno y dentro de su carta, elige en secreto qué pista recibirán los impostores entre las candidatas de la palabra (tres en el catálogo; menos si vuestra categoría propia tiene menos pistas, y ninguna si no tiene): una generosa ayuda a disimular; una críptica los deja más vendidos. Si el iniciador sugerido es impostor (Vanguardia con segunda pista), además de la elegida recibe una extra sorteada; con categoría excluida conserva la elegida y sabe una categoría a la que la palabra no pertenece.\n\nRequiere el modo Pistas. Para que la pista llegue a tiempo, el Oráculo siempre va antes del primer impostor en el orden de revelado y con al menos un jugador de margen, nunca justo delante; su aparición es probabilística, así que si el impostor va de los primeros puede no haber Oráculo esa ronda, y que no salga no demuestra dónde va el impostor. Nadie anuncia quién es el Oráculo ni qué pista eligió. En modo discreto elegir no añade ninguna espera: su turno no tarda más por ser el Oráculo.',
      },
      {
        title: 'Magistrado (alcalde)',
        content: 'Un civil confirmado cuyo nombre se anuncia en público al terminar el revelado: es el único rol que la app anuncia. Su papel en la mesa es desempatar: si vuestra votación empata, su voto cuenta doble para romper el empate. No es un voto doble permanente ni un árbitro del debate.\n\nNecesita un mínimo de jugadores (6 por defecto, configurable) y al menos 3 civiles, y aun así no sale en todas las rondas elegibles: aparece en torno al 85 % de ellas, pero su ausencia es ambigua a propósito, para que no delate una ronda Troll (donde el Magistrado no sale). Como se anuncia, todo el mundo sabe que es civil: también los impostores.',
        cards: [
          {
            type: 'highlight',
            title: 'Anuncio público',
            content: 'A diferencia del resto de roles, el alcalde no debe esconderse: la app lo presenta a toda la mesa. Su única ventaja es el desempate.'
          }
        ]
      },
      {
        title: 'Vanguardia',
        content: 'Si el jugador sugerido para empezar a hablar resulta ser impostor, recibe una compensación por abrir la conversación sin saber la palabra: una segunda pista, o saber una categoría a la que la palabra no pertenece, según lo elegido en Ajustes → Juego → Quién empieza. Requiere el modo Pistas.',
      },
      {
        title: 'Testigo (Renuncia)',
        content: 'Quien transfiere su rol de impostor pasa a civil y testigo: sabe que hubo un cambio, pero no quién recibió el rol. Rechazar el rol no deja testigo, aunque el sustituto forzado sí sabe por su carta que recibió la plaza; el resto de la mesa no lo sabe por la app.',
      },
      {
        title: 'Nexus',
        content: 'Con 2 o más impostores, cada uno ve en su carta quiénes son sus compañeros. Pueden cubrirse… o venderse. Los civiles no reciben ningún aviso.',
      },
      {
        title: 'Sifonador y sifonados',
        content: 'En el protocolo Sifón, un impostor puede quedarse dos pistas dejando a sus compañeros impostores sin ninguna (sifonados) y filtrando esas pistas a los civiles que revelen después de él, salvo al primero de ellos (si el sifonador revela el primero, ese civil lo identificaría).',
      },
      {
        title: 'Roles de Fiesta',
        content: 'El modo Fiesta reparte papeles sociales encima del rol normal (pueden caer en civiles o impostores). Se sortean evitando repetir a quien los tuvo en rondas recientes, y cada carta dice su poder:\n\n• Camarero: siempre hay uno; una vez por ronda puede mandar un trago (o un reto social, sin alcohol) a quien quiera.\n• VIP (4+ jugadores): una vez por ronda puede librarse de un reto y pasarlo a otra persona.\n• Alguacil (4+ jugadores): una vez por ronda puede imponer silencio de brindis.\n• Bufón (4+ jugadores; dos Bufones con 16+): si hace reír a la mesa antes del debate, elige quién brinda o hace el reto con él.\n• Cronista (8+ jugadores): al cerrar la ronda cuenta la anécdota de la noche en una frase; si la mesa aplaude, elige compañía de brindis o reto.\n• Anfitrión (12+ jugadores): una vez por ronda puede declarar pausa de agua para toda la mesa.\n\nCon menos de 4 jugadores solo se reparte el Camarero. En la pantalla principal se ve qué roles entran con vuestra mesa y la intensidad de la noche. Cada 5 rondas Fiesta de la sesión, la app impone una pausa de hidratación con agua de 15 segundos antes de seguir: es la única imposición de Fiesta y no se puede saltar. Son papeles para animar la mesa; cualquier reto asociado es una propuesta, nunca una obligación.',
      }
    ]
  },

  {
    id: 'modos',
    title: 'Modos y Protocolos',
    content: 'Cada modo cambia el reparto, no la forma de jugar en la mesa. Algunos solo se ofrecen cuando el reparto lo permite, y varios son probabilísticos: activarlos no garantiza que aparezcan en una ronda concreta.',
    subsections: [
      {
        title: 'Pistas',
        content: 'El impostor recibe una pista de una palabra en lugar de quedarse a ciegas. Es la base de Oráculo, Vanguardia, Sifón y Prisma, que necesitan que exista una pista. En categorías propias sin pistas, el impostor juega sin pista aunque el modo esté activo, y esos protocolos se degradan sin inventar pistas.',
      },
      {
        title: 'Dificultad de la palabra',
        content: 'En Ajustes → Juego podéis elegir qué tan dura es la palabra para el impostor: Fácil, Normal, Difícil o Automático. Cada palabra está clasificada dentro de su categoría según lo común o específica que es y lo que sus pistas dejan adivinar: «difícil» en Objetos Cotidianos no es lo mismo que en Filosofía, porque la categoría ya marca el terreno.\n\nNormal es el juego de siempre, sin ponderar, y viene de fábrica. Fácil y Difícil piden su tercio de la categoría: sale casi siempre, pero no es un filtro cerrado y la anti-repetición sigue mandando, así que el nivel no hace repetir palabras mientras queden sin usar en la categoría (si se agota entera, el ciclo empieza de nuevo, como siempre). Automático va cambiando el objetivo ronda a ronda: empieza suave, aprieta poco a poco según avanza la noche y nunca se queda clavado en un extremo; tras una pausa larga vuelve a calentar. Solo cuenta rondas jugadas, tamaño de mesa y protocolos activos: la app no sabe quién ganó y no lo usa.\n\nEl nivel de cada ronda no se anuncia en la carta ni en resultados. Si el Arquitecto elige palabra, sus dos opciones favorecen el nivel pedido (ponderación suave, no filtro cerrado). En categorías propias muy pequeñas (menos de 6 palabras) no hay tercio que valga y la dificultad no actúa.',
      },
      {
        title: 'Troll (Pandora)',
        content: 'De vez en cuando la ronda sale torcida a propósito y sin anunciarlo: todos impostores (Espejo Total), un solo civil y el resto impostores (Civil Solitario) o ningún impostor (Falsa Alarma).\n\nLa probabilidad base es del 7,5 % por ronda y las bonificaciones del historial (muchas rondas normales seguidas, rondas muy rápidas, patrones previsibles) pueden subirla bastante, con tope del 35 %; con el modo Fiesta sube más a partir de la sexta ronda Fiesta de la noche. Jugad normal: el descubrimiento forma parte de la broma.\n\nEn una ronda Troll no salen Arquitecto, Oráculo, Magistrado, Renuncia, Sifón, Prisma ni Vanguardia: el evento los sustituye en silencio. Sí pueden convivir Fiesta, Memoria y Pistas; Nexus no, porque listaría a los compañeros y rompería el secreto del evento. Tras un Troll, Pandora descansa al menos dos rondas.',
      },
      {
        title: 'Memoria',
        content: 'La carta se vuelve fugaz: ves varias palabras durante unos segundos y debes memorizar la tuya antes de que desaparezca.\n\nEl civil ve su palabra entre distractores: de otras categorías en fácil (la suya destaca por tema), mitad y mitad en normal, y de la misma categoría en difícil y extremo. El impostor solo ve distractores: ninguna de las palabras que ve es la palabra secreta, así que debe improvisar con lo que recuerde de ellas. La pista normal no se muestra en Memoria; sí se muestran la pista elegida por el Oráculo, las de Vanguardia, las pistas ganadas con Sifón o Sobrecarga de Prisma y el aviso de rol transferido de Renuncia. Si una filtración te llega, la lees en los distintivos de la propia carta mientras memorizas: no hay una pausa posterior para leerla.\n\nSi alguien necesita más tiempo para leer, en Ajustes → Cartas → Configuración de memoria hay un tiempo extra ×1,5 o ×2 que multiplica los segundos de cualquier dificultad y se conserva al cambiar de dificultad o aplicar un modo rápido.',
      },
      {
        title: 'Arquitecto',
        content: 'El primer jugador de la lista puede elegir la palabra entre dos opciones en su turno. Aparición probabilística, no garantizada cada ronda; si el primero es impostor, no hay Arquitecto.',
      },
      {
        title: 'Oráculo',
        content: 'Un civil elige en secreto, entre las candidatas de la palabra, la pista que recibirán los impostores. Requiere Pistas; va antes del primer impostor con margen y su aparición es probabilística.',
      },
      {
        title: 'Vanguardia',
        content: 'Compensación para el impostor si le toca ser el iniciador sugerido: segunda pista o categoría excluida, a elegir en Ajustes → Juego → Quién empieza. Requiere Pistas.',
      },
      {
        title: 'Nexus',
        content: 'Los impostores se conocen entre sí. Solo tiene efecto con 2 o más impostores en el reparto final.',
      },
      {
        title: 'Fiesta',
        content: 'Roles sociales sorteados evitando repetir a quien los tuvo en rondas recientes (escalan con la mesa: Cronista desde 8 jugadores, Anfitrión desde 12 y segundo Bufón desde 16), propuestas de retos entre rondas, brindis de cierre al llegar a resultados y pausa de hidratación cada 5 rondas Fiesta. El preset «Fiesta» no lo activa: la bebida es opt-in y se enciende a mano en Protocolos si la mesa quiere. En Ajustes → Juego → Modo Fiesta podéis elegir intensidad automática o manual (Aperitivo, Hora punta, After hours, Resaca), frecuencia de mensajes, retos sin alcohol, voz de los mensajes y modo altavoz. Todo lo que proponga es opcional para cada persona, con una única excepción: cada 5 rondas Fiesta la pausa de agua de 15 segundos bloquea empezar la siguiente. La mesa decide qué hace con el resto.',
      },
      {
        title: 'Renuncia',
        content: 'Con 2 o más impostores y al menos 5 jugadores, a un impostor puede ofrecérsele en secreto aceptar su rol, rechazarlo (pasa a civil y un sustituto forzado ocupa su plaza) o transferirlo a un civil que aún no ha revelado (pasa a civil y testigo, sin saber a quién fue el rol).\n\nLa oferta es probabilística y depende, entre otras cosas, de su racha previa de civil. No aparece en todas las rondas ni para cualquier impostor. El receptor o sustituto se elige fuera de la cuarentena de INFINITUM siempre que la mesa lo permite: quien acaba de ser impostor no recibe el rol por esta puerta, así que Renuncia no repite impostor de una ronda a la siguiente.',
      },
      {
        title: 'Sifón',
        content: 'Dilema entre impostores; requiere Pistas y 2 o más impostores, y no coincide en la misma ronda con Renuncia. El último impostor en el orden de revelado nunca es el candidato a decidir.\n\n• Sifón: recibe dos pistas, sus compañeros impostores que aún no han revelado quedan sin pista y las pistas se filtran a los civiles que revelen después de él, salvo al primero de ellos; si ese es el único civil posterior, esa ronda no hay filtración.\n• Silencio: juega sin ninguna pista; el resto no cambia.\n• Integridad: conserva su pista normal; el dilema pasa al siguiente impostor elegible si queda alguno (el último en revelar nunca decide) y si no, se cierra cooperando. Sifonar sustituye la pista que hubiera elegido el Oráculo: las dos pistas ganadas son las que se filtran.',
      },
      {
        title: 'Prisma y Prisma Lite',
        content: 'Dilema del impostor solitario: requiere Pistas, exactamente 1 impostor y que no sea el último en revelar.\n\n• Sobrecarga: recibe dos pistas, filtradas a los civiles que revelen después de él salvo al inmediato; sustituyen la pista que hubiera elegido el Oráculo. En Prisma Lite, la filtración llega a un solo civil de los posteriores, nunca al inmediato.\n• Eclipse: juega sin pistas, sin filtración y sin testigo.\n\nPrisma y Prisma Lite son excluyentes: se activa uno u otro.',
      },
      {
        title: 'Magistrado',
        content: 'Alcalde civil anunciado en público al acabar el revelado, con voto de desempate si la votación de la mesa empata. Mínimo de jugadores configurable (6 por defecto), al menos 3 civiles y aparición probabilística en rondas elegibles, para que su ausencia no delate un Troll.',
      }
    ]
  },

  {
    id: 'infinitum',
    title: 'Sistema INFINITUM',
    content: 'El motor que reparte los roles buscando equilibrio a largo plazo, para que no siempre le toque al mismo.',
    subsections: [
      {
        title: 'Cómo reparte',
        content: 'Cada jugador tiene un historial local (rondas jugadas, proporción de veces impostor, racha de civil, roles recientes). INFINITUM pondera la elección: quien lleva mucho sin ser impostor tiene más probabilidad; quien lo acaba de ser, mucha menos. No es azar puro ni una garantía: sigue habiendo sorteo.\n\nEl historial se guarda en el dispositivo y solo se actualiza cuando el revelado se completa, con los roles finales tras las decisiones de protocolo.\n\nDescanso de impostores (Ajustes → Juego, apagado de fábrica): si la mesa lo activa, quien fue impostor en la última ronda (sin contar rondas Troll) tiene mucha menos probabilidad de repetir y quien lo fue en la anterior algo menos; no es imposible que repita, y si casi toda la mesa fue impostora hace poco, el descanso no se aplica para no bloquear el reparto. Como la mesa sabe que está activado, quien acaba de ser impostor parte con ventaja para parecer civil: es una decisión de mesa.',
      },
      {
        title: 'Paranoia y rupturas de patrón',
        content: 'Si el reparto se vuelve demasiado predecible, el sistema puede romper el patrón una ronda: atenuar el historial que usa para ponderar (Leteo), favorecer a quien menos probable era (Espejo) o sortear sin ponderar (Ciego). Son ajustes internos del reparto; la app no los anuncia durante la ronda.',
      },
      {
        title: 'Vocalis: el iniciador sugerido',
        content: 'Vocalis sugiere quién podría empezar a hablar. Es un sorteo con memoria: quien empezó en la ronda anterior casi nunca repite, quien empezó hace dos o tres rondas tiene menos probabilidad, y quien lleva más de diez rondas sin empezar tiene el triple. Sigue siendo probabilístico: no garantiza una rotación completa ni se puede predecir.\n\nLa sugerencia es para romper el hielo y la mesa puede empezar por quien quiera, pero la app asume que se siguió: el historial cuenta al iniciador sugerido de cada ronda como quien efectivamente empezó a hablar, y sobre esa base evita repetirle.\n\nDe fábrica el sorteo no mira quién es impostor: que empiece es tan probable como su proporción en la mesa, salvo con Arquitecto, a quien casi nunca sugiere empezar (en mesa de 6 con 1 impostor, el iniciador es impostor el 19,7 % en vez del 16,7 %). En Ajustes → Juego → Quién empieza podéis bajar o subir esa probabilidad para cuando Vanguardia no compensa; si la mesa conoce el ajuste, quién empieza empieza a decir algo sobre su rol, así que es una decisión de mesa, no un truco secreto.',
      }
    ]
  },

  {
    id: 'progresion',
    title: 'Progresión',
    content: 'XP, niveles, medallas, trofeos, coleccionables y prestigio por rondas repartidas y protocolos vividos. Sin victorias: la app no sabe quién gana, así que nada de la progresión depende de ganar.',
    subsections: [
      {
        title: 'De dónde sale la XP',
        content: 'Participar en una ronda repartida, ser impostor o alcalde, estrenar una categoría, jugar con protocolos activos, mantener rachas de civil o de impostor, vivir una Renuncia o un evento Troll… Todo se calcula con lo que la app sí conoce: el reparto. Para la XP cuentan hasta 4 protocolos por ronda: activar más añade juego, no más XP, así que nadie tiene que cargar la mesa de protocolos para progresar.',
      },
      {
        title: 'Medallas, trofeos y prestigio',
        content: 'Los hitos se desbloquean por acumulación (rondas, roles, categorías, protocolos), no por resultados en la mesa. Al completar el recorrido de niveles se puede prestigiar y seguir acumulando con multiplicadores mayores.',
      }
    ]
  },

  {
    id: 'categorias',
    title: 'Categorías',
    content: 'El catálogo reúne decenas de categorías con pares de palabras y pistas. También podéis crear las vuestras.',
    subsections: [
      {
        title: 'Sin filtro: todas',
        content: 'Si no marcáis ninguna categoría, entran todas: es el estado «Todas (sin filtro)», no «ninguna». Al marcar algunas, la palabra sale solo de las marcadas. Volver a dejar la selección vacía restaura el sin filtro.',
      },
      {
        title: 'Cómo se elige la categoría',
        content: 'La app evita repetir categorías y palabras recientes y favorece las menos jugadas. Hay ajustes para la intensidad de esa anti-repetición, para dar más peso a favoritas o a categorías raras, y dos modos de orden: Explorador (baraja: cada categoría sale una vez antes de repetir; si el Arquitecto elige la palabra, no se le ofrecen categorías ya jugadas en el ciclo y el deck marca la categoría jugada) y Rotación (orden secuencial de tu selección; si Rotación y Explorador están a la vez, manda Rotación; al Arquitecto no se le ofrece la categoría que la Rotación jugará la ronda siguiente, para no repetirla dos veces seguidas).',
      },
      {
        title: 'Favoritas y bloqueo temporal',
        content: 'Marcar una categoría como favorita aumenta su peso en el sorteo, y con «Solo favoritas» en Categorías la mesa juega solo con ellas en un toque (con deshacer). Bloquearla la aparta temporalmente del reparto durante unas rondas. Si el bloqueo dejara el conjunto vacío, la app lo ignora para poder repartir.',
      },
      {
        title: 'Categorías propias y conjuntos',
        content: 'Podéis crear categorías de vuestra mesa (la familia, el curro, vuestro barrio), importarlas y exportarlas en JSON, y guardar selecciones como conjuntos reutilizables. Las categorías propias entran en el reparto como una más, también en el estado sin filtro. Importar no cambia vuestra selección: si teníais solo algunas categorías marcadas, las importadas quedan sin seleccionar hasta que las marquéis en el selector; sin filtro, o con todas marcadas, entran en juego.',
      }
    ]
  },

  {
    id: 'configuracion',
    title: 'Configuración',
    content: 'Ajustes de preparación, revelado e interfaz. Todo se guarda en el dispositivo.',
    subsections: [
      {
        title: 'Presets de experiencia',
        content: 'Combinaciones de protocolos listas para un toque, en su propia pantalla desde «¿Cómo jugamos hoy?» en la principal. La app recomienda uno según vuestra mesa e historial (jugadores, rondas repartidas y si hay alguien nuevo), pero no aplica nada sola: cada preset enseña qué cambiaría respecto a tu configuración actual y, si la mesa es pequeña para su forma completa, qué entra y qué no. Al aplicar uno, los modos se ajustan a lo que el reparto permite (por ejemplo, Renuncia solo con 2 o más impostores) y puedes deshacer para volver a tu configuración.',
      },
      {
        title: 'Revelado',
        content: 'Método de revelado (mantener o deslizar), modo discreto, pantalla de «pasar el teléfono» y, si lo activáis, «revisar rol» durante la conversación. Ojo: revisar rol permite abrir la carta de cualquier jugador de la lista, también las ajenas; activadlo solo si la mesa está de acuerdo. Mientras el móvil pasa de mano en mano, la app mantiene la pantalla encendida para que no se apague a mitad del revelado, y la suelta si pasan diez minutos sin tocar. En la pantalla principal la suelta para ahorrar batería.',
      },
      {
        title: 'Modo ligero y rendimiento',
        content: 'El modo ligero reduce la carga gráfica (sin desenfoques ni animaciones continuas) para que el móvil no se caliente. En Automático se activa solo si el dispositivo va lento de forma sostenida; en Siempre queda fijo hasta que lo cambies, y al salir se restauran los sub-ajustes (partículas, barajado, vibración y reveal) a como los tenías. Está en Ajustes → Sistema → Rendimiento, y se encuentra buscando «ligero».',
      },
      {
        title: 'Accesibilidad y lector de pantalla',
        content: 'Texto grande y contraste reforzado están en Ajustes → Visual → Diseño e interfaz (buscables por «texto grande» o «contraste»); el movimiento reducido, en Ajustes → Sistema. El texto grande también agranda las etiquetas pequeñas, y el contraste reforzado aclara los textos secundarios sin tocar los temas.\n\nCon lector de pantalla (TalkBack) o teclado, la carta de mantener pulsado se alterna: un doble toque (o Enter/Espacio) la muestra y otro la oculta, para poder recorrerla con el lector sin mantener el dedo. Los anuncios automáticos son neutros («Carta revelada») y nunca dicen el rol ni la palabra. Pero recorrer la carta o una decisión con el lector sí la lee en voz alta: usa auriculares u otra salida privada, porque en altavoz la oirá la mesa. Descifrar el resultado en la pantalla de cierre también funciona con doble toque, sin mantener pulsado. Las decisiones de protocolo (Renuncia, Sifón, Prisma), la puerta de paso y las pestañas se recorren con el foco en orden.',
      },
      {
        title: 'Ajustes de Fiesta: intensidad, sin alcohol y altavoz',
        content: 'En Ajustes → Juego → Modo Fiesta (buscable por «fiesta», «alcohol», «intensidad», «retos», «voz» o «altavoz»):\n\n• Intensidad automática o manual: Aperitivo, Hora punta, After hours o Resaca. En automática sube con las rondas Fiesta de la sesión y solo sugiere Resaca de madrugada si la sesión ya va larga; en manual manda vuestra elección sea la hora que sea. La intensidad actual se ve en la pantalla principal.\n• Frecuencia de mensajes periódicos en la pantalla principal: sin, poca, normal o mucha. «Sin» no apaga el brindis de cierre.\n• Sin alcohol: los retos pasan a ser sociales (mímica, confesiones ligeras, duelos y brindis con agua) y los poderes de rol se adaptan.\n• Voz de los mensajes: la app los lee en voz alta solo si además el sonido general está activado.\n• Modo altavoz: mensajes a pantalla grande para leerlos entre todos, solo en la pantalla principal y en resultados, nunca tapando una carta secreta. También podéis ampliar un mensaje concreto con el botón de ampliar.',
      },
      {
        title: 'Instalar y jugar sin conexión',
        content: 'Entrevelo se puede instalar como una app: en Android, desde Ajustes → Sistema → «Instalar Entrevelo» (o el menú del navegador, «Instalar aplicación»); en iPhone/iPad, «Compartir» en Safari y luego «Añadir a pantalla de inicio». Instalada se abre a pantalla completa y, tras la primera carga, funciona sin conexión: categorías, protocolos y progresión van en el dispositivo. Si hay una versión nueva, se aplica sola al volver a la pantalla principal, nunca a mitad de una ronda. Todo se guarda solo en este dispositivo, sin cifrar (la copia para reanudar una ronda a mitad también va en claro en el navegador): jugadores, ajustes, categorías propias e historial no salen de aquí salvo que tú exportes o copies algo (una copia de ajustes, tus categorías propias o el resumen de la noche); la app no envía nada a ningún servidor.',
      },
      {
        title: 'Reloj ambiental',
        content: 'El temporizador de la pantalla de conversación es solo un reloj de ambiente: cuenta el tiempo, se puede pausar y no pone límite ni ordena terminar. La ronda dura lo que la mesa quiera. Con el reloj en marcha la pantalla se mantiene encendida; tras un minuto sin tocar entra el reposo del reloj: se atenúa, se desplaza unos píxeles cada minuto para cuidar la pantalla OLED y el primer toque solo despierta, sin pausar ni salir. A los diez minutos sin tocar deja que la pantalla se apague. Se puede apagar en Ajustes → Sistema y datos → «Reposo del reloj».',
      },
      {
        title: 'Herramienta de depuración',
        content: 'Existe una consola de depuración para desarrollo y diagnóstico del reparto. Es una herramienta técnica, no un modo de juego ni un truco: forzar eventos con ella altera el reparto y puede estropear la ronda.',
      }
    ]
  },

  {
    id: 'estrategias',
    title: 'Estrategias',
    content: 'Consejos de mesa, no reglas. Adaptadlos a vuestro grupo.',
    subsections: [
      {
        title: 'Para civiles',
        content: 'Sé reconocible sin ser obvio: una descripción que solo encaje con la palabra regala la ronda al impostor, y una demasiado vaga te hace sospechoso. Las preguntas cerradas («¿se come?») ayudan a cazar inconsistencias.',
      },
      {
        title: 'Para el impostor',
        content: 'Escucha antes de concretar: el estilo de los demás dice mucho del tema. Copia el registro, no las palabras exactas, y ten una explicación plausible para tu pista si la tienes.',
      },
      {
        title: 'Con protocolos',
        content: 'Oráculo: piensa qué pista quieres que tenga el impostor, no solo cuál suena mejor.\nPrisma: la Sobrecarga ayuda hoy pero informa a los civiles que revelan después; el Eclipse no deja rastro.\nRenuncia: transferir te da información única (sabes que hubo cambio) a cambio de perder el control.\nMagistrado: el alcalde es civil confirmado; los impostores lo saben y tratarán de ganárselo.',
      }
    ]
  },

  {
    id: 'troubleshooting',
    title: 'Solución de problemas',
    content: 'Cosas que parecen fallos y no lo son, y qué revisar si algo va mal.',
    subsections: [
      {
        title: 'No es un fallo',
        content: '• «Siempre me toca a mí»: INFINITUM corrige desequilibrios; no es azar puro, pero tampoco hay garantía.\n• «Activé un protocolo y no apareció»: varios son probabilísticos o necesitan condiciones del reparto (número de impostores, orden de revelado, Pistas activas).\n• «No hay ninguna categoría marcada»: eso significa «Todas (sin filtro)».\n• «El reloj sigue contando»: es ambiental; pausadlo o ignoradlo.\n• «No salió ganador»: la app no lo sabe ni lo registra; lo decide la mesa.\n• Consejo de mesa: como el móvil se pasa en el orden de la lista, algunos protocolos dependen del asiento (el último nunca tiene Prisma, los dos primeros nunca reciben la oferta de Renuncia y el receptor de una transferencia siempre revela después que quien transfiere). Rotad el orden de jugadores entre sesiones para repartir también eso.',
      },
      {
        title: 'Si algo no carga o no guarda',
        content: 'Entrevelo guarda jugadores, ajustes e historial en el almacenamiento local del navegador. Si el progreso no se guarda, revisa que el navegador no esté en modo privado ni bloqueando el almacenamiento del sitio. Tras una actualización, recargar la página suele bastar para ver la versión nueva. Si un aviso dice que no se pudieron cargar tus categorías propias, esa sesión no guardará ajustes ni historial: es a propósito, para no perder las referencias a esas categorías mientras no se pueden leer.',
      }
    ]
  },

  {
    id: 'faq',
    title: 'Preguntas frecuentes',
    content: 'Dudas rápidas sobre el reparto y la mesa.',
    subsections: [
      {
        title: 'Generales',
        content: '¿Mínimo de jugadores? 3, y hasta 20 en un dispositivo.\n¿Hace falta internet para jugar? La app está pensada para funcionar en el dispositivo una vez cargada.\n¿La app sabe quién gana? No: no recoge votos ni resultados.',
      },
      {
        title: 'Sobre los protocolos',
        content: '¿Saben los demás que renuncié? Al rechazar o transferir, quien recibe tu plaza lo sabe por su carta; el resto no. Al transferir, tú además eres testigo del cambio sin saber a quién fue el rol.\n¿El alcalde se esconde? No: se anuncia en público y su voto solo desempata.\n¿La pista del Oráculo se anuncia? No: el Oráculo elige en secreto la pista del impostor.\n¿Prisma deja testigo en Eclipse? No: sin pistas, sin filtración y sin testigo.',
      },
      {
        title: 'Sobre el reparto',
        content: '¿Por qué no me toca nunca? INFINITUM sube tu probabilidad cuanto más tiempo llevas de civil, pero el sorteo manda en cada ronda.\n¿Puedo salir de una ronda sin revelar? Sí, con doble confirmación; no se destapa nada.',
      }
    ]
  },

  {
    id: 'glosario',
    title: 'Glosario',
    content: 'Nombres que aparecen en cartas, ajustes y resúmenes.',
    subsections: [
      {
        title: 'Protocolos',
        content: 'Vocalis: sugerencia de iniciador. Nexus: los impostores se conocen. Renuncia: aceptar, rechazar o transferir el rol. Sifón: dilema entre impostores. Prisma: dilema del impostor solitario. Magistrado: alcalde anunciado con desempate. Pandora: eventos Troll.',
      },
      {
        title: 'Reparto',
        content: 'INFINITUM: motor de equilibrio del reparto. Paranoia: cuánto de predecible se ha vuelto el reparto. Leteo, Espejo y Ciego: rupturas internas de patrón. Explorador: baraja de categorías sin repetición hasta agotar el conjunto.',
      }
    ]
  }
];
