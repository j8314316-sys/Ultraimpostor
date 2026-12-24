# Dificultad de la palabra

Ajuste pedido por Jose el 2026-12-19: Fácil / Normal / Difícil /
Automático en Ajustes → Juego. Código en
`utils/lexicon/wordDifficulty.ts`; guardas con cálculo en
`scripts/test-dificultad.mjs` (`npm run test:dificultad`).

## Qué significa cada nivel

Cada palabra está clasificada como fácil, normal o difícil
**dentro de su categoría**. La categoría la elige la mesa y ya marca
el terreno: «difícil» en Objetos Cotidianos (Destornillador) no es
lo mismo que en Filosofía (Utilitarismo), y así toda categoría
tiene los tres niveles y el ajuste nunca se queda sin candidatas.

- **Normal** (defecto de fábrica): el juego de siempre, sin
  ponderar. No cambia el juego de nadie sin pedirlo.
- **Fácil / Difícil**: piden su tercio de la categoría con
  ponderación suave (×6 el nivel pedido, ×1 el intermedio, ×0,15 el
  opuesto): el nivel pedido sale ~84 % de las veces (medido: 84,7 %
  difícil con objetivo Difícil en Objetos, 4.000 selecciones), el
  intermedio ~13 % y el opuesto ~2 %. No es un filtro cerrado a
  propósito: la anti-repetición, la exhaustión y el enfriamiento del
  Arquitecto siguen mandando: el nivel no resucita palabras
  quemadas mientras queden sin usar (al agotarse la categoría el
  ciclo reinicia, como siempre), y si no quedan palabras del
  nivel se degrada solo a lo más parecido disponible, sin bucles.
- **Automático**: sortea el objetivo de cada ronda (su «normal» sí
  es el tercio intermedio) con la rampa de abajo.

La categoría se sigue eligiendo como siempre (selección, favoritas,
rotación, explorador, anti-repetición): la dificultad solo pondera
qué palabra sale dentro de ella. Las dos opciones del Arquitecto
respetan el objetivo con la misma ponderación. Oráculo, Sifón,
Prisma y Vanguardia trabajan sobre la palabra ya elegida, sin
cambios. En Troll la palabra base también respeta el objetivo. Las
palabras de Memoria no se ponderan (son distractores, no la palabra
a adivinar). Fiesta no toca la palabra.

El nivel de la ronda no se anuncia en carta ni en resultados: no
dice nada del reparto, pero anunciarlo convertiría la conversación
en un examen de la clasificación. Se ve en Centinela (ajuste y nivel
de la última ronda descifrada) y queda registrado en el historial
al confirmar, que es lo que alimenta el freno anti-racha.

Categorías propias: se clasifican igual con sus pares y pistas; con
menos de 6 palabras no hay tercio que valga, todo cuenta como
normal y el ajuste no actúa en esa categoría. Sin pistas, la
escasez de pistas suma dificultad.

Los presets de experiencia no gobiernan este ajuste (decisión de
mesa, como el descanso de impostores): aplicar un preset no lo
toca. La copia de configuración sí lo incluye.

## La fórmula

Puntuación determinista 0..1 por palabra, solo con lo que el
catálogo ya tiene:

```
score = 0,35·rareza de pistas + 0,20·ambigüedad + 0,20·rareza de
        la palabra + 0,10·longitud + 0,05·confundibilidad con su
        par + 0,10·escasez de pistas
```

- **Rareza de pistas**: pistas poco frecuentes en todo el catálogo
  («Resonancia», «Palés») acompañan a palabras periféricas, difíciles
  de disimular; pistas comunes («Agua», «Casa») a palabras centrales
  que se disimulan con generalidades.
- **Ambigüedad**: pistas compartidas con muchas palabras de la
  categoría dejan muchos candidatos vivos; cuesta fijar la palabra
  exacta aunque se disimule bien.
- **Rareza de la palabra**: si el propio catálogo usa la palabra
  como pista de otras, es vocabulario común de la mesa; si nunca
  aparece como pista, es un sustantivo específico.
- **Longitud**: señal débil y capada de especificidad.
- **Confundibilidad**: cercanía ortográfica con el par `imp` del
  catálogo, el señuelo que el autor consideró más parecido.
- **Escasez de pistas**: menos de 3 pistas deja al impostor con
  menos ayuda (categorías propias).

Nivel = tercio de la puntuación dentro de la categoría (empates por
orden alfabético). Medido sobre el catálogo canónico: 3.031 pares,
53 categorías, **1.010 fáciles / 1.011 normales / 1.010 difíciles**, toda
categoría con los tres niveles y desviación máxima de 2,7 puntos
por redondeo en la categoría más pequeña (Zodiaco, 25 palabras:
8/9/8).

Una primera fórmula basada en longitud y genericidad se descartó
midiendo el catálogo entero: ponía «Britney Spears» y «Doctor
Strange» entre las más difíciles y «Sitar», «Uréter» y «Boro» entre
las más fáciles. La actual se revisó a ojo categoría a categoría
(tabla siguiente): los extremos tienen sentido en mesa, con el
ruido esperable de un algoritmo sin corpus de frecuencia (p. ej.
«Beatles» cae en el tercio difícil de Música y «Escila» en el fácil
de Mitología; si Jose quiere, un subconjunto así se puede corregir
con una lista de excepciones, pero de momento no hay etiquetado a
mano).

| Categoría | Palabras | F/N/D | Más fáciles | Más difíciles |
|---|---:|---|---|---|
| Objetos Cotidianos | 92 | 31/30/31 | Mando, Mapa, Martillo | Pendiente, Cenicero, Destornillador |
| Personas Famosas | 33 | 11/11/11 | Alaska, Dalí, Felipe VI | Belén Esteban, Antonio Banderas, Amancio Ortega |
| Comidas y Bebidas | 105 | 35/35/35 | Comida, Agua, Helado | Descafeinado, Torrijas, Macarrones |
| Animales | 102 | 34/34/34 | Estrella, Araña, Sirena | Unicornio, Bulldog, Pastor Alemán |
| Marcas y Logotipos | 88 | 29/30/29 | Uno, Dia, Zara | Telepizza, Levi's, Carrefour |
| Colores y Formas | 99 | 33/33/33 | Azul, Bajo, Punto | Espiral, Lunares, Hexágono |
| Países y Ciudades | 106 | 35/36/35 | Caribe, EEUU, Galicia | Salamanca, Turquía, Corea Norte |
| Emociones y Sentimientos | 109 | 36/37/36 | Sed, Calor, Grito | Rebeldía, Generosidad, Sacrificio |
| Aficiones y Actividades | 99 | 33/33/33 | Nadar, Volar, Sol | Coleccionar, Besar, Discutir |
| Cultura de Internet | 102 | 34/34/34 | App, Hilo, Dark | Follower, Clickbait, PowerPoint |
| Cocina y Gastronomía | 111 | 37/37/37 | Caja, Tapa, Gas | Guarnición, Frutería, Sin Gluten |
| Películas y Series | 114 | 38/38/38 | Guion, Cámara, Actor | El Juego del Calamar, Alfombra Roja, Cadena Perpetua |
| Música y Bandas | 99 | 33/33/33 | Metal, Micro, Ritmo | Bad Bunny, Nirvana, Beatles |
| Profesiones | 113 | 38/37/38 | Pan, Moda, Piloto | Repartidor, Arquitecto, Recepcionista |
| Escuela y Educación | 114 | 38/38/38 | Pincel, Guerra, Tecnología | Sobresaliente, Suficiente, Bachillerato |
| Ciencia y Tecnología | 99 | 33/33/33 | Móvil, Gafas, Sangre | Virus, Telescopio, Protón |
| Deportes | 109 | 36/37/36 | Mesa, Malla, Tabla | Penalti, Dopaje, Tiro con Arco |
| Superhéroes | 121 | 40/41/40 | Mundo, Hierro, Cómic | Multiverso, Invisibilidad, Doctor Strange |
| Transporte | 104 | 35/34/35 | Luz, Barco, Motor | Gasolina, Matrícula, Paso Cebra |
| Videojuegos | 102 | 34/34/34 | Micro, Botón, PC | Craftear, Metal Gear, Teabag |
| Clima y Naturaleza | 105 | 35/35/35 | Playa, Piedra, Mar | Telaraña, Terremoto, Margarita |
| Series de Éxito | 27 | 9/9/9 | The Bear, Vikingos, Dexter | Anatomía de Grey, La casa del dragón, Expediente X |
| Dibujos Animados Retro | 27 | 9/9/9 | Pokémon, Willy Fog, Comando G | Bugs Bunny, Scooby-Doo, Chicho Terremoto |
| Iconos del Pop | 27 | 9/9/9 | Rosalía, Dua Lipa, BTS | Ariana Grande, Mónica Naranjo, Alejandro Sanz |
| Cine de Terror | 27 | 9/9/9 | Alien, [REC], It | La matanza de Texas, Destino final, La semilla del diablo |
| Mundo Gamer | 27 | 9/9/9 | Horizon, EA FC, Zelda | Need for Speed, Counter-Strike, Hollow Knight |
| Universo Marvel/DC | 27 | 9/9/9 | Thor, Spider-Man, Visión | Rorschach, Brainiac, Hiedra Venenosa |
| Gastronomía Regional | 27 | 9/9/9 | Pintxo, Ensaimada, Salmorejo | Morcilla de Burgos, Menestra Riojana, Pescaíto Frito |
| Monumentos Nacionales | 27 | 9/9/9 | Guggenheim, La Alhambra, Acueducto de Segovia | Monasterio de Poblet, Castillo de Coca, Puerta de Alcalá |
| Fiestas Populares | 27 | 9/9/9 | Carnaval, Semana Santa, Aste Nagusia | Tamborada de Hellín, Carnaval de Cádiz, Entroido de Xinzo |
| Islas del Archipiélago | 27 | 9/9/9 | Ibiza, La Gomera, Lanzarote | Isla de Tabarca, Isla de las Palomas, Islas Columbretes |
| Supermercados Locales | 27 | 9/9/9 | Dia, Suma, Bershka | Sánchez Romero, Mercado Municipal, BM Supermercados |
| Cuerpo Humano (Órganos) | 27 | 9/9/9 | Piel, Cerebro, Riñones | Diafragma, Ovarios, Intestino Delgado |
| Astronomía | 27 | 9/9/9 | Cometa, Gravedad, Titán | Agujero Negro, Estación Espacial, Eclipse Solar |
| Elementos Químicos | 27 | 9/9/9 | Hierro, Carbono, Cloro | Platino, Fósforo, Nitrógeno |
| Clima Extremo | 27 | 9/9/9 | Inundación, Borrasca, Calima | Temporal Marítimo, Vórtice Polar, Tormenta de Arena |
| Tecnología del Mañana | 27 | 9/9/9 | Criogenia, IA Sentiente, Red 6G | Coche Autónomo, Ordenador Cuántico, Casa Inteligente |
| Herramientas de Bricolaje | 27 | 9/9/9 | Martillo, Sierra, Azada | Nivel de Burbuja, Pistola de Silicona, Sierra de Calar |
| Oficios en Extinción | 27 | 9/9/9 | Sereno, Molinero, Carbonero | Alpargatero, Bordadora, Marroquinero |
| Instrumentos de Cuerda | 27 | 9/9/9 | Bajo, Mástil, Traste | Arco de Violín, Bajo eléctrico, Guitarra española |
| Deportes de Raqueta | 27 | 9/9/9 | Ventaja, Squash, Pickleball | Volante de plumas, Salida de pared, Efecto liftado |
| Moda (Inditex) | 27 | 9/9/9 | Pijama, Zara, Encaje | Stradivarius, Primavera-verano, Recogida en tienda |
| Zodiaco | 25 | 8/9/8 | Leo, Horóscopo, Virgo | Signo solar, Signo de fuego, Signo de tierra |
| Mitología Griega | 27 | 9/9/9 | Zeus, Escila, Hércules | Tártaro, Hera, Perséfone |
| Emociones Complejas | 26 | 9/8/9 | Morriña, Alivio, Júbilo | Inseguridad, Hostilidad, Arrogancia |
| Filosofía | 27 | 9/9/9 | Razón, Hegel, Locke | Determinismo, Metafísica, Utilitarismo |
| Electrodomésticos Pequeños | 27 | 9/9/9 | Freidora, Raclette, Irrigador | Calientabiberones, Envasadora, Robot de cocina |
| Papelería y Oficina | 27 | 9/9/9 | Marcador, Rotulador, Folio | Organizador, Taladradora, Carpeta de anillas |
| Transporte de Lujo | 27 | 9/9/9 | Yate, Deportivo, Berlina | Catamarán, Helipuerto, Orient Express |
| Juegos de Mesa Clásicos | 27 | 9/9/9 | Dominó, Tabú, Twister | Carcassonne, Hundir la flota, Serpientes y escaleras |
| Vida Nocturna | 26 | 9/8/9 | Madrugada, Verbena, After | Nochevieja, Guardarropa, Improvisación |
| Personas famosas y marcas | 59 | 20/19/20 | Zara, Elvis, Diana | Velázquez, Banderas, Zuckerberg |
| Navidad en la mesa | 40 | 13/14/13 | Nieve, Marisco, Décimo | Muñeco de nieve, Calendario de adviento, Calcetín de Navidad |

## Automático

Solo usa señales que la app observa sin saber quién ganó: rondas
confirmadas de la sesión (marcas de tiempo del historial), tamaño
de mesa y de reparto, protocolos de información activos y niveles
de las últimas rondas. Nunca resultados.

- **Rampa suave**: la primera ronda de la noche tiende a fácil
  (55/35/10) y hacia la ronda 12 se estabiliza en 15/40/45, sin
  clavarse en difícil.
- **Ajustes pequeños** (±5-10 puntos): sin Pistas el impostor ya va
  a ciegas y la palabra afloja; con dos o más protocolos que le dan
  información (Oráculo, Vanguardia, Sifón, Prisma) puede apretar;
  mesas de 9+ y repartos con un tercio o más de impostores aflojan
  un poco.
- **Freno anti-racha**: tras dos rondas difíciles seguidas la
  siguiente no puede ser difícil; tras dos fáciles, la fácil casi
  desaparece.
- **Tope de predictibilidad**: ningún nivel supera el 60 % en
  ninguna ronda.
- **Pausa larga** (>4 h sin rondas): la rampa vuelve a calentar.
  **Cambio de mesa grande** (entran o salen 3+): recalentamiento
  parcial, la mesa nueva no hereda la rampa entera.

Simulación sembrada (20 rondas, mesa de 6 con 1 impostor, Pistas y
un protocolo de información, 5.000 noches): ronda 1 F55/N35/D10,
ronda 10 F26/N41/D34, ronda 20 F17/N43/D40; total de la noche
F27,8/N41,3/D31,0; nunca tres difíciles seguidas (racha máxima 2,
por el freno) y el 100 % de las noches llega a difícil alguna vez.
Son objetivos sorteados; la palabra jugada sigue la ponderación
suave (~84 % el objetivo).

## Decisiones de equilibrio para Jose

- Normal = comportamiento actual (sin filtro), no el tercio
  intermedio. Si prefieres que Normal pida el tercio intermedio, es
  cambiar una línea en `resolveDifficultyTarget`, pero entonces el
  defecto de fábrica cambiaría el juego de todo el mundo.
- La ponderación ×6/×1/×0,15 (~84 % el nivel pedido) frente a un
  filtro duro (100 %): el filtro forzaría repeticiones al agotarse
  el tercio y rompería la exhaustión.
- Los pesos de la fórmula y la rampa del Automático son valores de
  partida medidos, no verdades: se ajustan tras probarlos en mesa.
