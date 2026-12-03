/**
 * Desplazamiento de una actuación (root motion) en el dominio del Estudio — plan 22/11/2026, bloque 3.
 * Re-exporta la fuente única compartida en `shared/math/root-motion.js`.
 */
export {
  validRootMotion,
  sampleRootMotion,
  localToWorld,
  compensatedPlacement,
  releasedPlacement,
  type RootMotion,
} from '../../shared/math/root-motion.js';
