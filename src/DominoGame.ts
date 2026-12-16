import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';

import {DominoAudio} from './audio';
import {DesktopHud} from './hud';
import {LEVELS} from './levels';
import {
  DOMINO_D,
  DOMINO_H,
  DOMINO_W,
  DominoAssetLibrary,
  TABLE_PLAY_D,
  TABLE_PLAY_W,
  TABLE_RIM_THICK,
  TABLE_SLAB_THICK,
} from './materials';
import {createDominoControlCard, type SpatialControlPanel} from './spatialUi';
import type {
  DominoEntity,
  DominoPlacement,
  GameHudState,
  GameMode,
  GoalBellEntity,
  LevelId,
  ObstacleEntity,
  TileTheme,
} from './types';

const DOMINO_SPACING = 0.039;
const TABLE_HALF_X = TABLE_PLAY_W * 0.5 - 0.045;
const TABLE_HALF_Z = TABLE_PLAY_D * 0.5 - 0.045;

// Pre-allocated scratch math objects (zero GC in render/physics loops)
const _upVec = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _localPos = new THREE.Vector3();
const _impulse = new THREE.Vector3();
const _impulsePoint = new THREE.Vector3();
const _tipPos = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();

export class DominoGame extends xb.Script {
  private physics?: xb.Physics;
  private assets!: DominoAssetLibrary;
  private audio = new DominoAudio();
  private envMap?: THREE.Texture;

  private tableGroup!: THREE.Group;
  private tableHitSurface!: THREE.Mesh;
  private tableY = 0.92;
  private tableZ = -1.02;

  private ghostGroup!: THREE.Group;
  private ghostMat!: THREE.MeshStandardMaterial;

  private spatialPanel?: SpatialControlPanel;
  private desktopHud?: DesktopHud;

  private dominoes: DominoEntity[] = [];
  private bells: GoalBellEntity[] = [];
  private obstacles: ObstacleEntity[] = [];
  private staticTableBodies: RAPIER.RigidBody[] = [];
  private nextDominoId = 1;
  private nextBellId = 1;

  private get world(): RAPIER.World | undefined {
    return this.physics?.blendedWorld as unknown as RAPIER.World | undefined;
  }

  // Game state
  private levelId: LevelId = 'scurve';
  private mode: GameMode = 'place';
  private theme: TileTheme = 'ivory';
  private autoDraw = true;
  private manualYaw = Math.PI * 0.5; // Default facing +X along table
  private cascadeActive = false;
  private completed = false;
  private statusText = 'Ready — drag on felt or press Topple!';

  // Drag-draw stroke tracking
  private drawControllerIdx = -1;
  private strokeAnchorX = 0;
  private strokeAnchorZ = 0;
  private strokeHasDragged = false;
  private lastHandNudgeMs = 0;

  private keyHandler = (e: KeyboardEvent) => this.handleKeyDown(e);

  init() {
    // 1. Studio lighting & procedural RoomEnvironment reflections (preserving AR passthrough)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f2e21, 1.35);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3e0, 2.2);
    keyLight.position.set(1.4, 2.8, 1.1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 6.0;
    keyLight.shadow.camera.left = -1.25;
    keyLight.shadow.camera.right = 1.25;
    keyLight.shadow.camera.top = 1.25;
    keyLight.shadow.camera.bottom = -1.25;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.015;
    this.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    rimLight.position.set(-1.6, 1.9, -2.0);
    this.add(rimLight);

    const renderer = xb.core.renderer;
    if (renderer instanceof THREE.WebGLRenderer) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      xb.core.scene.environment = this.envMap;
      pmrem.dispose();
    }

    // 2. Asset library & tabletop
    this.assets = new DominoAssetLibrary(
      renderer instanceof THREE.WebGLRenderer ? renderer : undefined,
    );

    this.tableY = Math.max(0.76, xb.user.height - 0.62);
    this.tableZ = -1.02;

    const {group, hitSurface} = this.assets.createDominoTable();
    this.tableGroup = group;
    this.tableHitSurface = hitSurface;
    this.tableGroup.position.set(0, this.tableY, this.tableZ);
    this.add(this.tableGroup);

    // 3. Ghost placement preview (non-interactive)
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      roughness: 0.3,
      depthWrite: false,
    });
    const ghostMesh = new THREE.Mesh(this.assets.dominoBodyGeo, this.ghostMat);
    this.ghostGroup = new THREE.Group();
    this.ghostGroup.add(ghostMesh);
    this.ghostGroup.visible = false;
    this.ghostGroup.xb = {pointerEvents: 'none'};
    this.tableGroup.add(this.ghostGroup);

    // 4. Spatial UI Card positioned comfortably to the left of the tabletop
    this.spatialPanel = createDominoControlCard({
      onSelectLevel: (id) => this.loadLevel(id),
      onSetMode: (mode) => this.setMode(mode),
      onSetTheme: (theme) => this.setTheme(theme),
      onTopple: () => this.toppleFirst(),
      onReset: () => this.resetLayout(),
      onUndo: () => this.undoLast(),
      onClear: () => this.clearDominoes(),
      onToggleSound: (enabled) => {
        this.audio.setEnabled(enabled);
        this.syncUi();
      },
      onToggleAutoDraw: (enabled) => {
        this.autoDraw = enabled;
        this.syncUi();
      },
    });
    this.spatialPanel.card.position.set(-0.98, this.tableY + 0.32, this.tableZ + 0.14);
    this.spatialPanel.card.rotation.set(0, 0.48, 0);
    this.add(this.spatialPanel.card);

    // 5. Collapsible bottom-center desktop HUD
    this.desktopHud = new DesktopHud({
      onTopple: () => this.toppleFirst(),
      onReset: () => this.resetLayout(),
      onUndo: () => this.undoLast(),
      onSetMode: (mode) => this.setMode(mode),
    });

    window.addEventListener('keydown', this.keyHandler);
    this.syncUi();
  }

  initPhysics(physics: xb.Physics) {
    this.physics = physics;
    this.createTableColliders();
    this.loadLevel(this.levelId);
  }

  private createTableColliders() {
    const blendedWorld = this.world;
    if (!blendedWorld) return;

    for (const body of this.staticTableBodies) {
      blendedWorld.removeRigidBody(body);
    }
    this.staticTableBodies = [];

    // Main felt slab collider: top face is exactly at y = this.tableY
    const slabBody = blendedWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        0,
        this.tableY - TABLE_SLAB_THICK / 2,
        this.tableZ,
      ),
    );
    blendedWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(
        TABLE_PLAY_W / 2 + TABLE_RIM_THICK,
        TABLE_SLAB_THICK / 2,
        TABLE_PLAY_D / 2 + TABLE_RIM_THICK,
      )
        .setFriction(0.75)
        .setRestitution(0.1),
      slabBody,
    );
    this.staticTableBodies.push(slabBody);

    // 4 perimeter rail colliders so tiles don't bounce off the table
    const railH = 0.045;
    const railY = this.tableY + railH / 2 - 0.005;
    const addRail = (x: number, z: number, hx: number, hz: number) => {
      const b = blendedWorld.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(x, railY, z),
      );
      blendedWorld.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, railH / 2, hz).setFriction(0.5),
        b,
      );
      this.staticTableBodies.push(b);
    };

    const fullW = TABLE_PLAY_W / 2 + TABLE_RIM_THICK;
    const halfRim = TABLE_RIM_THICK / 2;
    addRail(0, this.tableZ - (TABLE_PLAY_D / 2 + halfRim), fullW, halfRim);
    addRail(0, this.tableZ + (TABLE_PLAY_D / 2 + halfRim), fullW, halfRim);
    addRail(-(TABLE_PLAY_W / 2 + halfRim), this.tableZ, halfRim, TABLE_PLAY_D / 2);
    addRail(TABLE_PLAY_W / 2 + halfRim, this.tableZ, halfRim, TABLE_PLAY_D / 2);
  }

  private clearDynamicEntities() {
    const blendedWorld = this.world;
    if (blendedWorld) {
      for (const d of this.dominoes) {
        blendedWorld.removeRigidBody(d.body);
      }
      for (const b of this.bells) {
        blendedWorld.removeRigidBody(b.body);
      }
      for (const o of this.obstacles) {
        blendedWorld.removeRigidBody(o.body);
      }
    }
    for (const d of this.dominoes) this.remove(d.group);
    for (const b of this.bells) this.tableGroup.remove(b.group);
    for (const o of this.obstacles) this.tableGroup.remove(o.group);

    this.dominoes = [];
    this.bells = [];
    this.obstacles = [];
  }

  loadLevel(levelId: LevelId) {
    this.levelId = levelId;
    this.cascadeActive = false;
    this.completed = false;
    this.drawControllerIdx = -1;
    this.clearDynamicEntities();

    const spec = LEVELS[levelId];
    this.statusText =
      spec.dominoes.length > 0
        ? 'Ready — press Space or click Topple!'
        : 'Draw a path across the felt!';

    // Spawn obstacles
    for (const obs of spec.obstacles) {
      this.spawnObstacle(obs.x, obs.z, obs.width, obs.height, obs.depth, obs.kind);
    }

    // Spawn Goal Bells
    for (const bell of spec.bells) {
      this.spawnGoalBell(bell.x, bell.z);
    }

    // Spawn preset dominoes
    for (const d of spec.dominoes) {
      this.spawnDomino(d);
    }

    this.syncUi();
  }

  private spawnObstacle(
    localX: number,
    localZ: number,
    w: number,
    h: number,
    d: number,
    kind: 'pillar' | 'barrier',
  ) {
    const group = this.assets.createObstacle(w, h, d, kind);
    group.position.set(localX, 0, localZ);
    this.tableGroup.add(group);

    const blendedWorld = this.world;
    if (!blendedWorld) return;
    const body = blendedWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        localX,
        this.tableY + h / 2,
        this.tableZ + localZ,
      ),
    );
    const col =
      kind === 'pillar'
        ? RAPIER.ColliderDesc.cylinder(h / 2, Math.min(w, d) * 0.5)
        : RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
    blendedWorld.createCollider(col.setFriction(0.6).setRestitution(0.15), body);

    this.obstacles.push({group, body});
  }

  private spawnGoalBell(localX: number, localZ: number) {
    const {group, bellDome, statusRing} = this.assets.createGoalBell();
    group.position.set(localX, 0, localZ);
    this.tableGroup.add(group);

    const blendedWorld = this.world;
    if (!blendedWorld) return;
    const body = blendedWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        localX,
        this.tableY + 0.04,
        this.tableZ + localZ,
      ),
    );
    blendedWorld.createCollider(
      RAPIER.ColliderDesc.cylinder(0.04, 0.044).setRestitution(0.35),
      body,
    );

    this.bells.push({
      id: this.nextBellId++,
      group,
      bellDome,
      statusRing,
      body,
      localX,
      localZ,
      rung: false,
      ringAnim: 0,
    });
  }

  private spawnDomino(placement: DominoPlacement): DominoEntity | null {
    const blendedWorld = this.world;
    if (!blendedWorld) return null;

    const clampedX = THREE.MathUtils.clamp(placement.x, -TABLE_HALF_X, TABLE_HALF_X);
    const clampedZ = THREE.MathUtils.clamp(placement.z, -TABLE_HALF_Z, TABLE_HALF_Z);

    // Prevent spawning inside a Goal Bell or obstacle
    for (const b of this.bells) {
      if (Math.hypot(clampedX - b.localX, clampedZ - b.localZ) < 0.056) {
        return null;
      }
    }
    for (const d of this.dominoes) {
      const dx = d.initialPos.x - clampedX;
      const dz = d.initialPos.z - (this.tableZ + clampedZ);
      if (Math.hypot(dx, dz) < 0.025) {
        return null;
      }
    }

    const id = this.nextDominoId++;
    const topPips = placement.topPips ?? (id * 3 + 1) % 7;
    const bottomPips = placement.bottomPips ?? (id * 5 + 2) % 7;
    const isStarter = Boolean(placement.isStarter ?? this.dominoes.length === 0);

    const group = this.assets.createDominoGroup(
      this.theme,
      topPips,
      bottomPips,
      isStarter,
      id,
    );

    const worldX = clampedX;
    const worldY = this.tableY + DOMINO_H * 0.5 + 0.0006;
    const worldZ = this.tableZ + clampedZ;

    _euler.set(0, placement.yaw, 0);
    _quat.setFromEuler(_euler);

    group.position.set(worldX, worldY, worldZ);
    group.quaternion.copy(_quat);
    group.userData.dominoId = id;
    group.traverse((child) => {
      child.userData.dominoId = id;
    });
    this.add(group);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(worldX, worldY, worldZ)
      .setRotation({x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w})
      .setLinearDamping(0.25)
      .setAngularDamping(0.2)
      .setCcdEnabled(true);

    const body = blendedWorld.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(
      DOMINO_W * 0.5,
      DOMINO_H * 0.5,
      DOMINO_D * 0.5,
    )
      .setDensity(1.4)
      .setFriction(0.68)
      .setRestitution(0.14);
    const collider = blendedWorld.createCollider(colliderDesc, body);

    const entity: DominoEntity = {
      id,
      group,
      body,
      collider,
      initialPos: new THREE.Vector3(worldX, worldY, worldZ),
      initialYaw: placement.yaw,
      topPips,
      bottomPips,
      isStarter,
      locked: Boolean(placement.locked),
      fallen: false,
      lastClackTime: 0,
    };

    this.dominoes.push(entity);
    return entity;
  }

  private removeDominoById(id: number) {
    const idx = this.dominoes.findIndex((d) => d.id === id);
    if (idx === -1) return;
    const [entity] = this.dominoes.splice(idx, 1);
    this.world?.removeRigidBody(entity.body);
    this.remove(entity.group);
    this.audio.playErase();
    this.syncUi();
  }

  setMode(mode: GameMode) {
    this.mode = mode;
    this.drawControllerIdx = -1;
    if (mode !== 'place') {
      this.ghostGroup.visible = false;
    }
    this.statusText =
      mode === 'place'
        ? 'Place mode: click or drag on felt'
        : mode === 'push'
          ? 'Push mode: click any domino to strike'
          : 'Erase mode: click any domino to remove';
    this.syncUi();
  }

  setTheme(theme: TileTheme) {
    this.theme = theme;
    // Refresh all existing domino visuals without disturbing physics state
    for (let i = 0; i < this.dominoes.length; i++) {
      const d = this.dominoes[i];
      const pos = d.group.position.clone();
      const quat = d.group.quaternion.clone();
      this.remove(d.group);

      const newGroup = this.assets.createDominoGroup(
        this.theme,
        d.topPips,
        d.bottomPips,
        d.isStarter,
        d.id,
      );
      newGroup.position.copy(pos);
      newGroup.quaternion.copy(quat);
      newGroup.userData.dominoId = d.id;
      newGroup.traverse((child) => {
        child.userData.dominoId = d.id;
      });
      d.group = newGroup;
      this.add(newGroup);
    }
    this.syncUi();
  }

  /** Resets all placed & preset dominoes upright without erasing user additions. */
  resetLayout() {
    this.cascadeActive = false;
    this.completed = false;
    this.drawControllerIdx = -1;

    for (const d of this.dominoes) {
      d.fallen = false;
      _euler.set(0, d.initialYaw, 0);
      _quat.setFromEuler(_euler);
      d.body.setTranslation(
        {x: d.initialPos.x, y: d.initialPos.y, z: d.initialPos.z},
        true,
      );
      d.body.setRotation({x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w}, true);
      d.body.setLinvel({x: 0, y: 0, z: 0}, true);
      d.body.setAngvel({x: 0, y: 0, z: 0}, true);
      d.group.position.copy(d.initialPos);
      d.group.quaternion.copy(_quat);
    }

    for (const bell of this.bells) {
      bell.rung = false;
      bell.ringAnim = 0;
      bell.bellDome.rotation.set(0, 0, 0);
      const ringMat = bell.statusRing.material as THREE.MeshStandardMaterial;
      ringMat.color.setHex(0xf59e0b);
      ringMat.emissive.setHex(0xf59e0b);
      ringMat.emissiveIntensity = 0.75;
    }

    this.statusText = 'Reset — ready to topple!';
    this.syncUi();
  }

  undoLast() {
    if (this.dominoes.length === 0) return;
    const last = this.dominoes[this.dominoes.length - 1];
    this.removeDominoById(last.id);
  }

  clearDominoes() {
    const blendedWorld = this.world;
    if (blendedWorld) {
      for (const d of this.dominoes) {
        blendedWorld.removeRigidBody(d.body);
      }
    }
    for (const d of this.dominoes) this.remove(d.group);
    this.dominoes = [];
    this.cascadeActive = false;
    this.completed = false;
    this.statusText = 'Cleared — draw a new domino run!';
    this.syncUi();
  }

  toppleFirst() {
    this.audio.unlock();
    if (this.dominoes.length === 0) {
      this.statusText = 'Place some dominoes first!';
      this.syncUi();
      return;
    }

    // Find first upright starter (or first upright domino)
    const target =
      this.dominoes.find((d) => d.isStarter && !d.fallen) ??
      this.dominoes.find((d) => !d.fallen) ??
      this.dominoes[0];

    // Push along its local +Z forward direction
    _impulse.set(0, 0, 1).applyQuaternion(target.group.quaternion);
    this.pushDomino(target, _impulse);
  }

  private pushDomino(entity: DominoEntity, direction: THREE.Vector3) {
    this.audio.unlock();
    const dir = direction.clone();
    dir.y = 0;
    if (dir.lengthSq() < 1e-5) {
      dir.set(0, 0, 1).applyQuaternion(entity.group.quaternion);
      dir.y = 0;
    }
    dir.normalize();

    // Ensure domino wakes up and tips cleanly from top edge
    entity.body.wakeUp();
    _impulse.copy(dir).multiplyScalar(0.011);
    _impulsePoint.set(
      entity.group.position.x,
      entity.group.position.y + DOMINO_H * 0.36,
      entity.group.position.z,
    );
    entity.body.applyImpulseAtPoint(
      {x: _impulse.x, y: _impulse.y, z: _impulse.z},
      {x: _impulsePoint.x, y: _impulsePoint.y, z: _impulsePoint.z},
      true,
    );

    this.cascadeActive = true;
    this.statusText = 'Cascade rolling...';
    this.audio.playClack(0.75, 1.08);
    this.syncUi();
  }

  private findDominoId(obj?: THREE.Object3D): number | null {
    let cur: THREE.Object3D | undefined | null = obj;
    while (cur) {
      if (typeof cur.userData?.dominoId === 'number') {
        return cur.userData.dominoId as number;
      }
      cur = cur.parent;
    }
    return null;
  }

  private isTableSurface(obj?: THREE.Object3D): boolean {
    let cur: THREE.Object3D | undefined | null = obj;
    while (cur) {
      if (cur === this.tableHitSurface) return true;
      cur = cur.parent;
    }
    return false;
  }

  private worldToTableLocal(worldPoint: THREE.Vector3): {x: number; z: number} {
    _localPos.copy(worldPoint);
    this.tableGroup.worldToLocal(_localPos);
    return {
      x: THREE.MathUtils.clamp(_localPos.x, -TABLE_HALF_X, TABLE_HALF_X),
      z: THREE.MathUtils.clamp(_localPos.z, -TABLE_HALF_Z, TABLE_HALF_Z),
    };
  }

  private updateGhostPreview(worldPoint: THREE.Vector3) {
    if (this.mode !== 'place') {
      this.ghostGroup.visible = false;
      return;
    }
    const {x, z} = this.worldToTableLocal(worldPoint);
    this.ghostGroup.position.set(x, DOMINO_H * 0.5 + 0.001, z);
    this.ghostGroup.rotation.set(0, this.manualYaw, 0);
    this.ghostGroup.visible = true;
  }

  onHoverEnter(event: xb.HoverEvent) {
    if (this.mode === 'place' && this.isTableSurface(event.surface) && event.intersection) {
      this.updateGhostPreview(event.intersection.point);
    }
  }

  onHovering(event: xb.HoverEvent) {
    if (this.mode === 'place' && this.isTableSurface(event.surface) && event.intersection) {
      this.updateGhostPreview(event.intersection.point);
    } else if (this.drawControllerIdx === -1) {
      this.ghostGroup.visible = false;
    }
  }

  onHoverExit() {
    if (this.drawControllerIdx === -1) {
      this.ghostGroup.visible = false;
    }
  }

  onObjectSelectStart(event: xb.SelectEvent) {
    this.audio.unlock();

    const dominoId = this.findDominoId(event.surface ?? event.target);
    if (dominoId !== null) {
      const entity = this.dominoes.find((d) => d.id === dominoId);
      if (entity) {
        if (this.mode === 'push') {
          const controllerIdx = xb.user.controllers.indexOf(event.source.controller);
          if (controllerIdx >= 0) {
            const ray = xb.user.getRay(controllerIdx);
            _rayDir.copy(ray.direction);
          } else {
            _rayDir.set(0, 0, 1).applyQuaternion(entity.group.quaternion);
          }
          this.pushDomino(entity, _rayDir);
          event.stopGlobalPropagation();
          event.stopPropagation();
          return;
        }
        if (this.mode === 'erase') {
          this.removeDominoById(dominoId);
          event.stopGlobalPropagation();
          event.stopPropagation();
          return;
        }
      }
    }

    if (
      this.mode === 'place' &&
      this.isTableSurface(event.surface) &&
      event.intersection
    ) {
      const controllerIdx = xb.user.controllers.indexOf(event.source.controller);
      if (controllerIdx >= 0) {
        const {x, z} = this.worldToTableLocal(event.intersection.point);
        this.drawControllerIdx = controllerIdx;
        this.strokeAnchorX = x;
        this.strokeAnchorZ = z;
        this.strokeHasDragged = false;
        event.stopGlobalPropagation();
        event.stopPropagation();
      }
    }
  }

  onObjectSelectEnd(event: xb.SelectEndEvent) {
    const controllerIdx = xb.user.controllers.indexOf(event.source.controller);
    if (controllerIdx !== -1 && controllerIdx === this.drawControllerIdx) {
      if (!this.strokeHasDragged && event.completed) {
        const placed = this.spawnDomino({
          x: this.strokeAnchorX,
          z: this.strokeAnchorZ,
          yaw: this.manualYaw,
        });
        if (placed) {
          this.audio.playPlace(0.95 + Math.random() * 0.15);
          this.syncUi();
        }
      }
      this.drawControllerIdx = -1;
      this.strokeHasDragged = false;
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        this.toppleFirst();
        break;
      case 'KeyR':
        this.manualYaw = (this.manualYaw + Math.PI / 6) % (Math.PI * 2);
        break;
      case 'KeyQ':
        this.manualYaw += Math.PI / 12;
        break;
      case 'KeyE':
        this.manualYaw -= Math.PI / 12;
        break;
      case 'KeyZ':
        this.undoLast();
        break;
      case 'KeyH':
        this.desktopHud?.toggleCollapsed();
        break;
      case 'Digit1':
        this.setMode('place');
        break;
      case 'Digit2':
        this.setMode('push');
        break;
      case 'Digit3':
        this.setMode('erase');
        break;
    }
  }

  update(time?: number) {
    super.update(time);

    // 1. Drag-to-draw continuous domino path on tabletop
    if (this.drawControllerIdx >= 0 && this.mode === 'place') {
      const hit = xb.user.getIntersectionAt(
        this.tableHitSurface,
        this.drawControllerIdx,
      );
      if (hit) {
        this.updateGhostPreview(hit.point);
        if (this.autoDraw) {
          const {x, z} = this.worldToTableLocal(hit.point);
          const dx = x - this.strokeAnchorX;
          const dz = z - this.strokeAnchorZ;
          const dist = Math.hypot(dx, dz);

          if (dist >= DOMINO_SPACING) {
            const yaw = Math.atan2(dx, dz);
            this.manualYaw = yaw;

            if (!this.strokeHasDragged) {
              const first = this.spawnDomino({
                x: this.strokeAnchorX,
                z: this.strokeAnchorZ,
                yaw,
              });
              if (first) this.audio.playPlace(1.0);
              this.strokeHasDragged = true;
            }

            // Fill smooth steps if pointer moved rapidly across the felt
            const steps = Math.min(6, Math.floor(dist / DOMINO_SPACING));
            const nx = dx / dist;
            const nz = dz / dist;
            for (let s = 1; s <= steps; s++) {
              const px = this.strokeAnchorX + nx * (s * DOMINO_SPACING);
              const pz = this.strokeAnchorZ + nz * (s * DOMINO_SPACING);
              const placed = this.spawnDomino({x: px, z: pz, yaw});
              if (placed) {
                this.audio.playPlace(0.95 + Math.random() * 0.14);
              }
              this.strokeAnchorX = px;
              this.strokeAnchorZ = pz;
            }
            this.syncUi();
          }
        }
      }
    }

    // 2. Direct XR fingertip physical nudge on standing dominoes
    const hands = xb.user.hands;
    const nowMs = performance.now();
    if (hands && nowMs - this.lastHandNudgeMs > 90) {
      for (const side of [xb.Handedness.LEFT, xb.Handedness.RIGHT]) {
        const tip = hands.getIndexTip(side);
        if (!tip) continue;
        tip.getWorldPosition(_tipPos);
        for (const d of this.dominoes) {
          if (d.fallen) continue;
          const dist = _tipPos.distanceTo(d.group.position);
          if (dist < 0.048) {
            _rayDir.copy(d.group.position).sub(_tipPos);
            this.pushDomino(d, _rayDir);
            this.lastHandNudgeMs = nowMs;
            break;
          }
        }
      }
    }

    // 3. Animate Goal Bell swing after being rung
    for (const bell of this.bells) {
      if (bell.ringAnim > 0.001) {
        bell.ringAnim *= 0.94;
        bell.bellDome.rotation.z =
          Math.sin(performance.now() * 0.025) * 0.24 * bell.ringAnim;
      } else {
        bell.bellDome.rotation.z = 0;
      }
    }
  }

  physicsStep() {
    let newlyFallen = 0;

    for (const d of this.dominoes) {
      const t = d.body.translation();
      const r = d.body.rotation();
      d.group.position.set(t.x, t.y, t.z);
      d.group.quaternion.set(r.x, r.y, r.z, r.w);

      if (!d.fallen) {
        _upVec.set(0, 1, 0).applyQuaternion(d.group.quaternion);
        if (_upVec.y < 0.65) {
          d.fallen = true;
          newlyFallen++;
          this.audio.playClack(0.85, 0.92 + Math.random() * 0.18);
        }
      }
    }

    // Check Goal Bell triggers
    let newlyRung = false;
    for (const bell of this.bells) {
      if (bell.rung) continue;
      for (const d of this.dominoes) {
        if (!d.fallen) {
          const lv = d.body.linvel();
          const speedSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z;
          if (speedSq < 0.015) continue;
        }
        _worldPos.copy(d.group.position);
        const dx = _worldPos.x - bell.localX;
        const dz = _worldPos.z - (this.tableZ + bell.localZ);
        if (Math.hypot(dx, dz) < 0.082) {
          bell.rung = true;
          bell.ringAnim = 1.0;
          newlyRung = true;
          const ringMat = bell.statusRing.material as THREE.MeshStandardMaterial;
          ringMat.color.setHex(0x10b981);
          ringMat.emissive.setHex(0x10b981);
          ringMat.emissiveIntensity = 1.3;
          this.audio.playBell();
          break;
        }
      }
    }

    if (newlyRung && this.bells.length > 0 && this.bells.every((b) => b.rung)) {
      this.completed = true;
      const fallen = this.dominoes.filter((d) => d.fallen).length;
      this.statusText = `Cascade Complete! (${fallen}/${this.dominoes.length} tiles)`;
      this.audio.playVictory();
    }

    if (newlyFallen > 0 || newlyRung) {
      this.syncUi();
    }
  }

  private getHudState(): GameHudState {
    const fallenCount = this.dominoes.filter((d) => d.fallen).length;
    const bellsRung = this.bells.filter((b) => b.rung).length;
    const spec = LEVELS[this.levelId];
    return {
      levelId: this.levelId,
      levelName: spec.name,
      levelHint: spec.hint,
      mode: this.mode,
      theme: this.theme,
      fallenCount,
      totalCount: this.dominoes.length,
      bellsRung,
      bellsTotal: this.bells.length,
      statusText: this.statusText,
      autoDraw: this.autoDraw,
      soundEnabled: this.audio.isEnabled(),
      completed: this.completed,
    };
  }

  private syncUi() {
    const state = this.getHudState();
    this.spatialPanel?.sync(state);
    this.desktopHud?.sync(state);
  }

  dispose() {
    window.removeEventListener('keydown', this.keyHandler);
    this.clearDynamicEntities();
    const blendedWorld = this.world;
    if (blendedWorld) {
      for (const body of this.staticTableBodies) {
        blendedWorld.removeRigidBody(body);
      }
      this.staticTableBodies = [];
    }
    this.assets?.dispose();
    this.ghostMat?.dispose();
    this.envMap?.dispose();
    this.audio.dispose();
    this.desktopHud?.dispose();
  }
}
