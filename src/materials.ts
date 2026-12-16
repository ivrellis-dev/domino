import * as THREE from 'three';
import type {TileTheme} from './types';

export const DOMINO_W = 0.036;
export const DOMINO_H = 0.072;
export const DOMINO_D = 0.014;

export const TABLE_PLAY_W = 1.52;
export const TABLE_PLAY_D = 0.92;
export const TABLE_RIM_THICK = 0.036;
export const TABLE_SLAB_THICK = 0.04;

const PIP_COLORS = [
  '#2c2c34', // 0
  '#d9383a', // 1 - crimson
  '#2563eb', // 2 - cobalt
  '#15803d', // 3 - emerald
  '#d97706', // 4 - amber
  '#7c3aed', // 5 - violet
  '#0f766e', // 6 - teal
];

const PASTEL_PALETTE = [
  0xfef3c7, // warm cream
  0xfce7f3, // rosewater
  0xdbeafe, // sky mist
  0xd1fae5, // mint glass
  0xede9fe, // lavender
  0xffedd5, // peach
];

const PIP_COORDS: Record<number, Array<[number, number]>> = {
  0: [],
  1: [[0.5, 0.5]],
  2: [
    [0.26, 0.26],
    [0.74, 0.74],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.26, 0.23],
    [0.74, 0.23],
    [0.26, 0.5],
    [0.74, 0.5],
    [0.26, 0.77],
    [0.74, 0.77],
  ],
};

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

export class DominoAssetLibrary {
  private maxAnisotropy = 4;

  // Shared geometries
  readonly dominoBodyGeo: THREE.BufferGeometry;
  readonly dominoFaceGeo: THREE.PlaneGeometry;
  readonly dominoDividerGeo: THREE.BoxGeometry;

  // Shared table & prop materials/textures
  private faceMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private backMatCache = new Map<TileTheme, THREE.MeshStandardMaterial>();
  private bodyMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private texturesToDispose: THREE.Texture[] = [];
  private materialsToDispose: THREE.Material[] = [];
  private geometriesToDispose: THREE.BufferGeometry[] = [];

  readonly brassMat: THREE.MeshStandardMaterial;
  readonly starterBrassMat: THREE.MeshStandardMaterial;
  readonly walnutMat: THREE.MeshStandardMaterial;
  readonly feltMat: THREE.MeshStandardMaterial;
  readonly obstacleStoneMat: THREE.MeshStandardMaterial;

  constructor(renderer?: THREE.WebGLRenderer) {
    if (renderer) {
      this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }

    // 1. Beveled extruded domino body centered exactly at (0,0,0)
    const bevel = 0.0018;
    const innerW = DOMINO_W - bevel * 2;
    const innerH = DOMINO_H - bevel * 2;
    const innerD = DOMINO_D - bevel * 2;
    const shape = createRoundedRectShape(innerW, innerH, 0.0032);
    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: innerD,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 4,
    });
    bodyGeo.center();
    bodyGeo.computeVertexNormals();
    this.dominoBodyGeo = bodyGeo;
    this.geometriesToDispose.push(bodyGeo);

    // 2. Crisp front/back pip plate slightly inset from bevel
    this.dominoFaceGeo = new THREE.PlaneGeometry(DOMINO_W * 0.84, DOMINO_H * 0.88);
    this.geometriesToDispose.push(this.dominoFaceGeo);

    // 3. Center metallic divider pin/bar
    this.dominoDividerGeo = new THREE.BoxGeometry(
      DOMINO_W * 0.78,
      0.0022,
      DOMINO_D + 0.0005,
    );
    this.geometriesToDispose.push(this.dominoDividerGeo);

    // 4. Shared Brass & Starter Materials
    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      metalness: 0.88,
      roughness: 0.22,
    });
    this.starterBrassMat = new THREE.MeshStandardMaterial({
      color: 0xff5a36,
      emissive: 0x451205,
      emissiveIntensity: 0.55,
      metalness: 0.35,
      roughness: 0.28,
    });
    this.materialsToDispose.push(this.brassMat, this.starterBrassMat);

    // 5. Procedural Walnut & Felt Textures
    const walnutTex = this.createWalnutTexture();
    this.walnutMat = new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.42,
      metalness: 0.06,
    });
    const feltTex = this.createFeltTexture();
    this.feltMat = new THREE.MeshStandardMaterial({
      map: feltTex,
      roughness: 0.88,
      metalness: 0.0,
    });
    this.obstacleStoneMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.62,
      metalness: 0.14,
    });
    this.materialsToDispose.push(
      this.walnutMat,
      this.feltMat,
      this.obstacleStoneMat,
    );
  }

  private createWalnutTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.045) * 14 + Math.cos(y * 0.12) * 5;
      const shade = Math.floor(24 + Math.sin(y * 0.08 + wave * 0.1) * 12);
      ctx.fillStyle = `rgb(${54 + shade}, ${32 + Math.floor(shade * 0.6)}, ${18 + Math.floor(shade * 0.35)})`;
      ctx.fillRect(0, y, 512, 2);
    }

    // Subtle longitudinal fibers
    ctx.globalAlpha = 0.09;
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1b0f08' : '#6f482c';
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.fillRect(x, y, 60 + Math.random() * 140, 1.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.texturesToDispose.push(tex);
    return tex;
  }

  private createFeltTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 640;
    const ctx = canvas.getContext('2d')!;

    // Deep slate-emerald baize gradient
    const grad = ctx.createRadialGradient(512, 320, 60, 512, 320, 620);
    grad.addColorStop(0, '#1e463a');
    grad.addColorStop(1, '#122c24');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 640);

    // Fine baize grain
    ctx.globalAlpha = 0.065;
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#000000';
      ctx.fillRect(Math.random() * 1024, Math.random() * 640, 2, 2);
    }

    // Architectural alignment grid & subtle golden border inlay
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#9fe3c8';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = step; x < 1024; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x, 616);
      ctx.stroke();
    }
    for (let y = step; y < 640; y += step) {
      ctx.beginPath();
      ctx.moveTo(24, y);
      ctx.lineTo(1000, y);
      ctx.stroke();
    }

    // Crisp gold inlay border
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#d4a84f';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, 980, 596);
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 30, 964, 580);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.texturesToDispose.push(tex);
    return tex;
  }

  getBodyMaterial(
    theme: TileTheme,
    isStarter: boolean,
    pastelIndex = 0,
  ): THREE.MeshPhysicalMaterial {
    const key = `${theme}:${isStarter ? 's' : 'n'}:${theme === 'pastel' ? pastelIndex % PASTEL_PALETTE.length : 0}`;
    const existing = this.bodyMatCache.get(key);
    if (existing) return existing;

    let color = 0xf7f2e8;
    let roughness = 0.26;
    let metalness = 0.04;
    let clearcoat = 0.65;

    if (theme === 'obsidian') {
      color = 0x1e222b;
      roughness = 0.2;
      metalness = 0.14;
      clearcoat = 0.85;
    } else if (theme === 'pastel') {
      color = PASTEL_PALETTE[pastelIndex % PASTEL_PALETTE.length];
      roughness = 0.3;
      metalness = 0.02;
      clearcoat = 0.55;
    }

    if (isStarter) {
      color = 0xff6b3d;
      roughness = 0.22;
      clearcoat = 0.8;
    }

    const mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      metalness,
      clearcoat,
      clearcoatRoughness: 0.18,
    });
    this.bodyMatCache.set(key, mat);
    this.materialsToDispose.push(mat);
    return mat;
  }

  getFrontFaceMaterial(
    theme: TileTheme,
    topPips: number,
    bottomPips: number,
    isStarter: boolean,
  ): THREE.MeshStandardMaterial {
    const key = `${theme}:${topPips}-${bottomPips}:${isStarter ? 1 : 0}`;
    const cached = this.faceMatCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 384;
    const ctx = canvas.getContext('2d')!;

    // Background fill matching tile body
    const bg = isStarter
      ? '#ff6b3d'
      : theme === 'obsidian'
        ? '#1e222b'
        : '#f7f2e8';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 192, 384);

    // Subtle inner frame
    ctx.strokeStyle =
      theme === 'obsidian'
        ? 'rgba(217, 168, 78, 0.45)'
        : isStarter
          ? 'rgba(255,255,255,0.45)'
          : 'rgba(120, 100, 75, 0.18)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 176, 368);

    // Center divider groove
    ctx.fillStyle =
      theme === 'obsidian' || isStarter ? '#f4c96b' : '#b89248';
    ctx.fillRect(18, 189, 156, 6);

    const drawHalf = (pips: number, offsetY: number) => {
      const coords = PIP_COORDS[pips] ?? [];
      const pipColor = isStarter
        ? '#ffffff'
        : theme === 'obsidian'
          ? '#f6d179'
          : PIP_COLORS[pips] ?? '#2c2c34';
      for (const [nx, ny] of coords) {
        const cx = 20 + nx * 152;
        const cy = offsetY + 14 + ny * 156;
        // Shadow inset rim
        ctx.fillStyle =
          theme === 'obsidian' ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        ctx.arc(cx, cy + 1.5, 13, 0, Math.PI * 2);
        ctx.fill();

        // Colored enamel pip
        ctx.fillStyle = pipColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 12, 0, Math.PI * 2);
        ctx.fill();

        // Specular catchlight dot
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 3.5, cy - 3.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawHalf(topPips, 6);
    drawHalf(bottomPips, 194);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.texturesToDispose.push(tex);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.34,
      metalness: theme === 'obsidian' ? 0.15 : 0.04,
    });
    this.faceMatCache.set(key, mat);
    this.materialsToDispose.push(mat);
    return mat;
  }

  getBackFaceMaterial(theme: TileTheme): THREE.MeshStandardMaterial {
    const cached = this.backMatCache.get(theme);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 384;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = theme === 'obsidian' ? '#1e222b' : '#f7f2e8';
    ctx.fillRect(0, 0, 192, 384);

    const accent = theme === 'obsidian' ? '#d9a84e' : '#b89248';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 164, 356);

    // Subtle geometric crest in the center
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(96, 192, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(96, 192, 8, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.texturesToDispose.push(tex);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.35,
      metalness: 0.05,
    });
    this.backMatCache.set(theme, mat);
    this.materialsToDispose.push(mat);
    return mat;
  }

  createDominoGroup(
    theme: TileTheme,
    topPips: number,
    bottomPips: number,
    isStarter: boolean,
    indexHint: number,
  ): THREE.Group {
    const group = new THREE.Group();

    const body = new THREE.Mesh(
      this.dominoBodyGeo,
      this.getBodyMaterial(theme, isStarter, indexHint),
    );
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const frontFace = new THREE.Mesh(
      this.dominoFaceGeo,
      this.getFrontFaceMaterial(theme, topPips, bottomPips, isStarter),
    );
    frontFace.position.z = DOMINO_D * 0.5 + 0.00025;
    group.add(frontFace);

    const backFace = new THREE.Mesh(
      this.dominoFaceGeo,
      this.getBackFaceMaterial(theme),
    );
    backFace.position.z = -DOMINO_D * 0.5 - 0.00025;
    backFace.rotation.y = Math.PI;
    group.add(backFace);

    const divider = new THREE.Mesh(
      this.dominoDividerGeo,
      isStarter ? this.starterBrassMat : this.brassMat,
    );
    group.add(divider);

    return group;
  }

  /**
   * Builds a grounded multi-part studio domino table whose top surface sits at y = 0
   * in its own local space (so placing tableGroup at y = tableY puts the felt at y = tableY).
   */
  createDominoTable(): {group: THREE.Group; hitSurface: THREE.Mesh} {
    const group = new THREE.Group();
    group.name = 'DominoTable';

    // 1. Baize felt playable surface (top at y = 0)
    const feltGeo = new THREE.BoxGeometry(
      TABLE_PLAY_W,
      TABLE_SLAB_THICK,
      TABLE_PLAY_D,
    );
    this.geometriesToDispose.push(feltGeo);
    const felt = new THREE.Mesh(feltGeo, this.feltMat);
    felt.position.y = -TABLE_SLAB_THICK / 2;
    felt.receiveShadow = true;
    felt.name = 'DominoPlaySurface';
    group.add(felt);

    // 2. Walnut perimeter rails (4 mitered-style beams rising 12mm above felt)
    const railH = TABLE_SLAB_THICK + 0.014;
    const railY = -TABLE_SLAB_THICK / 2 + 0.007;

    const fbGeo = new THREE.BoxGeometry(
      TABLE_PLAY_W + TABLE_RIM_THICK * 2,
      railH,
      TABLE_RIM_THICK,
    );
    const lrGeo = new THREE.BoxGeometry(
      TABLE_RIM_THICK,
      railH,
      TABLE_PLAY_D,
    );
    this.geometriesToDispose.push(fbGeo, lrGeo);

    const northRail = new THREE.Mesh(fbGeo, this.walnutMat);
    northRail.position.set(0, railY, -(TABLE_PLAY_D + TABLE_RIM_THICK) / 2);
    northRail.castShadow = true;
    northRail.receiveShadow = true;

    const southRail = new THREE.Mesh(fbGeo, this.walnutMat);
    southRail.position.set(0, railY, (TABLE_PLAY_D + TABLE_RIM_THICK) / 2);
    southRail.castShadow = true;
    southRail.receiveShadow = true;

    const westRail = new THREE.Mesh(lrGeo, this.walnutMat);
    westRail.position.set(-(TABLE_PLAY_W + TABLE_RIM_THICK) / 2, railY, 0);
    westRail.castShadow = true;
    westRail.receiveShadow = true;

    const eastRail = new THREE.Mesh(lrGeo, this.walnutMat);
    eastRail.position.set((TABLE_PLAY_W + TABLE_RIM_THICK) / 2, railY, 0);
    eastRail.castShadow = true;
    eastRail.receiveShadow = true;

    group.add(northRail, southRail, westRail, eastRail);

    // 3. Brass corner brackets
    const cornerGeo = new THREE.BoxGeometry(0.044, railH + 0.002, 0.044);
    this.geometriesToDispose.push(cornerGeo);
    const cx = TABLE_PLAY_W / 2 + TABLE_RIM_THICK / 2;
    const cz = TABLE_PLAY_D / 2 + TABLE_RIM_THICK / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const bracket = new THREE.Mesh(cornerGeo, this.brassMat);
        bracket.position.set(sx * cx, railY, sz * cz);
        bracket.castShadow = true;
        group.add(bracket);
      }
    }

    // 4. Tapered pedestal legs reaching down toward floor
    const legGeo = new THREE.CylinderGeometry(0.024, 0.016, 0.88, 12);
    this.geometriesToDispose.push(legGeo);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, this.walnutMat);
        leg.position.set(
          sx * (TABLE_PLAY_W / 2 - 0.06),
          -TABLE_SLAB_THICK - 0.44,
          sz * (TABLE_PLAY_D / 2 - 0.06),
        );
        leg.castShadow = true;
        group.add(leg);
      }
    }

    return {group, hitSurface: felt};
  }

  /**
   * Multi-part Goal Bell pedestal sitting flush at local y = 0.
   */
  createGoalBell(): {
    group: THREE.Group;
    bellDome: THREE.Mesh;
    statusRing: THREE.Mesh;
  } {
    const group = new THREE.Group();

    // Base plinth
    const baseGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.016, 24);
    const base = new THREE.Mesh(baseGeo, this.walnutMat);
    base.position.y = 0.008;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    // Post
    const postGeo = new THREE.CylinderGeometry(0.005, 0.006, 0.062, 12);
    const post = new THREE.Mesh(postGeo, this.brassMat);
    post.position.y = 0.039;
    post.castShadow = true;
    group.add(post);

    // Turned bell dome (LatheGeometry)
    const pts = [
      new THREE.Vector2(0.001, 0.034),
      new THREE.Vector2(0.014, 0.032),
      new THREE.Vector2(0.022, 0.02),
      new THREE.Vector2(0.026, 0.006),
      new THREE.Vector2(0.031, 0.0),
    ];
    const bellGeo = new THREE.LatheGeometry(pts, 24);
    const bellDome = new THREE.Mesh(bellGeo, this.brassMat);
    bellDome.position.y = 0.048;
    bellDome.castShadow = true;
    group.add(bellDome);

    // Glowing ring around plinth
    const ringGeo = new THREE.TorusGeometry(0.046, 0.0035, 10, 32);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.3,
    });
    const statusRing = new THREE.Mesh(ringGeo, ringMat);
    statusRing.rotation.x = Math.PI / 2;
    statusRing.position.y = 0.012;
    group.add(statusRing);

    this.geometriesToDispose.push(baseGeo, postGeo, bellGeo, ringGeo);
    this.materialsToDispose.push(ringMat);

    return {group, bellDome, statusRing};
  }

  /**
   * Multi-part obstacle pillar or barrier sitting flush at y = 0.
   */
  createObstacle(
    width: number,
    height: number,
    depth: number,
    kind: 'pillar' | 'barrier',
  ): THREE.Group {
    const group = new THREE.Group();

    if (kind === 'pillar') {
      const radius = Math.min(width, depth) * 0.5;
      const baseGeo = new THREE.CylinderGeometry(
        radius * 1.15,
        radius * 1.25,
        0.014,
        20,
      );
      const shaftGeo = new THREE.CylinderGeometry(
        radius * 0.88,
        radius,
        height - 0.024,
        20,
      );
      const capGeo = new THREE.SphereGeometry(radius * 0.92, 16, 12);
      this.geometriesToDispose.push(baseGeo, shaftGeo, capGeo);

      const base = new THREE.Mesh(baseGeo, this.walnutMat);
      base.position.y = 0.007;
      base.castShadow = true;
      base.receiveShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, this.brassMat);
      shaft.position.y = 0.014 + (height - 0.024) / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, this.walnutMat);
      cap.position.y = height - 0.01;
      cap.castShadow = true;

      group.add(base, shaft, cap);
    } else {
      const mainGeo = new THREE.BoxGeometry(width, height, depth);
      const trimGeo = new THREE.BoxGeometry(
        width + 0.006,
        0.008,
        depth + 0.006,
      );
      this.geometriesToDispose.push(mainGeo, trimGeo);

      const block = new THREE.Mesh(mainGeo, this.obstacleStoneMat);
      block.position.y = height / 2;
      block.castShadow = true;
      block.receiveShadow = true;

      const topTrim = new THREE.Mesh(trimGeo, this.brassMat);
      topTrim.position.y = height - 0.004;
      topTrim.castShadow = true;

      group.add(block, topTrim);
    }

    return group;
  }

  dispose() {
    for (const tex of this.texturesToDispose) tex.dispose();
    for (const mat of this.materialsToDispose) mat.dispose();
    for (const geo of this.geometriesToDispose) geo.dispose();
    this.texturesToDispose = [];
    this.materialsToDispose = [];
    this.geometriesToDispose = [];
    this.faceMatCache.clear();
    this.backMatCache.clear();
    this.bodyMatCache.clear();
  }
}
