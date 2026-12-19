/**
 * Carga diferida de las ilustraciones del manual.
 *
 * Cada escena vive en su propio módulo de texto (WebP en base64, ver
 * ./art/) y solo se importa cuando su sección o subsección se abre:
 * abrir el manual no descarga las 16, solo la que se está mirando.
 * Los chunks resultantes entran en el precache de la PWA, así que el
 * manual ilustrado sigue completo sin conexión. La CSP ya permite
 * img-src data:.
 */
export type ManualArtName =
  | 'introduccion' | 'reglas' | 'civil' | 'impostor' | 'arquitecto'
  | 'oraculo' | 'magistrado' | 'nexus' | 'renuncia' | 'sifon'
  | 'prisma' | 'memoria' | 'pandora' | 'infinitum' | 'progresion'
  | 'estrategias';

const loaders: Record<ManualArtName, () => Promise<{ default: string }>> = {
  introduccion: () => import('./art/introduccion'),
  reglas: () => import('./art/reglas'),
  civil: () => import('./art/civil'),
  impostor: () => import('./art/impostor'),
  arquitecto: () => import('./art/arquitecto'),
  oraculo: () => import('./art/oraculo'),
  magistrado: () => import('./art/magistrado'),
  nexus: () => import('./art/nexus'),
  renuncia: () => import('./art/renuncia'),
  sifon: () => import('./art/sifon'),
  prisma: () => import('./art/prisma'),
  memoria: () => import('./art/memoria'),
  pandora: () => import('./art/pandora'),
  infinitum: () => import('./art/infinitum'),
  progresion: () => import('./art/progresion'),
  estrategias: () => import('./art/estrategias'),
};

const cache = new Map<ManualArtName, string>();

export const loadManualArt = async (name: ManualArtName): Promise<string> => {
  const cached = cache.get(name);
  if (cached) return cached;
  const mod = await loaders[name]();
  cache.set(name, mod.default);
  return mod.default;
};
