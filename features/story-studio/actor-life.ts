/**
 * Vida en reposo de un personaje de la historia (LifeCharacter del Taller facial).
 * Re-exporta el contrato único compartido en `shared/contracts/actor-life.js`.
 */
export {
  LIFE_MOODS,
  LIFE_GAZE,
  LIFE_PARTS,
  LIFE_MOOD_LABELS,
  LIFE_GAZE_LABELS,
  defaultActorLife,
  actorLifeProblem,
  actorLifeOverrideProblem,
  validateActorLife,
  validateActorLifeOverride,
  mergeActorLife,
  describeActorLife,
  type LifeMood,
  type LifeGaze,
  type LifePart,
  type LifeGazeTarget,
  type ActorLife,
  type ActorLifeOverride,
} from '../../shared/contracts/actor-life.js';
