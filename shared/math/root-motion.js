// Desplazamiento de una actuación (root motion) compartido entre Estudio y Motor 3D.
//   · `rootMotion = {unit:'stature', samples:[u, x, z, yaw, …]}` en la referencia de la actuación. u ∈ [0,1] es la
//     fracción del cue; (x, z) es el avance de la cadera sobre el suelo en el ESPACIO DEL ACTOR al empezar el cue
//     (x = derecha, z = delante del modelo), en estaturas del personaje; yaw (rad) es su giro.
//   · El Estudio suma ese avance UNA vez a la posición narrativa del actor (`actor-motion.ts`).
//   · El Motor 3D compensa el contenedor mientras la actuación está activa (`compensatedPlacement`).

export function validRootMotion(rm) {
  if (!rm || typeof rm !== 'object' || rm.unit !== 'stature' || !Array.isArray(rm.samples)) return false;
  const s = rm.samples;
  if (s.length < 8 || s.length % 4 || s.length > 4 * 601 || s.some((n) => !Number.isFinite(n))) return false;
  if (s[0] !== 0 || s[s.length - 4] !== 1) return false;
  for (let i = 4; i < s.length; i += 4) if (!(s[i] > s[i - 4])) return false;
  return s.every((n, i) => i % 4 === 0 || Math.abs(n) <= 1000);
}

/** {x, z, yaw} en u (0–1), interpolado linealmente entre muestras. */
export function sampleRootMotion(rm, u) {
  const s = rm.samples, n = s.length / 4, t = Math.min(1, Math.max(0, u));
  let i = 0;
  while (i < n - 2 && s[(i + 1) * 4] < t) i++;
  const a = i * 4, b = Math.min(n - 1, i + 1) * 4, span = s[b] - s[a], k = span > 0 ? (t - s[a]) / span : 0;
  return { x: s[a + 1] + (s[b + 1] - s[a + 1]) * k, z: s[a + 2] + (s[b + 2] - s[a + 2]) * k, yaw: s[a + 3] + (s[b + 3] - s[a + 3]) * k };
}

/** Local (derecha, delante) → mundo con la convención del motor: rotation = atan2(x, z). */
export function localToWorld(x, z, rotation) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return [x * c + z * s, -x * s + z * c];
}

/**
 * Colocación del contenedor del actor mientras su actuación con desplazamiento está activa: la posición narrativa
 * (que ya incluye el avance hasta u) menos ese avance, para que el clip lo aporte exactamente una vez.
 */
export function compensatedPlacement(position, rotation, height, rm, u) {
  const d = sampleRootMotion(rm, u), start = rotation - d.yaw, [wx, wz] = localToWorld(d.x * height, d.z * height, start);
  return { position: [position[0] - wx, position[1], position[2] - wz], rotation: start };
}

/** Raíz visible del clip tras liberar la montura. Invertir el aterrizaje evita sumarlo otra vez a la narrativa. */
export function releasedPlacement(position, rotation, height, frame) {
  if (frame.poseHeld === false) return { position: [...position], rotation };
  if (frame.releasePose) {
    const pose = frame.releasePose, yaw = rotation - pose.rotation;
    const [dx, dz] = localToWorld(pose.position[0] * height, pose.position[2] * height, yaw);
    return { position: [position[0] - dx, position[1] - pose.position[1] * height, position[2] - dz], rotation: yaw };
  }
  const horse = validRootMotion(frame.rootMotion) ? compensatedPlacement(frame.position, frame.rotation, frame.height, frame.rootMotion, frame.u) : frame;
  const turn = horse.rotation - frame.rotation;
  const [x, z] = localToWorld(position[0] - frame.position[0], position[2] - frame.position[2], turn);
  return { position: [horse.position[0] + x, position[1], horse.position[2] + z], rotation: rotation + turn };
}
