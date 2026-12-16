import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-simd-compat';

export type GameMode = 'place' | 'push' | 'erase';

export type TileTheme = 'ivory' | 'obsidian' | 'pastel';

export type LevelId =
  | 'scurve'
  | 'split'
  | 'spiral'
  | 'bridge'
  | 'slalom'
  | 'sandbox';

export interface DominoPlacement {
  x: number; // Relative to table center X
  z: number; // Relative to table center Z
  yaw: number; // Rotation around Y in radians (domino faces +Z when yaw = 0)
  topPips?: number;
  bottomPips?: number;
  isStarter?: boolean;
  locked?: boolean;
}

export interface GoalBellSpec {
  x: number;
  z: number;
  label?: string;
}

export interface ObstacleSpec {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  yaw?: number;
  kind: 'pillar' | 'barrier';
}

export interface LevelSpec {
  id: LevelId;
  name: string;
  subtitle: string;
  hint: string;
  dominoes: DominoPlacement[];
  bells: GoalBellSpec[];
  obstacles: ObstacleSpec[];
  allowStarterPushOnly?: boolean;
}

export interface DominoEntity {
  id: number;
  group: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  initialPos: THREE.Vector3;
  initialYaw: number;
  topPips: number;
  bottomPips: number;
  isStarter: boolean;
  locked: boolean;
  fallen: boolean;
  lastClackTime: number;
  tintColor?: number;
}

export interface GoalBellEntity {
  id: number;
  group: THREE.Group;
  bellDome: THREE.Mesh;
  statusRing: THREE.Mesh;
  body: RAPIER.RigidBody;
  localX: number;
  localZ: number;
  rung: boolean;
  ringAnim: number;
}

export interface ObstacleEntity {
  group: THREE.Group;
  body: RAPIER.RigidBody;
}

export interface GameHudState {
  levelId: LevelId;
  levelName: string;
  levelHint: string;
  mode: GameMode;
  theme: TileTheme;
  fallenCount: number;
  totalCount: number;
  bellsRung: number;
  bellsTotal: number;
  statusText: string;
  autoDraw: boolean;
  soundEnabled: boolean;
  completed: boolean;
}
