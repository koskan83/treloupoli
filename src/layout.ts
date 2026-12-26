/**
 * Everything about WHERE things stand. Tune the picture here.
 *
 * Units: 1 grid tile = 2 units. y = 0 is the floor.
 *   room      x -6..6   z -7..3    (back wall z = -7, left wall x = -6)
 *   corridor  x -6..6   z  3..7
 * rot is in DEGREES around Y: 0 faces +Z (towards the corridor), 90 faces +X, -90 faces -X.
 * Wall-mounted props have their origin at the centre of their back face, so they sit
 * at WALL_BACK / WALL_LEFT and `y` is the height of their centre.
 */
export const ROOM = { x0: -6, x1: 6, z0: -7, z1: 3, corridorZ: 7, wallH: 3, lowH: 0.9, thick: 0.3 };
export const DOOR = { x: 3.3, width: 1.8, height: 2.7 };
export const WALL_BACK = ROOM.z0 + ROOM.thick / 2; // inner face of the back wall
export const WALL_LEFT = ROOM.x0 + ROOM.thick / 2; // inner face of the left wall

export interface PropPlace { name: string; pos: [number, number, number]; rot?: number; scale?: number }
export type CharacterName = 'doctor' | 'nurse' | 'patient_balloon' | 'patient_spaghetti' | 'patient_rainbow';
export type ClipName = 'Idle' | 'Walking_A' | 'Sit_Chair_Idle' | 'Interact' | 'Use_Item' | 'Cheer' | 'Hit_A';
export type ThoughtIcon = 'heart' | 'spaghetti' | 'pin' | 'rainbow' | 'pill' | 'star';
export interface CharacterPlace {
  name: CharacterName;
  pos: [number, number, number];
  rot?: number;
  clip: ClipName;
  mood?: 'happy' | 'sad';
  thoughts: ThoughtIcon[];
  /** World points the [left, right] hands should reach for, e.g. a desk top (small IK after the clip). */
  hands?: [[number, number, number], [number, number, number]];
  /** Special behaviour; see characters.ts */
  act?: 'float' | 'walk';
}

export const PROPS: PropPlace[] = [
  // consultation corner
  { name: 'rug_round', pos: [-1.5, 0, 0], scale: 1.75 },
  { name: 'desk', pos: [-1.5, 0, 0], rot: 90 },
  { name: 'chair_doctor', pos: [-2.87, 0, 0], rot: 90 },
  { name: 'chair_patient', pos: [0.2, 0, -1.6], rot: -35 },
  { name: 'trash_bin', pos: [-2.6, 0, -2.2] },
  // left wall
  { name: 'exam_bed', pos: [-4.7, 0, -4.6] },
  { name: 'sink', pos: [-5.36, 0, -1.55], rot: 90 },
  { name: 'wall_clock', pos: [WALL_LEFT, 2.15, -0.05], rot: 90 },
  { name: 'cabinet', pos: [-5.42, 0, 1.7], rot: 90 },
  // back wall
  { name: 'window', pos: [-4.35, 1.98, WALL_BACK] },
  { name: 'screen_fold', pos: [-1.95, 0, -6.2] },
  { name: 'wall_lamp', pos: [-2.2, 2.3, WALL_BACK] },
  { name: 'window', pos: [0.15, 1.98, WALL_BACK] },
  { name: 'wall_poster_a', pos: [2.25, 1.98, WALL_BACK] },
  // treatment corner
  { name: 'deflator', pos: [4.3, 0, -5.4] },
  { name: 'deflator_pad', pos: [0.5, 0, -4.2] },
  { name: 'scale_height', pos: [5.15, 0, 0.8], rot: -10 },
  { name: 'skeleton_model', pos: [4.9, 0, 2.25], rot: 20 },
  { name: 'plant_small', pos: [1.6, 0, 2.35] },
  // corridor
  { name: 'door', pos: [DOOR.x, 0, ROOM.z1] },
  { name: 'plant_big', pos: [-5.0, 0, 3.98], scale: 0.78 },
  { name: 'bench', pos: [-2.0, 0, 3.95] },
  { name: 'water_cooler', pos: [0.75, 0, 3.72] },
  { name: 'wall_poster_b', pos: [WALL_LEFT, 1.95, 5.5], rot: 90 },
];

/**
 * Seated root = chair position + 0.62 along the chair's facing (doctor also +0.24 up).
 * If you move or turn a chair, move its character by the same rule.
 */
export const CHARACTERS: CharacterPlace[] = [
  { name: 'doctor', pos: [-2.25, 0.24, 0], rot: 90, hands: [[-1.92, 1.12, -0.34], [-1.92, 1.12, 0.34]], clip: 'Sit_Chair_Idle', mood: 'happy', thoughts: ['pill', 'heart'] },
  { name: 'patient_spaghetti', pos: [-0.16, 0, -1.09], rot: -35, clip: 'Sit_Chair_Idle', mood: 'sad', thoughts: ['spaghetti'] },
  { name: 'nurse', pos: [2.55, 0, -4.1], rot: 100, clip: 'Interact', mood: 'happy', thoughts: ['heart', 'star'] },
  { name: 'patient_balloon', pos: [0.5, 0.55, -4.2], rot: 35, clip: 'Idle', mood: 'happy', thoughts: ['pin'], act: 'float' },
  { name: 'patient_rainbow', pos: [0, 0, 5.6], clip: 'Walking_A', mood: 'happy', thoughts: ['rainbow'], act: 'walk' },
];

/** patient_rainbow walks a stadium-shaped loop in the corridor. */
export const WALK = { x0: -4.1, x1: 4.3, z: 5.7, radius: 0.5, speed: 1.15 };

/** Hose between the machine and the pad (drawn by the scene, points in world space). null = off. */
export const HOSE: [number, number, number][] | null = null;

export interface Shot { target: [number, number, number]; width: number; height: number; yaw: number; pitch: number }
/** width/height = how much of the world (units) must fit on screen around the target. yaw 45 = front right. */
export const SHOTS: Record<'wide' | 'desk' | 'machine' | 'corridor', Shot> = {
  wide: { target: [0.3, 0, 0.6], width: 22.6, height: 17.2, yaw: 42, pitch: 35 },
  desk: { target: [-1.4, 1.15, 0], width: 8.2, height: 5.0, yaw: 15, pitch: 29 },
  machine: { target: [2.2, 1.4, -4.6], width: 9.5, height: 5.8, yaw: 28, pitch: 33 },
  corridor: { target: [-0.8, 0.9, 4.9], width: 11, height: 6.4, yaw: 28, pitch: 27 },
};
