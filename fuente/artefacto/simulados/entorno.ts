/** Estado compartido del artefacto fuera de React: el visor 3D (escena de prueba) y la semilla de la historia. */
import type { Visor3D } from '../visor3d';
export const entorno: { visor: Visor3D | null } = { visor: null };
export const STORE = 'estudio-banco.artefacto.v1';
