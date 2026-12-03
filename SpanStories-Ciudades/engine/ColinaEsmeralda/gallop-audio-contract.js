export const GALLOP_MAX_VOLUME = 2;
export const GALLOP_MAX_POINTS = 64;
export const GALLOP_STRIDES_PER_CLIP = 4;
// Contactos del GLB de Rocinante, en orden cronológico. El último delantero
// entra al inicio de la siguiente zancada del clip.
export const ROCINANTE_CONTACTS = [[0.111, 3], [0.653, 1], [0.778, 0], [0.917, 2]];

export function gallopVolumeAt(points, progress, fallback = 1) {
  if (!points?.length) return fallback;
  const index = points.findIndex(point => point.at >= progress);
  if (index < 0) return points[points.length - 1].volume;
  if (index === 0) return points[0].volume;
  const left = points[index - 1], right = points[index];
  const mix = (progress - left.at) / (right.at - left.at);
  return left.volume + (right.volume - left.volume) * mix;
}

export function validGallopEnvelope(points) {
  return Array.isArray(points) && points.length >= 2 && points.length <= GALLOP_MAX_POINTS &&
    points[0]?.at === 0 && points[points.length - 1]?.at === 1 &&
    points.every((point, i) => point && Number.isFinite(point.at) &&
      (!i || point.at > points[i - 1].at) &&
      Number.isFinite(point.volume) && point.volume >= 0 && point.volume <= GALLOP_MAX_VOLUME);
}

// Remapea la envolvente de un tramo sin desplazar sus puntos en la secuencia.
export function sliceGallopEnvelope(points, from, to) {
  return [
    { at: 0, volume: gallopVolumeAt(points, from) },
    ...points.filter(point => point.at > from && point.at < to)
      .map(point => ({ ...point, at: (point.at - from) / (to - from) })),
    { at: 1, volume: gallopVolumeAt(points, to) },
  ];
}
