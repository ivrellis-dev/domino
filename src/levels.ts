import type {DominoPlacement, LevelId, LevelSpec} from './types';

function sampleCurve(
  points: Array<[number, number]>,
  spacing: number,
  options?: {markFirstStarter?: boolean; startIndex?: number},
): DominoPlacement[] {
  if (points.length < 2) return [];

  // Compute cumulative arc length along polyline
  const cumLen: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][1] - points[i - 1][1];
    cumLen.push(cumLen[i - 1] + Math.hypot(dx, dz));
  }
  const totalLen = cumLen[cumLen.length - 1];
  const count = Math.max(2, Math.floor(totalLen / spacing) + 1);
  const out: DominoPlacement[] = [];

  for (let s = 0; s < count; s++) {
    const target = Math.min(totalLen, s * spacing);
    let seg = 0;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) {
      seg++;
    }
    const segLen = Math.max(1e-5, cumLen[seg + 1] - cumLen[seg]);
    const t = (target - cumLen[seg]) / segLen;
    const x = points[seg][0] + (points[seg + 1][0] - points[seg][0]) * t;
    const z = points[seg][1] + (points[seg + 1][1] - points[seg][1]) * t;

    const dx = points[seg + 1][0] - points[seg][0];
    const dz = points[seg + 1][1] - points[seg][1];
    // Domino local +Z faces along the tangent (dx, dz)
    const yaw = Math.atan2(dx, dz);

    const idx = (options?.startIndex ?? 0) + s;
    out.push({
      x,
      z,
      yaw,
      topPips: (idx * 3 + 1) % 7,
      bottomPips: (idx * 5 + 2) % 7,
      isStarter: Boolean(options?.markFirstStarter && s === 0),
    });
  }

  return out;
}

function buildSCurve(): LevelSpec {
  const pts: Array<[number, number]> = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = -0.54 + t * 1.04;
    const z = Math.sin(t * Math.PI * 2) * 0.24;
    pts.push([x, z]);
  }
  return {
    id: 'scurve',
    name: 'S-Curve Run',
    subtitle: 'Classic Warmup',
    hint: 'Press Space or click Topple! — or draw extra branches first.',
    dominoes: sampleCurve(pts, 0.039, {markFirstStarter: true}),
    bells: [{x: 0.56, z: 0.0, label: 'Goal'}],
    obstacles: [],
  };
}

function buildTwinSplit(): LevelSpec {
  const trunk: Array<[number, number]> = [
    [-0.56, 0.0],
    [-0.36, 0.0],
    [-0.16, 0.0],
  ];
  const upperBranch: Array<[number, number]> = [
    [-0.12, -0.02],
    [0.04, -0.13],
    [0.24, -0.22],
    [0.48, -0.24],
  ];
  const lowerBranch: Array<[number, number]> = [
    [-0.12, 0.02],
    [0.04, 0.13],
    [0.24, 0.22],
    [0.48, 0.24],
  ];

  const dominoes = [
    ...sampleCurve(trunk, 0.038, {markFirstStarter: true, startIndex: 0}),
    ...sampleCurve(upperBranch, 0.038, {startIndex: 12}),
    ...sampleCurve(lowerBranch, 0.038, {startIndex: 25}),
  ];

  return {
    id: 'split',
    name: 'Twin Split',
    subtitle: 'Dual-Bell Fork',
    hint: 'One starter triggers both branches simultaneously!',
    dominoes,
    bells: [
      {x: 0.54, z: -0.24, label: 'North Bell'},
      {x: 0.54, z: 0.24, label: 'South Bell'},
    ],
    obstacles: [
      {x: 0.12, z: 0.0, width: 0.055, height: 0.09, depth: 0.055, kind: 'pillar'},
    ],
  };
}

function buildSpiral(): LevelSpec {
  const pts: Array<[number, number]> = [];
  const turns = 2.05;
  const steps = 90;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI * 2 * turns;
    const radius = 0.38 * (1 - t * 0.72);
    pts.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return {
    id: 'spiral',
    name: 'Spiral Vortex',
    subtitle: '40-Tile Cascade',
    hint: 'Watch the chain wind inward to the center brass bell.',
    dominoes: sampleCurve(pts, 0.038, {markFirstStarter: true}),
    bells: [{x: 0.02, z: 0.02, label: 'Center Bell'}],
    obstacles: [],
  };
}

function buildBridgePuzzle(): LevelSpec {
  const leftRun: Array<[number, number]> = [
    [-0.56, 0.06],
    [-0.38, 0.06],
    [-0.2, 0.06],
  ];
  const rightRun: Array<[number, number]> = [
    [0.22, -0.06],
    [0.36, -0.06],
    [0.48, -0.06],
  ];

  const dominoes = [
    ...sampleCurve(leftRun, 0.038, {markFirstStarter: true, startIndex: 0}),
    ...sampleCurve(rightRun, 0.038, {startIndex: 12}),
  ];

  return {
    id: 'bridge',
    name: 'Gap Bridge Puzzle',
    subtitle: 'Draw the Missing Link',
    hint: 'Drag across the center gap in Place mode to connect to the Goal Bell!',
    dominoes,
    bells: [{x: 0.55, z: -0.06, label: 'Goal'}],
    obstacles: [
      {
        x: 0.01,
        z: 0.17,
        width: 0.09,
        height: 0.08,
        depth: 0.06,
        kind: 'barrier',
      },
      {
        x: 0.01,
        z: -0.17,
        width: 0.09,
        height: 0.08,
        depth: 0.06,
        kind: 'barrier',
      },
    ],
  };
}

function buildSlalomPuzzle(): LevelSpec {
  const starterRun: Array<[number, number]> = [
    [-0.58, -0.22],
    [-0.44, -0.22],
    [-0.32, -0.22],
  ];
  return {
    id: 'slalom',
    name: 'Pillar Slalom',
    subtitle: 'Route Around Obstacles',
    hint: 'Draw a winding domino line around the brass pillars to ring the Goal Bell.',
    dominoes: sampleCurve(starterRun, 0.038, {markFirstStarter: true}),
    bells: [{x: 0.54, z: 0.22, label: 'Goal'}],
    obstacles: [
      {x: -0.16, z: -0.16, width: 0.055, height: 0.09, depth: 0.055, kind: 'pillar'},
      {x: 0.06, z: 0.04, width: 0.055, height: 0.09, depth: 0.055, kind: 'pillar'},
      {x: 0.28, z: 0.12, width: 0.055, height: 0.09, depth: 0.055, kind: 'pillar'},
    ],
  };
}

function buildSandbox(): LevelSpec {
  return {
    id: 'sandbox',
    name: 'Blank Tabletop',
    subtitle: 'Freeplay Studio',
    hint: 'Hold & drag across the felt to draw your own custom domino course!',
    dominoes: [],
    bells: [{x: 0.56, z: 0.0, label: 'Goal'}],
    obstacles: [],
  };
}

export const LEVELS: Record<LevelId, LevelSpec> = {
  scurve: buildSCurve(),
  split: buildTwinSplit(),
  spiral: buildSpiral(),
  bridge: buildBridgePuzzle(),
  slalom: buildSlalomPuzzle(),
  sandbox: buildSandbox(),
};

export const LEVEL_ORDER: LevelId[] = [
  'scurve',
  'split',
  'spiral',
  'bridge',
  'slalom',
  'sandbox',
];
