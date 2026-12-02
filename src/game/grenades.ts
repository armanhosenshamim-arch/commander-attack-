import * as THREE from 'three';
import {
  AABB,
  GrenadeDangerZone,
  GrenadeSyncState,
  GrenadeType,
  MAX_THROWABLES,
  ThrowableInventory,
} from './types';

export interface GrenadeSpec {
  id: GrenadeType;
  name: string;
  shortLabel: string;
  description: string;
  fuseSeconds: number;
  effectRadius: number;
  effectDuration: number;
  maxDamage: number;
  minSpeed: number;
  maxSpeed: number;
  gravity: number;
  restitution: number;
  groundFriction: number;
  accentColor: number;
}

export const GRENADE_TYPES: GrenadeType[] = ['frag', 'smoke', 'flash'];

export const GRENADES: Record<GrenadeType, GrenadeSpec> = {
  frag: {
    id: 'frag',
    name: 'M67 Frag Grenade',
    shortLabel: 'FRAG',
    description: 'High-explosive fragmentation charge with radial blast damage.',
    fuseSeconds: 2.8,
    effectRadius: 9.0,
    effectDuration: 0.55,
    maxDamage: 128,
    minSpeed: 10.5,
    maxSpeed: 23.0,
    gravity: 15.2,
    restitution: 0.42,
    groundFriction: 0.72,
    accentColor: 0xef4444,
  },
  smoke: {
    id: 'smoke',
    name: 'M18 Smoke Grenade',
    shortLabel: 'SMOKE',
    description: 'Deploys dense tactical smoke that blocks enemy visual line-of-sight.',
    fuseSeconds: 1.75,
    effectRadius: 7.4,
    effectDuration: 12.5,
    maxDamage: 0,
    minSpeed: 10.0,
    maxSpeed: 21.5,
    gravity: 15.2,
    restitution: 0.36,
    groundFriction: 0.68,
    accentColor: 0x34d399,
  },
  flash: {
    id: 'flash',
    name: 'M84 Flash Grenade',
    shortLabel: 'FLASH',
    description: 'Concussive stun flash that temporarily blinds & disorients targets.',
    fuseSeconds: 1.55,
    effectRadius: 14.0,
    effectDuration: 3.8,
    maxDamage: 0,
    minSpeed: 11.2,
    maxSpeed: 24.0,
    gravity: 15.2,
    restitution: 0.45,
    groundFriction: 0.74,
    accentColor: 0x38bdf8,
  },
};

export function createInitialThrowableInventory(): ThrowableInventory {
  return {
    frag: 2,
    smoke: 2,
    flash: 1,
  };
}

export function addThrowableToInventory(
  inv: ThrowableInventory,
  type: GrenadeType,
  amount = 1
): number {
  const cap = MAX_THROWABLES[type];
  const before = inv[type];
  const next = Math.min(cap, Math.max(0, before + Math.max(0, Math.floor(amount))));
  inv[type] = next;
  return next - before;
}

export function consumeThrowableFromInventory(
  inv: ThrowableInventory,
  type: GrenadeType
): boolean {
  if (inv[type] <= 0) return false;
  inv[type] -= 1;
  return true;
}

export interface GrenadeThrowEvent {
  id: string;
  ownerId: string;
  type: GrenadeType;
  origin: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  fuseSeconds: number;
}

export interface GrenadeCallbacks {
  onBounce?: (type: GrenadeType, pos: THREE.Vector3, impactSpeed: number) => void;
  onFragDetonate?: (
    origin: THREE.Vector3,
    radius: number,
    maxDamage: number,
    ownerId: string,
    grenadeId?: string
  ) => void;
  onSmokeDetonate?: (origin: THREE.Vector3, radius: number, ownerId: string) => void;
  onFlashDetonate?: (origin: THREE.Vector3, radius: number, ownerId: string) => void;
}

interface PooledGrenade {
  id: string;
  ownerId: string;
  type: GrenadeType;
  active: boolean;
  exploded: boolean;
  settled: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  fuseRemaining: number;
  age: number;
  root: THREE.Group;
  typeMeshes: Record<GrenadeType, THREE.Group>;
}

interface BlastVfxSlot {
  active: boolean;
  life: number;
  maxLife: number;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  maxRadius: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  offset: THREE.Vector3;
  driftPhase: number;
  baseScale: number;
}

interface SmokeCloudZone {
  active: boolean;
  center: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  puffs: SmokePuff[];
}

const MAX_POOLED_GRENADES = 12;
const MAX_BLAST_VFX = 6;
const MAX_SMOKE_ZONES = 6;
const PUFFS_PER_SMOKE = 8;
const TRAJECTORY_POINTS = 42;
const PROJECTILE_RADIUS = 0.085;

// Shared module-level scratch math helpers (zero per-frame allocations)
const _segDir = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _nextPos = new THREE.Vector3();
const _simPos = new THREE.Vector3();
const _simVel = new THREE.Vector3();
const _eyeVec = new THREE.Vector3();
const _fwdVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _quatTmp = new THREE.Quaternion();
const _segDiff = new THREE.Vector3();
const _ptDiff = new THREE.Vector3();

/**
 * Multi-part procedural 3D grenade mesh builder (body cylinder + fuse collar + lever + pull pin ring)
 */
export function buildGrenadeMesh(type: GrenadeType): THREE.Group {
  const group = new THREE.Group();

  const bodyColor =
    type === 'frag' ? 0x3b4d2b : type === 'smoke' ? 0x475569 : 0x27272a;
  const bandColor = GRENADES[type].accentColor;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.52,
    metalness: 0.35,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xa1a1aa,
    roughness: 0.35,
    metalness: 0.82,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: bandColor,
    roughness: 0.4,
    metalness: 0.2,
  });

  if (type === 'frag') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), bodyMat);
    body.scale.set(1, 1.24, 1);
    group.add(body);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.071, 0.071, 0.024, 12), bandMat);
    band.position.y = 0.02;
    group.add(band);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.165, 12), bodyMat);
    group.add(body);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.032, 12), bandMat);
    band.position.y = 0.025;
    group.add(band);
  }

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.04, 10), metalMat);
  collar.position.y = type === 'frag' ? 0.095 : 0.10;
  group.add(collar);

  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.095, 0.012), metalMat);
  lever.position.set(0.042, 0.042, 0);
  lever.rotation.z = -0.22;
  group.add(lever);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 12), metalMat);
  ring.position.set(-0.028, type === 'frag' ? 0.098 : 0.102, 0);
  group.add(ring);

  return group;
}

export class GrenadeManager {
  private scene: THREE.Scene;
  private projectiles: PooledGrenade[] = [];
  private blasts: BlastVfxSlot[] = [];
  private smokeZones: SmokeCloudZone[] = [];
  private trajLine: THREE.Line;
  private trajPositions: Float32Array;
  private trajAttr: THREE.BufferAttribute;
  private trajMat: THREE.LineBasicMaterial;
  private landingMarker: THREE.Group;
  private landingRingMat: THREE.MeshBasicMaterial;
  private landingDotMat: THREE.MeshBasicMaterial;
  private grenadeSeq = 0;

  // Shared geometries for blasts & smoke clouds
  private blastCoreGeo = new THREE.SphereGeometry(1, 14, 12);
  private blastRingGeo = new THREE.RingGeometry(0.76, 1.0, 28);
  private smokePuffGeo = new THREE.SphereGeometry(1, 10, 8);

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // 1. Pre-allocate Grenade Projectile Pool
    for (let i = 0; i < MAX_POOLED_GRENADES; i++) {
      const root = new THREE.Group();
      root.visible = false;
      const fragMesh = buildGrenadeMesh('frag');
      const smokeMesh = buildGrenadeMesh('smoke');
      const flashMesh = buildGrenadeMesh('flash');
      smokeMesh.visible = false;
      flashMesh.visible = false;
      root.add(fragMesh, smokeMesh, flashMesh);
      this.scene.add(root);

      this.projectiles.push({
        id: '',
        ownerId: 'player_1',
        type: 'frag',
        active: false,
        exploded: false,
        settled: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rotAxis: new THREE.Vector3(1, 0.4, 0.2).normalize(),
        rotSpeed: 8,
        fuseRemaining: 0,
        age: 0,
        root,
        typeMeshes: {
          frag: fragMesh,
          smoke: smokeMesh,
          flash: flashMesh,
        },
      });
    }

    // 2. Pre-allocate Explosion / Flash VFX Pool
    for (let i = 0; i < MAX_BLAST_VFX; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffb74d,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(this.blastCoreGeo, coreMat);
      coreMesh.visible = false;
      coreMesh.userData.ignoreThermal = true;
      this.scene.add(coreMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(this.blastRingGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.visible = false;
      ringMesh.userData.ignoreThermal = true;
      this.scene.add(ringMesh);

      this.blasts.push({
        active: false,
        life: 0,
        maxLife: 0.45,
        coreMesh,
        coreMat,
        ringMesh,
        ringMat,
        maxRadius: 8,
      });
    }

    // 3. Pre-allocate Volumetric Smoke Zone Pool
    for (let i = 0; i < MAX_SMOKE_ZONES; i++) {
      const puffs: SmokePuff[] = [];
      for (let p = 0; p < PUFFS_PER_SMOKE; p++) {
        const mat = new THREE.MeshBasicMaterial({
          color: p % 2 === 0 ? 0xcbd5e1 : 0x94a3b8,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(this.smokePuffGeo, mat);
        mesh.visible = false;
        mesh.userData.ignoreThermal = true;
        this.scene.add(mesh);
        const angle = (p / PUFFS_PER_SMOKE) * Math.PI * 2;
        const ringRad = p === 0 ? 0 : p <= 4 ? 1.85 : 3.25;
        puffs.push({
          mesh,
          mat,
          offset: new THREE.Vector3(
            Math.cos(angle) * ringRad,
            p === 0 ? 2.1 : p <= 4 ? 1.55 : 1.05,
            Math.sin(angle) * ringRad
          ),
          driftPhase: p * 0.95 + i * 1.3,
          baseScale: p === 0 ? 3.1 : p <= 4 ? 2.65 : 2.3,
        });
      }
      this.smokeZones.push({
        active: false,
        center: new THREE.Vector3(),
        radius: 7.4,
        age: 0,
        duration: 12.5,
        puffs,
      });
    }

    // 4. Pre-allocate Trajectory Preview Line + Landing Marker
    this.trajPositions = new Float32Array(TRAJECTORY_POINTS * 3);
    this.trajAttr = new THREE.BufferAttribute(this.trajPositions, 3);
    this.trajAttr.setUsage(THREE.DynamicDrawUsage);
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', this.trajAttr);
    this.trajMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.trajLine = new THREE.Line(trajGeo, this.trajMat);
    this.trajLine.visible = false;
    this.trajLine.frustumCulled = false;
    this.trajLine.userData.ignoreThermal = true;
    this.scene.add(this.trajLine);

    this.landingMarker = new THREE.Group();
    this.landingMarker.visible = false;
    this.landingMarker.userData.ignoreThermal = true;
    this.landingRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.landingDotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const markerRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 24), this.landingRingMat);
    const markerDot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), this.landingDotMat);
    markerRing.userData.ignoreThermal = true;
    markerDot.userData.ignoreThermal = true;
    this.landingMarker.add(markerRing, markerDot);
    this.scene.add(this.landingMarker);
  }

  public computeSafeThrowOriginAndVelocity(
    playerPos: THREE.Vector3,
    eyeHeight: number,
    camYaw: number,
    camPitch: number,
    type: GrenadeType,
    chargeRatio: number,
    raycaster: THREE.Raycaster,
    worldTargets: THREE.Object3D[],
    outOrigin: THREE.Vector3,
    outVel: THREE.Vector3
  ) {
    const spec = GRENADES[type];
    const clampCharge = THREE.MathUtils.clamp(chargeRatio, 0, 1);
    const throwPitch = THREE.MathUtils.clamp(camPitch + 0.16, -0.58, 0.92);
    const cosP = Math.cos(throwPitch);
    _fwdVec.set(Math.sin(camYaw) * cosP, Math.sin(throwPitch), Math.cos(camYaw) * cosP).normalize();
    _rightVec.set(-Math.cos(camYaw), 0, Math.sin(camYaw));

    _eyeVec.set(playerPos.x, playerPos.y + eyeHeight, playerPos.z);

    // Safe forward offset: raycast from player center eye toward right-shoulder throw point
    outOrigin.copy(_eyeVec).addScaledVector(_rightVec, 0.22).addScaledVector(_fwdVec, 0.55);
    outOrigin.y -= 0.08;

    _segDir.subVectors(outOrigin, _eyeVec);
    const handDist = _segDir.length();
    if (handDist > 0.05) {
      _segDir.divideScalar(handDist);
      raycaster.set(_eyeVec, _segDir);
      raycaster.far = handDist + 0.16;
      const wallHits = raycaster.intersectObjects(worldTargets, false);
      if (wallHits.length > 0 && wallHits[0].distance < handDist + 0.14) {
        const safeD = Math.max(0.1, wallHits[0].distance - 0.16);
        outOrigin.copy(_eyeVec).addScaledVector(_segDir, safeD);
      }
    }

    const throwSpeed = THREE.MathUtils.lerp(spec.minSpeed, spec.maxSpeed, clampCharge);
    outVel.copy(_fwdVec).multiplyScalar(throwSpeed);
  }

  public updateTrajectoryPreview(
    visible: boolean,
    playerPos: THREE.Vector3,
    eyeHeight: number,
    camYaw: number,
    camPitch: number,
    type: GrenadeType,
    chargeRatio: number,
    elapsed: number,
    raycaster: THREE.Raycaster,
    worldTargets: THREE.Object3D[],
    groundHeightAt: (x: number, z: number, refY?: number) => number
  ) {
    if (!visible) {
      this.trajLine.visible = false;
      this.landingMarker.visible = false;
      return;
    }

    const spec = GRENADES[type];
    this.trajMat.color.setHex(spec.accentColor);
    this.landingRingMat.color.setHex(spec.accentColor);

    this.computeSafeThrowOriginAndVelocity(
      playerPos,
      eyeHeight,
      camYaw,
      camPitch,
      type,
      chargeRatio,
      raycaster,
      worldTargets,
      _simPos,
      _simVel
    );

    const stepDt = 0.045;
    let pointCount = 0;
    let landed = false;
    let bounces = 0;
    let simTime = 0;

    this.trajPositions[0] = _simPos.x;
    this.trajPositions[1] = _simPos.y;
    this.trajPositions[2] = _simPos.z;
    pointCount = 1;

    _normal.set(0, 1, 0);

    for (let step = 1; step < TRAJECTORY_POINTS; step++) {
      simTime += stepDt;
      if (simTime > spec.fuseSeconds) break;

      _prevPos.copy(_simPos);
      _simVel.y -= spec.gravity * stepDt;
      _nextPos.copy(_simPos).addScaledVector(_simVel, stepDt);

      _segDir.subVectors(_nextPos, _prevPos);
      const segLen = _segDir.length();
      let hitThisStep = false;

      if (segLen > 0.002) {
        _segDir.divideScalar(segLen);
        raycaster.set(_prevPos, _segDir);
        raycaster.far = segLen + PROJECTILE_RADIUS;
        const hits = raycaster.intersectObjects(worldTargets, false);
        if (hits.length > 0) {
          const hit = hits[0];
          if (hit.face) {
            _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
          } else {
            _normal.set(0, 1, 0);
          }
          _simPos.copy(hit.point).addScaledVector(_normal, PROJECTILE_RADIUS + 0.02);
          hitThisStep = true;
          bounces++;

          // Reflect velocity for bounce preview (up to 1 bounce previewed, stop on 2nd)
          const vn = _simVel.dot(_normal);
          if (vn < 0) {
            _simVel.addScaledVector(_normal, -(1 + spec.restitution) * vn);
            if (_normal.y > 0.55) {
              _simVel.x *= spec.groundFriction;
              _simVel.z *= spec.groundFriction;
            }
          }
        }
      }

      if (!hitThisStep) {
        const floorY = groundHeightAt(_nextPos.x, _nextPos.z, _nextPos.y) + PROJECTILE_RADIUS;
        if (_nextPos.y <= floorY) {
          _simPos.set(_nextPos.x, floorY, _nextPos.z);
          _normal.set(0, 1, 0);
          hitThisStep = true;
          bounces++;
          if (_simVel.y < 0) {
            _simVel.y = -_simVel.y * spec.restitution;
            _simVel.x *= spec.groundFriction;
            _simVel.z *= spec.groundFriction;
          }
        } else {
          _simPos.copy(_nextPos);
        }
      }

      this.trajPositions[pointCount * 3] = _simPos.x;
      this.trajPositions[pointCount * 3 + 1] = _simPos.y;
      this.trajPositions[pointCount * 3 + 2] = _simPos.z;
      pointCount++;

      if (hitThisStep && (bounces >= 2 || _simVel.lengthSq() < 4.5)) {
        landed = true;
        break;
      }
    }

    // Pad remaining unused buffer vertices cleanly at last valid point so DrawRange/BoundingSphere remain clean
    const lastIdx = Math.max(0, pointCount - 1);
    const lx = this.trajPositions[lastIdx * 3];
    const ly = this.trajPositions[lastIdx * 3 + 1];
    const lz = this.trajPositions[lastIdx * 3 + 2];
    for (let k = pointCount; k < TRAJECTORY_POINTS; k++) {
      this.trajPositions[k * 3] = lx;
      this.trajPositions[k * 3 + 1] = ly;
      this.trajPositions[k * 3 + 2] = lz;
    }

    this.trajLine.geometry.setDrawRange(0, pointCount);
    this.trajAttr.needsUpdate = true;
    this.trajLine.geometry.computeBoundingSphere();
    this.trajLine.visible = pointCount >= 2;

    this.landingMarker.position.set(lx, ly + 0.03, lz);
    _quatTmp.setFromUnitVectors(_upVec, _normal);
    this.landingMarker.quaternion.copy(_quatTmp);
    this.landingMarker.rotateX(-Math.PI / 2);
    const pulse = landed ? 0.94 + Math.sin(elapsed * 8.5) * 0.14 : 0.88;
    this.landingMarker.scale.setScalar(pulse);
    this.landingMarker.visible = pointCount >= 2;
  }

  public hideTrajectoryPreview() {
    this.trajLine.visible = false;
    this.landingMarker.visible = false;
  }

  public throwGrenade(
    ownerId: string,
    type: GrenadeType,
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    cookRemaining?: number,
    explicitId?: string
  ): GrenadeThrowEvent | null {
    const spec = GRENADES[type];
    let slot: PooledGrenade | undefined;
    for (const p of this.projectiles) {
      if (!p.active) {
        slot = p;
        break;
      }
    }
    if (!slot) {
      // Recycle oldest active projectile if pool saturated
      slot = this.projectiles.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest));
    }

    this.grenadeSeq++;
    const id = explicitId || `gr_${ownerId}_${this.grenadeSeq}`;
    slot.id = id;
    slot.ownerId = ownerId;
    slot.type = type;
    slot.active = true;
    slot.exploded = false;
    slot.settled = false;
    slot.pos.copy(origin);
    slot.vel.copy(velocity);
    slot.rotAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    if (slot.rotAxis.lengthSq() < 0.1) slot.rotAxis.set(1, 0, 0);
    slot.rotSpeed = 7.5 + Math.random() * 5.0;
    slot.fuseRemaining = Math.max(0.25, cookRemaining ?? spec.fuseSeconds);
    slot.age = 0;

    slot.typeMeshes.frag.visible = type === 'frag';
    slot.typeMeshes.smoke.visible = type === 'smoke';
    slot.typeMeshes.flash.visible = type === 'flash';
    slot.root.position.copy(origin);
    slot.root.rotation.set(0, 0, 0);
    slot.root.visible = true;

    this.hideTrajectoryPreview();

    return {
      id,
      ownerId,
      type,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      velocity: { x: velocity.x, y: velocity.y, z: velocity.z },
      fuseSeconds: slot.fuseRemaining,
    };
  }

  private spawnBlastVisual(origin: THREE.Vector3, colorHex: number, maxRadius: number, maxLife: number) {
    let slot: BlastVfxSlot | undefined;
    for (const b of this.blasts) {
      if (!b.active) {
        slot = b;
        break;
      }
    }
    if (!slot) {
      slot = this.blasts[0];
    }
    slot.active = true;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.maxRadius = maxRadius;

    slot.coreMat.color.setHex(colorHex);
    slot.coreMat.opacity = 0.92;
    slot.coreMesh.position.copy(origin);
    slot.coreMesh.position.y += 0.25;
    slot.coreMesh.scale.setScalar(0.5);
    slot.coreMesh.visible = true;

    slot.ringMat.color.setHex(colorHex);
    slot.ringMat.opacity = 0.78;
    slot.ringMesh.position.set(origin.x, origin.y + 0.12, origin.z);
    slot.ringMesh.scale.setScalar(0.5);
    slot.ringMesh.visible = true;
  }

  private spawnSmokeZone(origin: THREE.Vector3, radius: number, duration: number) {
    let slot: SmokeCloudZone | undefined;
    for (const z of this.smokeZones) {
      if (!z.active) {
        slot = z;
        break;
      }
    }
    if (!slot) {
      // Recycle oldest smoke cloud
      slot = this.smokeZones.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest));
    }

    slot.active = true;
    slot.center.copy(origin);
    slot.radius = radius;
    slot.age = 0;
    slot.duration = duration;

    for (const p of slot.puffs) {
      p.mesh.position.copy(origin).addScaledVector(p.offset, 0.25);
      p.mesh.scale.setScalar(0.35);
      p.mat.opacity = 0.1;
      p.mesh.visible = true;
    }
  }

  private detonateProjectile(p: PooledGrenade, callbacks: GrenadeCallbacks) {
    p.active = false;
    p.exploded = true;
    p.root.visible = false;

    const spec = GRENADES[p.type];
    if (p.type === 'frag') {
      this.spawnBlastVisual(p.pos, 0xff922b, spec.effectRadius * 0.72, 0.42);
      callbacks.onFragDetonate?.(p.pos, spec.effectRadius, spec.maxDamage, p.ownerId, p.id);
    } else if (p.type === 'smoke') {
      this.spawnSmokeZone(p.pos, spec.effectRadius, spec.effectDuration);
      callbacks.onSmokeDetonate?.(p.pos, spec.effectRadius, p.ownerId);
    } else {
      this.spawnBlastVisual(p.pos, 0xe0f2fe, spec.effectRadius * 0.42, 0.24);
      callbacks.onFlashDetonate?.(p.pos, spec.effectRadius, p.ownerId);
    }
  }

  public step(
    delta: number,
    elapsed: number,
    raycaster: THREE.Raycaster,
    worldTargets: THREE.Object3D[],
    colliders: AABB[],
    groundHeightAt: (x: number, z: number, refY?: number) => number,
    callbacks: GrenadeCallbacks
  ) {
    // 1. Step active thrown grenades with swept raycast collision + normal bounce reflection
    for (const p of this.projectiles) {
      if (!p.active) continue;
      const spec = GRENADES[p.type];
      p.age += delta;
      p.fuseRemaining -= delta;

      if (!p.settled) {
        _prevPos.copy(p.pos);
        p.vel.y -= spec.gravity * delta;
        _nextPos.copy(p.pos).addScaledVector(p.vel, delta);

        _segDir.subVectors(_nextPos, _prevPos);
        const segLen = _segDir.length();
        let hitWall = false;

        if (segLen > 0.001) {
          _segDir.divideScalar(segLen);
          raycaster.set(_prevPos, _segDir);
          raycaster.far = segLen + PROJECTILE_RADIUS;
          const hits = raycaster.intersectObjects(worldTargets, false);
          if (hits.length > 0) {
            const hit = hits[0];
            if (hit.face) {
              _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
            } else {
              _normal.set(0, 1, 0);
            }
            p.pos.copy(hit.point).addScaledVector(_normal, PROJECTILE_RADIUS + 0.02);
            const impactSpeed = p.vel.length();
            const vn = p.vel.dot(_normal);
            if (vn < 0) {
              p.vel.addScaledVector(_normal, -(1 + spec.restitution) * vn);
              if (_normal.y > 0.55) {
                p.vel.x *= spec.groundFriction;
                p.vel.z *= spec.groundFriction;
              } else {
                // Slight natural wall ricochet scatter
                p.vel.x += (Math.random() - 0.5) * 0.45;
                p.vel.z += (Math.random() - 0.5) * 0.45;
              }
            }
            if (impactSpeed > 1.8) {
              callbacks.onBounce?.(p.type, p.pos, impactSpeed);
              p.rotSpeed *= 0.72;
            }
            hitWall = true;
          }
        }

        if (!hitWall) {
          p.pos.copy(_nextPos);
        }

        // Ground & platform height constraint
        const floorY = groundHeightAt(p.pos.x, p.pos.z, p.pos.y) + PROJECTILE_RADIUS;
        if (p.pos.y <= floorY) {
          p.pos.y = floorY;
          if (p.vel.y < -1.35) {
            const impactSpeed = Math.abs(p.vel.y);
            p.vel.y = -p.vel.y * spec.restitution;
            p.vel.x *= spec.groundFriction;
            p.vel.z *= spec.groundFriction;
            callbacks.onBounce?.(p.type, p.pos, impactSpeed);
          } else {
            p.vel.y = 0;
            p.vel.x *= Math.max(0, 1 - delta * 6.5);
            p.vel.z *= Math.max(0, 1 - delta * 6.5);
            if (p.vel.x * p.vel.x + p.vel.z * p.vel.z < 0.04) {
              p.vel.set(0, 0, 0);
              p.settled = true;
            }
          }
        }

        // Fallback AABB clamp so projectiles never get trapped inside hollow colliders
        for (const box of colliders) {
          if (box.tag === 'fence') continue;
          if (p.pos.y + PROJECTILE_RADIUS < box.minY || p.pos.y - PROJECTILE_RADIUS > box.maxY) {
            continue;
          }
          const cx = THREE.MathUtils.clamp(p.pos.x, box.minX, box.maxX);
          const cz = THREE.MathUtils.clamp(p.pos.z, box.minZ, box.maxZ);
          const dx = p.pos.x - cx;
          const dz = p.pos.z - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq < PROJECTILE_RADIUS * PROJECTILE_RADIUS) {
            const d = Math.sqrt(dSq);
            if (d > 0.0001) {
              const push = PROJECTILE_RADIUS - d;
              p.pos.x += (dx / d) * push;
              p.pos.z += (dz / d) * push;
            }
          }
        }

        p.root.position.copy(p.pos);
        p.root.rotateOnAxis(p.rotAxis, p.rotSpeed * delta);
      }

      if (p.fuseRemaining <= 0) {
        this.detonateProjectile(p, callbacks);
      }
    }

    // 2. Step Blast Visuals
    for (const b of this.blasts) {
      if (!b.active) continue;
      b.life -= delta;
      if (b.life <= 0) {
        b.active = false;
        b.coreMesh.visible = false;
        b.ringMesh.visible = false;
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      const coreScale = THREE.MathUtils.lerp(0.6, b.maxRadius * 0.42, Math.sqrt(prog));
      b.coreMesh.scale.setScalar(coreScale);
      b.coreMat.opacity = (1 - prog) * 0.88;

      const ringScale = THREE.MathUtils.lerp(0.5, b.maxRadius, prog);
      b.ringMesh.scale.setScalar(ringScale);
      b.ringMat.opacity = (1 - prog) * 0.72;
    }

    // 3. Step Volumetric Smoke Cloud Zones
    for (const z of this.smokeZones) {
      if (!z.active) continue;
      z.age += delta;
      if (z.age >= z.duration) {
        z.active = false;
        for (const puff of z.puffs) {
          puff.mesh.visible = false;
        }
        continue;
      }

      const expandT = Math.min(1, z.age / 1.35);
      const fadeStart = z.duration - 2.4;
      const fadeAlpha =
        z.age > fadeStart ? Math.max(0, 1 - (z.age - fadeStart) / 2.4) : Math.min(1, z.age / 0.65);

      for (const puff of z.puffs) {
        const swirlX = Math.sin(elapsed * 0.55 + puff.driftPhase) * 0.35;
        const swirlY = Math.cos(elapsed * 0.42 + puff.driftPhase) * 0.16;
        const swirlZ = Math.cos(elapsed * 0.5 + puff.driftPhase) * 0.35;
        puff.mesh.position.set(
          z.center.x + puff.offset.x * expandT + swirlX,
          z.center.y + puff.offset.y * (0.45 + 0.55 * expandT) + swirlY,
          z.center.z + puff.offset.z * expandT + swirlZ
        );
        const s = puff.baseScale * (0.4 + 0.6 * expandT);
        puff.mesh.scale.setScalar(s);
        puff.mat.opacity = fadeAlpha * 0.68;
      }
    }
  }

  /**
   * Checks whether any active smoke screen intercepts segment [a -> b].
   * Used to block enemy AI visual LOS and minimap detection through smoke clouds cleanly.
   */
  public isSegmentBlockedBySmoke(a: THREE.Vector3, b: THREE.Vector3): boolean {
    for (let i = 0; i < this.smokeZones.length; i++) {
      const z = this.smokeZones[i];
      if (!z.active || z.age < 0.35) continue;
      const effR = z.radius * Math.min(1, z.age / 1.1) * 0.88;
      if (z.age > z.duration - 1.2) continue;

      _segDiff.subVectors(b, a);
      const lenSq = _segDiff.lengthSq();
      let t = 0;
      if (lenSq > 0.0001) {
        _ptDiff.set(z.center.x - a.x, z.center.y + 1.2 - a.y, z.center.z - a.z);
        t = THREE.MathUtils.clamp(_ptDiff.dot(_segDiff) / lenSq, 0, 1);
      }
      const closestX = a.x + _segDiff.x * t;
      const closestY = a.y + _segDiff.y * t;
      const closestZ = a.z + _segDiff.z * t;
      const dx = closestX - z.center.x;
      const dy = (closestY - (z.center.y + 1.2)) * 0.72;
      const dz = closestZ - z.center.z;
      if (dx * dx + dy * dy + dz * dz <= effR * effR) {
        return true;
      }
    }
    return false;
  }

  public isPointInSmoke(pos: THREE.Vector3): boolean {
    for (const z of this.smokeZones) {
      if (!z.active || z.age < 0.35 || z.age > z.duration - 1.0) continue;
      const effR = z.radius * Math.min(1, z.age / 1.1) * 0.78;
      const dx = pos.x - z.center.x;
      const dy = (pos.y - z.center.y) * 0.6;
      const dz = pos.z - z.center.z;
      if (dx * dx + dy * dy + dz * dz <= effR * effR) {
        return true;
      }
    }
    return false;
  }

  public getActiveDangerZones(out: GrenadeDangerZone[] = []): GrenadeDangerZone[] {
    out.length = 0;
    for (const p of this.projectiles) {
      if (!p.active || p.exploded) continue;
      out.push({
        id: p.id,
        type: p.type,
        position: p.pos,
        radius: GRENADES[p.type].effectRadius,
        fuseRemaining: p.fuseRemaining,
      });
    }
    return out;
  }

  public getGrenadeSyncStates(): GrenadeSyncState[] {
    const out: GrenadeSyncState[] = [];
    for (const p of this.projectiles) {
      if (!p.active) continue;
      out.push({
        id: p.id,
        ownerId: p.ownerId,
        type: p.type,
        position: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        velocity: { x: p.vel.x, y: p.vel.y, z: p.vel.z },
        fuseRemaining: p.fuseRemaining,
        exploded: p.exploded,
      });
    }
    return out;
  }

  /**
   * Temporarily makes 1 blast slot, 1 smoke puff, trajectory line, landing marker,
   * and 1 grenade projectile (frag/smoke/flash meshes) visible for GPU shader pre-compilation,
   * then restores hidden state. Zero runtime overhead after init.
   */
  public warmup(compileFn: () => void) {
    const p0 = this.projectiles[0];
    const b0 = this.blasts[0];
    const s0 = this.smokeZones[0]?.puffs[0];
    if (p0 && !p0.active) {
      p0.root.visible = true;
      p0.typeMeshes.frag.visible = true;
      p0.typeMeshes.smoke.visible = true;
      p0.typeMeshes.flash.visible = true;
    }
    if (b0 && !b0.active) {
      b0.coreMesh.visible = true;
      b0.ringMesh.visible = true;
    }
    if (s0 && !this.smokeZones[0].active) {
      s0.mesh.visible = true;
    }
    const prevTraj = this.trajLine.visible;
    const prevMarker = this.landingMarker.visible;
    this.trajLine.visible = true;
    this.landingMarker.visible = true;

    try {
      compileFn();
    } finally {
      if (p0 && !p0.active) {
        p0.root.visible = false;
        p0.typeMeshes.frag.visible = true;
        p0.typeMeshes.smoke.visible = false;
        p0.typeMeshes.flash.visible = false;
      }
      if (b0 && !b0.active) {
        b0.coreMesh.visible = false;
        b0.ringMesh.visible = false;
      }
      if (s0 && !this.smokeZones[0].active) {
        s0.mesh.visible = false;
      }
      this.trajLine.visible = prevTraj;
      this.landingMarker.visible = prevMarker;
    }
  }

  public clearAll() {
    this.hideTrajectoryPreview();
    for (const p of this.projectiles) {
      p.active = false;
      p.exploded = false;
      p.settled = false;
      p.root.visible = false;
    }
    for (const b of this.blasts) {
      b.active = false;
      b.coreMesh.visible = false;
      b.ringMesh.visible = false;
    }
    for (const z of this.smokeZones) {
      z.active = false;
      for (const puff of z.puffs) {
        puff.mesh.visible = false;
      }
    }
  }

  public dispose() {
    this.clearAll();
    const geos = new Set<THREE.BufferGeometry>([
      this.blastCoreGeo,
      this.blastRingGeo,
      this.smokePuffGeo,
      this.trajLine.geometry,
    ]);
    const mats = new Set<THREE.Material>([
      this.trajMat,
      this.landingRingMat,
      this.landingDotMat,
    ]);

    for (const p of this.projectiles) {
      this.scene.remove(p.root);
      p.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry) geos.add(m.geometry);
          if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt));
          else if (m.material) mats.add(m.material);
        }
      });
    }
    for (const b of this.blasts) {
      this.scene.remove(b.coreMesh);
      this.scene.remove(b.ringMesh);
      mats.add(b.coreMat);
      mats.add(b.ringMat);
    }
    for (const z of this.smokeZones) {
      for (const puff of z.puffs) {
        this.scene.remove(puff.mesh);
        mats.add(puff.mat);
      }
    }

    this.scene.remove(this.trajLine);
    this.scene.remove(this.landingMarker);
    this.landingMarker.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        geos.add((obj as THREE.Mesh).geometry);
      }
    });

    for (const g of geos) {
      try { g.dispose(); } catch {}
    }
    for (const m of mats) {
      try { m.dispose(); } catch {}
    }
  }
}
