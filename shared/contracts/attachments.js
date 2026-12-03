/**
 * Contrato único de objetos vinculados a personajes (`Actor.attachments[]`) compartido entre
 * Estudio (Next/TS), Taller de Animación (Vite/JS), Taller Facial y Motor 3D (`SpanStories-Ciudades`).
 * Sin dependencias de React, DOM ni Three.js (`no-shared-to-app`).
 */

export const BUILTIN_PROP_PREFIX = 'prop:';
export const MAX_ATTACHMENTS_PER_ACTOR = 16;

export const BUILTIN_PROP_CATALOG = Object.freeze([
  Object.freeze({ id: 'espada', name: 'Espada', defaultBone: 'handR', assetUrl: 'prop:espada' }),
  Object.freeze({ id: 'baston', name: 'Bastón mágico', defaultBone: 'handR', assetUrl: 'prop:baston' }),
  Object.freeze({ id: 'antorcha', name: 'Antorcha', defaultBone: 'handR', assetUrl: 'prop:antorcha' }),
  Object.freeze({ id: 'farol', name: 'Farol', defaultBone: 'handR', assetUrl: 'prop:farol' }),
  Object.freeze({ id: 'escudo', name: 'Escudo', defaultBone: 'handL', assetUrl: 'prop:escudo' }),
  Object.freeze({ id: 'pistola', name: 'Pistola (juguete)', defaultBone: 'handR', assetUrl: 'prop:pistola' }),
  Object.freeze({ id: 'telefono', name: 'Teléfono', defaultBone: 'handR', assetUrl: 'prop:telefono' }),
  Object.freeze({ id: 'taza', name: 'Taza', defaultBone: 'handR', assetUrl: 'prop:taza' }),
]);

export const BUILTIN_PROP_IDS = Object.freeze(BUILTIN_PROP_CATALOG.map((item) => item.id));
const BUILTIN_PROP_SET = new Set(BUILTIN_PROP_IDS);

export function propAssetUrl(propId) {
  return BUILTIN_PROP_PREFIX + propId;
}

export function parseBuiltinPropId(assetUrl) {
  if (typeof assetUrl !== 'string' || !assetUrl.startsWith(BUILTIN_PROP_PREFIX)) return null;
  const id = assetUrl.slice(BUILTIN_PROP_PREFIX.length);
  return BUILTIN_PROP_SET.has(id) ? id : null;
}

export function builtinPropMeta(propIdOrUrl) {
  const id = typeof propIdOrUrl === 'string' && propIdOrUrl.startsWith(BUILTIN_PROP_PREFIX)
    ? parseBuiltinPropId(propIdOrUrl)
    : propIdOrUrl;
  return BUILTIN_PROP_CATALOG.find((item) => item.id === id) || null;
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isVec3 = (v, min = -100, max = 100) => Array.isArray(v) && v.length === 3 && v.every((n) => isNum(n, min, max));
const isId = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 180;

export function isValidAttachmentAssetUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 2048) return false;
  if (url.startsWith(BUILTIN_PROP_PREFIX)) return BUILTIN_PROP_SET.has(url.slice(BUILTIN_PROP_PREFIX.length));
  return /^(\/[^/]|\.\/|\.\.\/|https?:\/\/)/.test(url);
}

const ALLOWED_KEYS = new Set([
  'id',
  'assetUrl',
  'bone',
  'offsetPos',
  'offsetRot',
  'scale',
  'name',
  'visibleFrom',
  'visibleUntil',
]);

/** Devuelve un mensaje de error si el objeto vinculado no es válido, o `null` si cumple el contrato. */
export function attachmentProblem(v) {
  if (!isObj(v)) return 'Objeto vinculado inválido.';
  if (Object.keys(v).some((k) => !ALLOWED_KEYS.has(k))) return 'Objeto vinculado con campos desconocidos.';
  if (!isId(v.id)) return 'El objeto vinculado necesita un identificador válido.';
  if (!isValidAttachmentAssetUrl(v.assetUrl)) return 'La ruta o tipo de objeto vinculado no es válida.';
  if (!isId(v.bone)) return 'El objeto vinculado necesita un hueso de anclaje válido.';
  if (!isVec3(v.offsetPos, -20, 20)) return 'El desplazamiento del objeto vinculado es inválido.';
  if (!isVec3(v.offsetRot, -100, 100)) return 'La rotación del objeto vinculado es inválida.';
  const scaleOk = isNum(v.scale, 0.01, 50) || isVec3(v.scale, 0.01, 50);
  if (!scaleOk) return 'La escala del objeto vinculado debe estar entre 0.01 y 50.';
  if (v.name !== undefined && (typeof v.name !== 'string' || v.name.length > 180)) {
    return 'El nombre del objeto vinculado no es válido.';
  }
  if (v.visibleFrom !== undefined && !isNum(v.visibleFrom, 0, 86400)) {
    return 'El instante inicial de visibilidad del objeto vinculado es inválido.';
  }
  if (v.visibleUntil !== undefined && !isNum(v.visibleUntil, 0, 86400)) {
    return 'El instante final de visibilidad del objeto vinculado es inválido.';
  }
  if (v.visibleFrom !== undefined && v.visibleUntil !== undefined && v.visibleUntil < v.visibleFrom) {
    return 'La ventana de visibilidad del objeto vinculado está invertida.';
  }
  return null;
}

/** Valida la lista `Actor.attachments[]`. Devuelve `null` si es válida. */
export function attachmentsProblem(list) {
  if (!Array.isArray(list)) return 'La lista de objetos vinculados debe ser un arreglo.';
  if (list.length > MAX_ATTACHMENTS_PER_ACTOR) {
    return `Un personaje admite como máximo ${MAX_ATTACHMENTS_PER_ACTOR} objetos vinculados.`;
  }
  const seen = new Set();
  for (const item of list) {
    const err = attachmentProblem(item);
    if (err) return err;
    if (seen.has(item.id)) return `Identificador de objeto vinculado duplicado: ${item.id}.`;
    seen.add(item.id);
  }
  return null;
}

export function validateAttachment(v) {
  const err = attachmentProblem(v);
  if (err) throw new Error(err);
  return normalizeAttachment(v);
}

export function validateAttachments(list) {
  const err = attachmentsProblem(list);
  if (err) throw new Error(err);
  return list.map(normalizeAttachment);
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/** Normaliza coordenadas y devuelve una copia limpia compatible con JSON/structuredClone. */
export function normalizeAttachment(raw) {
  const scale = Array.isArray(raw.scale)
    ? [round6(raw.scale[0]), round6(raw.scale[1]), round6(raw.scale[2])]
    : round6(raw.scale);
  return {
    id: raw.id.trim(),
    assetUrl: raw.assetUrl,
    bone: raw.bone.trim(),
    offsetPos: [round6(raw.offsetPos[0]), round6(raw.offsetPos[1]), round6(raw.offsetPos[2])],
    offsetRot: [round6(raw.offsetRot[0]), round6(raw.offsetRot[1]), round6(raw.offsetRot[2])],
    scale,
    ...(typeof raw.name === 'string' && raw.name.trim() ? { name: raw.name.trim() } : {}),
    ...(raw.visibleFrom !== undefined ? { visibleFrom: round6(raw.visibleFrom) } : {}),
    ...(raw.visibleUntil !== undefined ? { visibleUntil: round6(raw.visibleUntil) } : {}),
  };
}

/** Comprueba si el objeto vinculado es visible en el instante `time` (segundos). */
export function isAttachmentVisibleAt(att, time = 0) {
  if (!att) return false;
  const t = Number.isFinite(time) ? time : 0;
  if (att.visibleFrom !== undefined && t < att.visibleFrom) return false;
  if (att.visibleUntil !== undefined && t > att.visibleUntil) return false;
  return true;
}

/** Firma estable para comparar cambios en la lista de objetos vinculados. */
export function attachmentsSignature(list) {
  return JSON.stringify(Array.isArray(list) ? list.map(normalizeAttachment) : []);
}

/** Crea un descriptor listo para usar de un prop integrado en una mano (por defecto agarre estándar). */
export function createBuiltinAttachment(propId, { id = null, bone = null } = {}) {
  const meta = builtinPropMeta(propId);
  if (!meta) throw new Error(`Objeto integrado desconocido: ${propId}`);
  const targetBone = bone || meta.defaultBone || 'handR';
  const hand = targetBone === 'handL' ? 'L' : 'R';
  return {
    id: id || `att_${meta.id}_${hand.toLowerCase()}`,
    assetUrl: meta.assetUrl,
    bone: targetBone,
    name: meta.name,
    offsetPos: [0, 0.085, 0],
    offsetRot: [Math.PI / 2, 0, 0],
    scale: 1,
  };
}
