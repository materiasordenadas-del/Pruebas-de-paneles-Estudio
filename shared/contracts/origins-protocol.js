/**
 * Orígenes, puertos configurables y validación de URLs de actuaciones compartidos
 * entre Estudio (Next.js/TS), Motor 3D, Taller de animación y Taller facial.
 *
 * Módulo hoja: sin imports externos ni dependencias de DOM/React.
 */

export const DEFAULT_ORIGINS = Object.freeze({
  host: 'http://localhost:3000',
  hostLoopback: 'http://127.0.0.1:3000',
  engine: 'http://127.0.0.1:8877',
  workshop: 'http://127.0.0.1:5189',
  generator: 'http://127.0.0.1:5179',
});

export const ALLOWED_HOST_ORIGINS = Object.freeze([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3100',
  'http://127.0.0.1:3100',
]);

export const ALLOWED_STUDIO_HOST_ORIGINS = Object.freeze([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

/** Verifica que `origin` sea un origen HTTP(S) concreto (nunca '*', 'null' ni ruta). */
export function isConcreteOrigin(origin) {
  if (typeof origin !== 'string' || !origin || origin === '*' || origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === origin;
  } catch {
    return false;
  }
}

function normalizeOrigin(value, fallback) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.origin;
  } catch {
    // Usar fallback si el override no es una URL válida.
  }
  return fallback;
}

function readConfiguredOrigin(key, envVar, override) {
  const globalOverrides = globalThis.__SPANSTORIES_ORIGINS__;
  const fromGlobal = globalOverrides && typeof globalOverrides === 'object' ? globalOverrides[key] : undefined;
  let fromEnv;
  try {
    if (typeof process !== 'undefined' && process.env && envVar) fromEnv = process.env[envVar];
  } catch {
    fromEnv = undefined;
  }
  return normalizeOrigin(override ?? fromGlobal ?? fromEnv, DEFAULT_ORIGINS[key]);
}

export function resolveEngineOrigin(override) {
  return readConfiguredOrigin('engine', 'NEXT_PUBLIC_WORLD_VIEWER_URL', override);
}

export function resolveWorkshopOrigin(override) {
  return readConfiguredOrigin('workshop', 'NEXT_PUBLIC_WORKSHOP_ORIGIN', override);
}

export function resolveGeneratorOrigin(override) {
  return readConfiguredOrigin('generator', 'NEXT_PUBLIC_GENERATOR_ORIGIN', override);
}

export function resolveWorkshopApiBase(locationLike = typeof globalThis !== 'undefined' ? globalThis.location : undefined, override) {
  if (override) return normalizeOrigin(override, resolveWorkshopOrigin());
  const origin = locationLike && typeof locationLike.origin === 'string' ? locationLike.origin : '';
  if (isConcreteOrigin(origin)) {
    const pathname = typeof locationLike?.pathname === 'string' ? locationLike.pathname : '';
    return origin + (pathname.startsWith('/taller/') ? '/taller' : '');
  }
  return resolveWorkshopOrigin();
}

export function isAllowedHostOrigin(origin, extraOrigins = []) {
  if (!isConcreteOrigin(origin)) return false;
  return ALLOWED_HOST_ORIGINS.includes(origin) || extraOrigins.includes(origin);
}

export function isAllowedStudioHostOrigin(origin, extraOrigins = []) {
  if (!isConcreteOrigin(origin)) return false;
  return ALLOWED_STUDIO_HOST_ORIGINS.includes(origin) || extraOrigins.includes(origin);
}

const UUID_RE = '[a-f0-9-]{36}';
const IMPORTED_BEHAVIOR_RE = new RegExp(`^http://(?:localhost|127\\.0\\.0\\.1):3000/api/studio-behaviors\\?id=(${UUID_RE})&sha=[a-f0-9]{64}$`);
const SAME_ORIGIN_WORKSHOP_BEHAVIOR_RE = new RegExp(`^(?:http://(?:localhost|127\\.0\\.0\\.1):3000)?/taller/ecosystem/assets/(${UUID_RE})\\.json$`);

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractWorkshopBehaviorAssetId(url, workshopOrigin = resolveWorkshopOrigin()) {
  if (typeof url !== 'string') return null;
  const origin = normalizeOrigin(workshopOrigin, DEFAULT_ORIGINS.workshop);
  const workshopRe = new RegExp(`^${escapeRegExp(origin)}/ecosystem/assets/(${UUID_RE})\\.json$`);
  const directMatch = workshopRe.exec(url);
  if (directMatch) return directMatch[1];
  const proxyMatch = SAME_ORIGIN_WORKSHOP_BEHAVIOR_RE.exec(url);
  return proxyMatch ? proxyMatch[1] : null;
}

export function isWorkshopBehaviorAssetUrl(url, workshopOrigin = resolveWorkshopOrigin()) {
  return extractWorkshopBehaviorAssetId(url, workshopOrigin) !== null;
}

export function isImportedBehaviorAssetUrl(url, expectedId) {
  if (typeof url !== 'string') return false;
  const match = IMPORTED_BEHAVIOR_RE.exec(url);
  if (!match) return false;
  return expectedId === undefined || match[1] === expectedId;
}

export function isAllowedBehaviorAssetUrl(url, options = {}) {
  const { id, workshopOrigin } = options || {};
  if (typeof url !== 'string') return false;
  const assetId = extractWorkshopBehaviorAssetId(url, workshopOrigin);
  if (assetId !== null) {
    return id === undefined || assetId === id;
  }
  return isImportedBehaviorAssetUrl(url, id);
}

export function buildBehaviorFetchUrl(reference, workshopOrigin = resolveWorkshopOrigin(), options = {}) {
  const url = reference?.url;
  if (typeof url !== 'string') return '';
  const assetId = extractWorkshopBehaviorAssetId(url, workshopOrigin);
  if (assetId !== null) {
    const loc = options?.locationLike !== undefined
      ? options.locationLike
      : (typeof globalThis !== 'undefined' ? globalThis.location : undefined);
    const useSameOriginProxy =
      options?.sameOriginProxy === true ||
      (options?.sameOriginProxy !== false && isAllowedStudioHostOrigin(loc?.origin));
    const baseUrl = useSameOriginProxy ? `/taller/ecosystem/assets/${assetId}.json` : url;
    if (Number.isInteger(reference.revision) && reference.revision >= 0) {
      return `${baseUrl}?revision=${reference.revision}`;
    }
    return baseUrl;
  }
  return url;
}

export function resolveHostApiUrl(
  apiPath,
  locationLike = typeof globalThis !== 'undefined' ? globalThis.location : undefined,
) {
  const origin = locationLike && typeof locationLike.origin === 'string' ? locationLike.origin : '';
  if (isAllowedHostOrigin(origin)) return apiPath;
  return `${DEFAULT_ORIGINS.host}${apiPath}`;
}
