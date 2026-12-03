/**
 * Decodificación y caché ligera de formas de onda de audio para Secuencia Pro.
 * - Decodifica cada URL una única vez con Web Audio `decodeAudioData` y guarda solo `bins` picos normalizados (0–1).
 * - Mientras decodifica, o si la URL no existe o bloquea CORS, genera una envolvente visual determinista de respaldo
 *   para que ningún clip de sonido se vea como una caja vacía.
 * - Incluye constructor de ruta SVG puro y testeable modulado por volumen base + envolvente multipunto.
 */

export type SoundEnvelopePoint = { at: number; volume: number };

const DEFAULT_BINS = 192;
const peakCache = new Map<string, Float32Array>();
const pendingCache = new Map<string, Promise<Float32Array>>();
let sharedDecodeCtx: AudioContext | null = null;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function getDecodeContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedDecodeCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      sharedDecodeCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedDecodeCtx;
}

/** Genera una forma de onda determinista y orgánica de respaldo basada en la URL del sonido. */
export function fallbackWaveformPeaks(seedKey: string, bins = DEFAULT_BINS): Float32Array {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const nextRand = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967295;
  };
  const out = new Float32Array(bins);
  const f1 = 2 + (nextRand() * 4);
  const f2 = 7 + (nextRand() * 9);
  const ph1 = nextRand() * Math.PI * 2;
  const ph2 = nextRand() * Math.PI * 2;
  for (let i = 0; i < bins; i++) {
    const u = i / Math.max(1, bins - 1);
    const swell = 0.48 + 0.24 * Math.sin(u * Math.PI * f1 + ph1) + 0.14 * Math.cos(u * Math.PI * f2 + ph2);
    const grain = 0.72 + nextRand() * 0.48;
    const edge = Math.sin(Math.min(1, u * 18) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - u) * 18) * Math.PI * 0.5);
    out[i] = clamp(swell * grain * (0.4 + 0.6 * edge), 0.08, 0.96);
  }
  return out;
}

/** Extrae `bins` picos normalizados de un AudioBuffer ya decodificado. */
export function extractAudioBufferPeaks(buffer: AudioBuffer, bins = DEFAULT_BINS): Float32Array {
  const out = new Float32Array(bins);
  const channels = buffer.numberOfChannels;
  if (!channels || !buffer.length) return out;
  const step = Math.max(1, Math.floor(buffer.length / bins));
  let maxPeak = 0.001;
  for (let i = 0; i < bins; i++) {
    const start = Math.floor((i / bins) * buffer.length);
    const end = Math.min(buffer.length, start + step);
    let peak = 0;
    for (let ch = 0; ch < channels; ch++) {
      const data = buffer.getChannelData(ch);
      const stride = Math.max(1, Math.floor((end - start) / 64));
      for (let s = start; s < end; s += stride) {
        const a = Math.abs(data[s]);
        if (a > peak) peak = a;
      }
    }
    out[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  // Normalización suave para que pistas silenciosas sigan mostrando textura legible.
  const norm = maxPeak < 0.05 ? 1 / 0.05 : 1 / maxPeak;
  for (let i = 0; i < bins; i++) {
    out[i] = clamp(Math.pow(out[i] * norm, 0.78), 0.05, 1);
  }
  return out;
}

/** Devuelve los picos en caché si ya están decodificados, o null si aún no se han cargado. */
export function getCachedWaveformPeaks(url: string): Float32Array | null {
  return peakCache.get(url) ?? null;
}

/** Decodifica y cachea la forma de onda real de una URL de audio (con respaldo limpio si falla). */
export function loadWaveformPeaks(url: string, bins = DEFAULT_BINS): Promise<Float32Array> {
  const existing = peakCache.get(url);
  if (existing) return Promise.resolve(existing);
  const pending = pendingCache.get(url);
  if (pending) return pending;

  const task = (async () => {
    try {
      if (!url || url.startsWith('studio-audio:')) {
        const fb = fallbackWaveformPeaks(url || 'sound', bins);
        peakCache.set(url, fb);
        return fb;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arrayBuffer = await res.arrayBuffer();
      const ctx = getDecodeContext();
      if (!ctx) throw new Error('AudioContext no disponible');
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const peaks = extractAudioBufferPeaks(audioBuffer, bins);
      peakCache.set(url, peaks);
      return peaks;
    } catch {
      const fb = fallbackWaveformPeaks(url || 'sound', bins);
      peakCache.set(url, fb);
      return fb;
    } finally {
      pendingCache.delete(url);
    }
  })();

  pendingCache.set(url, task);
  return task;
}

/** Evalúa una envolvente lineal por tramos en u ∈ [0, 1]. */
export function sampleEnvelopeAt(points: readonly SoundEnvelopePoint[] | undefined, u: number, fallback = 1): number {
  if (!points?.length) return fallback;
  const x = clamp(u, 0, 1);
  const idx = points.findIndex(p => p.at >= x);
  if (idx < 0) return points[points.length - 1].volume;
  if (idx === 0) return points[0].volume;
  const left = points[idx - 1];
  const right = points[idx];
  const span = Math.max(1e-6, right.at - left.at);
  const k = (x - left.at) / span;
  return left.volume + (right.volume - left.volume) * k;
}

/**
 * Genera el `d` SVG simétrico de la forma de onda modulada en altura por el volumen base y la envolvente multipunto.
 */
export function buildSoundWaveformPath(
  peaks: ArrayLike<number>,
  envelope: readonly SoundEnvelopePoint[] | undefined,
  baseVolume: number,
  width = 1000,
  height = 52,
  pad = 5,
): string {
  const n = peaks.length;
  if (!n) return '';
  const mid = height / 2;
  const maxHalf = Math.max(2, (height - pad * 2) / 2);
  const top: string[] = new Array(n);
  const bottom: string[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0;
    const x = (u * width).toFixed(1);
    const gain = clamp(baseVolume * sampleEnvelopeAt(envelope, u, 1), 0, 1.5);
    const amp = Math.min(maxHalf, peaks[i] * gain * maxHalf);
    top[i] = `${x} ${(mid - amp).toFixed(1)}`;
    bottom[n - 1 - i] = `${x} ${(mid + amp).toFixed(1)}`;
  }
  return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
}
