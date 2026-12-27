import type { Illness } from '../core/types';

/** Healthy twins (art/blender/well.py) of the patients whose illness is more than something that can be taken off. The others only lose their `symptom`. */
export type WellLook = 'well_balloon' | 'well_spaghetti' | 'well_rainbow' | 'well_ice' | 'well_robot' | 'well_spots' | 'well_jam';
export const WELL: Partial<Record<Illness, WellLook>> = {
  patient_balloon: 'well_balloon', patient_spaghetti: 'well_spaghetti', patient_rainbow: 'well_rainbow', patient_ice: 'well_ice', patient_robot: 'well_robot', patient_spots: 'well_spots', patient_jam: 'well_jam',
};
/** the twin of a look, if it has one */
export const wellOf = (look: string): WellLook | undefined => (WELL as Record<string, WellLook | undefined>)[look];
