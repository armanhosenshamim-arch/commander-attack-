import * as THREE from 'three';
import { EnemyUnit } from './enemyAI';
import { WorldPickup } from './pickups';
import { setSoldierLod, SoldierRig } from './soldierModel';

interface SavedMeshState {
  material: THREE.Material | THREE.Material[];
  renderOrder: number;
}

interface SavedPickupState {
  pickup: WorldPickup;
  ringColor: THREE.Color;
  ringOpacity: number;
  meshStates: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[]; renderOrder: number }[];
}

interface SavedSkyState {
  top: THREE.Color;
  mid: THREE.Color;
  bottom: THREE.Color;
}

interface EnemyThermalEntry {
  mats: THREE.ShaderMaterial[];
  xrayMat: THREE.ShaderMaterial;
  xrayMeshes: THREE.Mesh[];
  coolTimer: number;
}

export const THERMAL_MAX_RANGE = 58;

function makeFlirHumanMaterial(heat: number, friendly = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHeat: { value: heat },
      uAlive: { value: 1.0 },
      uTransition: { value: 1.0 },
      uFriendly: { value: friendly ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uHeat;
      uniform float uAlive;
      uniform float uTransition;
      uniform float uFriendly;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(-vViewPos);
        float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
        // Core body heat brighter at center-mass, crisp FLIR thermal contrast toward silhouette rim
        float thermal = clamp(uHeat * (0.62 + 0.44 * pow(facing, 0.6)) * uAlive, 0.08, 1.0);
        vec3 coldCol = vec3(0.08, 0.12, 0.18);
        vec3 warmMid = uFriendly > 0.5 ? vec3(0.14, 0.46, 0.72) : vec3(0.95, 0.56, 0.18);
        vec3 hotCore = uFriendly > 0.5 ? vec3(0.42, 0.86, 0.98) : vec3(1.00, 0.96, 0.84);
        vec3 flir = thermal < 0.50
          ? mix(coldCol, warmMid, thermal / 0.50)
          : mix(warmMid, hotCore, (thermal - 0.50) / 0.50);
        vec3 ramp = mix(vec3(0.14, 0.20, 0.28), flir, clamp(uTransition, 0.0, 1.0));
        gl_FragColor = vec4(ramp, 1.0);
      }
    `,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: true,
  });
}

function makeXraySilhouetteMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAlive: { value: 1.0 },
      uTransition: { value: 1.0 },
      uRangeFade: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uAlive;
      uniform float uTransition;
      uniform float uRangeFade;
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        if (uAlive <= 0.02 || uTransition <= 0.01 || uRangeFade <= 0.01) discard;
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(-vViewPos);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 1.45);
        float pulse = 0.92 + 0.08 * sin(uTime * 3.8);
        vec3 coreHeat = vec3(0.96, 0.44, 0.09);
        vec3 rimHeat = vec3(1.00, 0.88, 0.46);
        vec3 col = mix(coreHeat, rimHeat, rim) * pulse;
        float alpha = clamp((0.64 + 0.30 * rim) * uAlive * uTransition * uRangeFade, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    depthTest: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    transparent: true,
    blending: THREE.NormalBlending,
  });
}

export class ThermalVisionController {
  private targetActive = false;
  private applied = false;
  private transitionAlpha = 0;
  private elapsed = 0;

  private savedMeshes = new Map<THREE.Object3D, SavedMeshState>();
  private savedPickups = new Map<string, SavedPickupState>();
  private savedBg: THREE.Color | null = null;
  private savedFogColor: THREE.Color | null = null;
  private savedFogDensity = 0.0046;
  private savedSky: SavedSkyState | null = null;
  private savedSunIntensity = 2.15;
  private savedHemiIntensity = 0.85;
  private savedEnvIntensity = 1.0;

  private cachedScene: THREE.Scene | null = null;
  private cachedSunLight: THREE.DirectionalLight | null = null;
  private cachedHemiLight: THREE.HemisphereLight | null = null;
  private cachedSkyMat: THREE.ShaderMaterial | null = null;
  private cachedCompoundRoot: THREE.Group | null = null;
  private cachedCompoundMeshes: Array<{
    mesh: THREE.Mesh;
    origMaterial: THREE.Material | THREE.Material[];
    origRenderOrder: number;
    flirMaterial: THREE.Material;
    flirRenderOrder: number;
  }> = [];

  // Environment FLIR materials (dark cool thermal slate so enemies pop clearly)
  private matTerrainCold: THREE.MeshLambertMaterial;
  private matConcreteCold: THREE.MeshLambertMaterial;
  private matAsphaltWarm: THREE.MeshLambertMaterial;
  private matMetalCool: THREE.MeshLambertMaterial;
  private matVehicleWarm: THREE.MeshLambertMaterial;
  private matHotMachinery: THREE.MeshLambertMaterial;
  private matFoliageIR: THREE.MeshLambertMaterial;
  private matLootSuppressed: THREE.MeshLambertMaterial;
  private matFenceIR: THREE.MeshLambertMaterial | null = null;

  // Per-enemy cooling + X-Ray silhouette bundles
  private enemyThermalMats = new Map<string, EnemyThermalEntry>();

  // Player thermal materials
  private matHumanHead: THREE.ShaderMaterial;
  private matHumanTorso: THREE.ShaderMaterial;
  private matHumanGear: THREE.ShaderMaterial;
  private matHumanLimb: THREE.ShaderMaterial;
  private matHumanCold: THREE.ShaderMaterial;

  // Scratch colors for smooth atmosphere lerp
  private thermalBgColor = new THREE.Color(0x050910);
  private thermalSkyTop = new THREE.Color(0x020408);
  private thermalSkyMid = new THREE.Color(0x050a12);
  private thermalSkyBot = new THREE.Color(0x09101a);

  constructor() {
    this.matTerrainCold = new THREE.MeshLambertMaterial({
      color: 0x0c141e,
      emissive: 0x04070c,
    });
    this.matConcreteCold = new THREE.MeshLambertMaterial({
      color: 0x131f2d,
      emissive: 0x060b12,
    });
    this.matAsphaltWarm = new THREE.MeshLambertMaterial({
      color: 0x182636,
      emissive: 0x091018,
    });
    this.matMetalCool = new THREE.MeshLambertMaterial({
      color: 0x1e2e3e,
      emissive: 0x0a121b,
    });
    this.matVehicleWarm = new THREE.MeshLambertMaterial({
      color: 0x2c4054,
      emissive: 0x162433,
      emissiveIntensity: 0.5,
    });
    this.matHotMachinery = new THREE.MeshLambertMaterial({
      color: 0x4b6378,
      emissive: 0x2f4354,
      emissiveIntensity: 0.6,
    });
    this.matFoliageIR = new THREE.MeshLambertMaterial({
      color: 0x0e1824,
      emissive: 0x04080e,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    // Loot / pickups suppressed heavily so weapons/ammo/items NEVER glow in thermal vision
    this.matLootSuppressed = new THREE.MeshLambertMaterial({
      color: 0x0f1722,
      emissive: 0x020408,
    });

    // Player rig uses cool friendly teal/cyan profile while hostile targets glow amber/orange/white-hot
    this.matHumanHead = makeFlirHumanMaterial(0.84, true);
    this.matHumanTorso = makeFlirHumanMaterial(0.74, true);
    this.matHumanGear = makeFlirHumanMaterial(0.56, true);
    this.matHumanLimb = makeFlirHumanMaterial(0.48, true);
    this.matHumanCold = makeFlirHumanMaterial(0.28, true);
  }

  public isActive(): boolean {
    return this.targetActive;
  }

  public getTransitionAlpha(): number {
    return this.transitionAlpha;
  }

  public setEnabled(
    enabled: boolean,
    scene: THREE.Scene,
    compoundRoot: THREE.Group,
    playerRig: SoldierRig,
    enemies: EnemyUnit[],
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    skyMat: THREE.ShaderMaterial | null,
    pickups?: WorldPickup[]
  ) {
    this.cachedScene = scene;
    this.cachedSunLight = sunLight;
    this.cachedHemiLight = hemiLight;
    this.cachedSkyMat = skyMat;

    if (this.targetActive === enabled) return;
    this.targetActive = enabled;

    if (enabled) {
      if (!this.applied) {
        this.applyThermal(scene, compoundRoot, playerRig, enemies, sunLight, hemiLight, skyMat, pickups);
        this.transitionAlpha = 0.14;
      } else if (pickups) {
        for (const p of pickups) {
          this.syncPickupThermal(p);
        }
      }
      this.applyAtmosphereTransition(this.transitionAlpha);
    } else {
      // Turning Heat Vision OFF restores normal scene materials & lighting IMMEDIATELY
      this.transitionAlpha = 0;
      if (this.applied) {
        try {
          this.restoreNormal(scene, sunLight, hemiLight, skyMat);
        } catch {
          this.clearThermalCollections();
        }
        this.applied = false;
      }
    }
  }

  public syncPickupThermal(pickup: WorldPickup) {
    if (!this.applied || pickup.collected) return;
    if (this.savedPickups.has(pickup.id)) return;

    const meshStates: SavedPickupState['meshStates'] = [];
    pickup.modelGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        meshStates.push({ mesh: m, material: m.material, renderOrder: m.renderOrder });
        m.material = this.matLootSuppressed;
        m.renderOrder = 0;
      }
    });

    const entry: SavedPickupState = {
      pickup,
      ringColor: pickup.ringMat.color.clone(),
      ringOpacity: pickup.ringMat.opacity,
      meshStates,
    };
    this.savedPickups.set(pickup.id, entry);

    pickup.ringMat.color.setHex(0x16222e);
    pickup.ringMat.opacity = 0.03;
  }

  public forceReset(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    skyMat: THREE.ShaderMaterial | null
  ) {
    this.targetActive = false;
    this.transitionAlpha = 0;
    if (this.applied) {
      try {
        this.restoreNormal(scene, sunLight, hemiLight, skyMat);
      } catch {
        this.clearThermalCollections();
      }
      this.applied = false;
    } else {
      this.clearThermalCollections();
    }
  }

  private clearThermalCollections() {
    this.savedMeshes.clear();
    this.savedPickups.clear();
    for (const entry of this.enemyThermalMats.values()) {
      entry.mats.forEach((mt) => mt.dispose());
      entry.xrayMat.dispose();
      for (const xm of entry.xrayMeshes) {
        xm.parent?.remove(xm);
      }
    }
    this.enemyThermalMats.clear();
  }

  private classifyEnvironmentMesh(mesh: THREE.Mesh): { mat: THREE.Material; renderOrder: number } {
    const orig = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const std = orig as THREE.MeshStandardMaterial;

    // Pine tree foliage cones -> translucent IR so enemy heat shows through light foliage
    if (mesh instanceof THREE.InstancedMesh && std?.color?.getHex() === 0x263826) {
      return { mat: this.matFoliageIR, renderOrder: 0 };
    }

    // Chain-link fences remain alpha-tested cool IR mesh
    if (std?.alphaTest > 0.2 && std.map) {
      if (!this.matFenceIR) {
        this.matFenceIR = new THREE.MeshLambertMaterial({
          color: 0x1a2838,
          emissive: 0x070d14,
          map: std.map,
          alphaTest: std.alphaTest,
          transparent: true,
          side: THREE.DoubleSide,
        });
      }
      return { mat: this.matFenceIR, renderOrder: 0 };
    }

    const hex = std?.color?.getHex() ?? 0xffffff;
    if (std?.emissiveIntensity > 0.3 || hex === 0xff3b30 || hex === 0xffe4a0) {
      return { mat: this.matHotMachinery, renderOrder: 0 };
    }
    if (hex === 0x454d38 || hex === 0x525742 || hex === 0x363d34 || hex === 0x1a1b1b) {
      return { mat: this.matVehicleWarm, renderOrder: 0 };
    }
    if (hex === 0x2a2f30 || (std?.metalness ?? 0) >= 0.45) {
      return { mat: this.matMetalCool, renderOrder: 0 };
    }

    if (mesh.geometry instanceof THREE.PlaneGeometry) {
      return { mat: this.matTerrainCold, renderOrder: 0 };
    }
    if (std?.roughness <= 0.86 && std?.map) {
      return { mat: this.matAsphaltWarm, renderOrder: 0 };
    }
    return { mat: this.matConcreteCold, renderOrder: 0 };
  }

  private applyHumanThermal(
    rig: SoldierRig,
    headMat: THREE.ShaderMaterial,
    torsoMat: THREE.ShaderMaterial,
    gearMat: THREE.ShaderMaterial,
    limbMat: THREE.ShaderMaterial,
    coldMat: THREE.ShaderMaterial
  ) {
    const swapGroup = (grp: THREE.Object3D, mat: THREE.Material, order: number) => {
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (
            m === rig.headHitbox ||
            m === rig.bodyHitbox ||
            m === rig.contactShadow ||
            m.userData?.hitPart === 'limb' ||
            m.userData?.ignoreThermal ||
            m.userData?.isThermalXray
          ) {
            return;
          }
          if (!this.savedMeshes.has(m)) {
            this.savedMeshes.set(m, { material: m.material, renderOrder: m.renderOrder });
          }
          m.material = mat;
          m.renderOrder = order;
        }
      });
    };

    swapGroup(rig.hips, limbMat, 2);
    swapGroup(rig.spine, gearMat, 2);
    rig.spine.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData?.isTorsoMesh) {
        (obj as THREE.Mesh).material = torsoMat;
      }
    });
    swapGroup(rig.leftShoulder, limbMat, 2);
    swapGroup(rig.rightShoulder, limbMat, 2);
    swapGroup(rig.leftHip, limbMat, 2);
    swapGroup(rig.rightHip, limbMat, 2);
    swapGroup(rig.leftAnkle, coldMat, 2);
    swapGroup(rig.rightAnkle, coldMat, 2);
    swapGroup(rig.weaponMount, coldMat, 2);
    swapGroup(rig.head, headMat, 2);
  }

  private attachEnemyXraySilhouette(rig: SoldierRig, xrayMat: THREE.ShaderMaterial): THREE.Mesh[] {
    const proxies: THREE.Mesh[] = [];
    const seen = new Set<THREE.Mesh>();

    const collectGroup = (grp: THREE.Object3D) => {
      grp.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        if (seen.has(m)) return;
        if (
          m === rig.headHitbox ||
          m === rig.bodyHitbox ||
          m === rig.contactShadow ||
          m.userData?.hitPart === 'limb' ||
          m.userData?.ignoreThermal ||
          m.userData?.isThermalXray ||
          m.userData?.isLodMesh
        ) {
          return;
        }
        // Skip held/holstered weapon or alert badge
        let p: THREE.Object3D | null = m;
        while (p) {
          if (
            p === rig.weaponMount ||
            p === rig.weaponCarrier ||
            p === rig.muzzleFlash ||
            p === rig.alertIndicator
          ) {
            return;
          }
          p = p.parent;
        }
        if (!m.geometry.boundingSphere) {
          m.geometry.computeBoundingSphere();
        }
        const rad = m.geometry.boundingSphere?.radius ?? 0;
        if (rad < 0.055) return; // Skip tiny buckles, eyes, straps, radios for clean silhouette + mobile FPS
        seen.add(m);
      });
    };

    collectGroup(rig.hips);
    collectGroup(rig.head);

    for (const orig of seen) {
      if (!orig.parent) continue;
      const proxy = new THREE.Mesh(orig.geometry, xrayMat);
      proxy.position.copy(orig.position);
      proxy.rotation.copy(orig.rotation);
      proxy.scale.copy(orig.scale);
      proxy.castShadow = false;
      proxy.receiveShadow = false;
      proxy.frustumCulled = false;
      proxy.renderOrder = 1; // Renders AFTER world walls (0) and BEFORE direct enemy pass (2)
      proxy.userData.isThermalXray = true;
      proxy.userData.ignoreThermal = true;
      orig.parent.add(proxy);
      proxies.push(proxy);
    }

    return proxies;
  }

  private applyAtmosphereTransition(alpha: number) {
    const scene = this.cachedScene;
    const sunLight = this.cachedSunLight;
    const hemiLight = this.cachedHemiLight;
    const skyMat = this.cachedSkyMat;
    if (!scene || !sunLight || !hemiLight) return;

    const a = THREE.MathUtils.clamp(alpha, 0, 1);

    if (this.savedBg && scene.background instanceof THREE.Color) {
      scene.background.copy(this.savedBg).lerp(this.thermalBgColor, a);
    }
    if (this.savedFogColor && scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(this.savedFogColor).lerp(this.thermalBgColor, a);
      scene.fog.density = THREE.MathUtils.lerp(this.savedFogDensity, 0.0056, a);
    }
    if (this.savedSky && skyMat) {
      skyMat.uniforms.topColor.value.copy(this.savedSky.top).lerp(this.thermalSkyTop, a);
      skyMat.uniforms.midColor.value.copy(this.savedSky.mid).lerp(this.thermalSkyMid, a);
      skyMat.uniforms.bottomColor.value.copy(this.savedSky.bottom).lerp(this.thermalSkyBot, a);
    }
    sunLight.intensity = THREE.MathUtils.lerp(this.savedSunIntensity, 0.34, a);
    hemiLight.intensity = THREE.MathUtils.lerp(this.savedHemiIntensity, 0.44, a);
    scene.environmentIntensity = THREE.MathUtils.lerp(this.savedEnvIntensity, 0.12, a);

    this.matHumanHead.uniforms.uTransition.value = a;
    this.matHumanTorso.uniforms.uTransition.value = a;
    this.matHumanGear.uniforms.uTransition.value = a;
    this.matHumanLimb.uniforms.uTransition.value = a;
    this.matHumanCold.uniforms.uTransition.value = a;

    for (const entry of this.enemyThermalMats.values()) {
      for (const mt of entry.mats) {
        mt.uniforms.uTransition.value = a;
      }
      entry.xrayMat.uniforms.uTransition.value = a;
    }
  }

  private applyThermal(
    scene: THREE.Scene,
    compoundRoot: THREE.Group,
    playerRig: SoldierRig,
    enemies: EnemyUnit[],
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    skyMat: THREE.ShaderMaterial | null,
    pickups?: WorldPickup[]
  ) {
    this.clearThermalCollections();
    this.applied = true;

    if (scene.background instanceof THREE.Color) {
      this.savedBg = scene.background.clone();
    }
    if (scene.fog instanceof THREE.FogExp2) {
      this.savedFogColor = scene.fog.color.clone();
      this.savedFogDensity = scene.fog.density;
    }
    if (skyMat) {
      this.savedSky = {
        top: skyMat.uniforms.topColor.value.clone(),
        mid: skyMat.uniforms.midColor.value.clone(),
        bottom: skyMat.uniforms.bottomColor.value.clone(),
      };
    }
    this.savedSunIntensity = sunLight.intensity;
    this.savedHemiIntensity = hemiLight.intensity;
    this.savedEnvIntensity = scene.environmentIntensity;

    // 1. Environment meshes -> cool dark thermal tones at renderOrder 0 (cached flat scan!)
    if (this.cachedCompoundRoot !== compoundRoot) {
      this.cachedCompoundRoot = compoundRoot;
      this.cachedCompoundMeshes.length = 0;
      compoundRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.name.startsWith('marker_')) return;
          const { mat, renderOrder } = this.classifyEnvironmentMesh(m);
          this.cachedCompoundMeshes.push({
            mesh: m,
            origMaterial: m.material,
            origRenderOrder: m.renderOrder,
            flirMaterial: mat,
            flirRenderOrder: renderOrder,
          });
        }
      });
    }
    for (let i = 0; i < this.cachedCompoundMeshes.length; i++) {
      const entry = this.cachedCompoundMeshes[i];
      entry.mesh.material = entry.flirMaterial;
      entry.mesh.renderOrder = entry.flirRenderOrder;
    }

    // 2. Suppress ALL map/death-drop pickups so loot NEVER glows in thermal mode
    if (pickups) {
      for (const p of pickups) {
        this.syncPickupThermal(p);
      }
    }

    // 3. Player rig -> cool friendly thermal profile
    this.applyHumanThermal(
      playerRig,
      this.matHumanHead,
      this.matHumanTorso,
      this.matHumanGear,
      this.matHumanLimb,
      this.matHumanCold
    );

    // 4. Enemy rigs -> Direct FLIR (renderOrder 2) + Through-Wall X-Ray Silhouettes (renderOrder 1, GreaterDepth)
    for (const u of enemies) {
      setSoldierLod(u.rig, false);
      const headM = makeFlirHumanMaterial(1.0);
      const torsoM = makeFlirHumanMaterial(0.95);
      const gearM = makeFlirHumanMaterial(0.76);
      const limbM = makeFlirHumanMaterial(0.68);
      const coldM = makeFlirHumanMaterial(0.40);
      const xrayMat = makeXraySilhouetteMaterial();

      const isDead = u.state === 'DEAD';
      const aliveStart = isDead ? 0.14 : 1.0;
      const mats = [headM, torsoM, gearM, limbM, coldM];
      for (const mt of mats) {
        mt.uniforms.uAlive.value = aliveStart;
        mt.uniforms.uTransition.value = this.transitionAlpha;
      }
      xrayMat.uniforms.uAlive.value = isDead ? 0.0 : 1.0;
      xrayMat.uniforms.uTransition.value = this.transitionAlpha;

      this.applyHumanThermal(u.rig, headM, torsoM, gearM, limbM, coldM);
      const xrayMeshes = isDead ? [] : this.attachEnemyXraySilhouette(u.rig, xrayMat);

      this.enemyThermalMats.set(u.id, {
        mats,
        xrayMat,
        xrayMeshes,
        coolTimer: isDead ? 1 : 0,
      });
    }
  }

  public update(delta: number, enemies: EnemyUnit[], playerPos?: THREE.Vector3) {
    if (!this.applied) return;
    this.elapsed += delta;

    if (this.targetActive) {
      if (this.transitionAlpha < 1) {
        this.transitionAlpha = Math.min(1, this.transitionAlpha + delta * 5.2);
      }
    } else {
      if (this.cachedScene && this.cachedSunLight && this.cachedHemiLight) {
        this.restoreNormal(
          this.cachedScene,
          this.cachedSunLight,
          this.cachedHemiLight,
          this.cachedSkyMat
        );
      } else {
        this.clearThermalCollections();
      }
      this.applied = false;
      this.transitionAlpha = 0;
      return;
    }

    this.applyAtmosphereTransition(this.transitionAlpha);

    for (const u of enemies) {
      const entry = this.enemyThermalMats.get(u.id);
      if (!entry) continue;
      entry.xrayMat.uniforms.uTime.value = this.elapsed;

      if (u.state === 'DEAD') {
        entry.coolTimer = Math.min(1, entry.coolTimer + delta * 0.7);
        const aliveVal = THREE.MathUtils.lerp(1.0, 0.14, entry.coolTimer);
        for (const mt of entry.mats) {
          mt.uniforms.uAlive.value = aliveVal;
        }
        // Dead enemies immediately lose their through-wall X-Ray thermal silhouette
        entry.xrayMat.uniforms.uAlive.value = 0;
        entry.xrayMat.uniforms.uRangeFade.value = 0;
        for (const xm of entry.xrayMeshes) {
          xm.visible = false;
        }
      } else {
        let rangeFade = 1.0;
        let withinRange = true;
        if (playerPos) {
          const dist = u.position.distanceTo(playerPos);
          if (dist > THERMAL_MAX_RANGE) {
            withinRange = false;
            rangeFade = 0;
          } else if (dist > THERMAL_MAX_RANGE - 12) {
            rangeFade = THREE.MathUtils.clamp((THERMAL_MAX_RANGE - dist) / 12, 0, 1);
          }
        }
        entry.xrayMat.uniforms.uAlive.value = withinRange ? 1.0 : 0.0;
        entry.xrayMat.uniforms.uRangeFade.value = rangeFade;
        for (const xm of entry.xrayMeshes) {
          xm.visible = withinRange;
        }
      }
    }
  }

  private restoreNormal(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    skyMat: THREE.ShaderMaterial | null
  ) {
    for (let i = 0; i < this.cachedCompoundMeshes.length; i++) {
      const entry = this.cachedCompoundMeshes[i];
      entry.mesh.material = entry.origMaterial;
      entry.mesh.renderOrder = entry.origRenderOrder;
    }
    for (const [obj, saved] of this.savedMeshes.entries()) {
      const m = obj as THREE.Mesh;
      m.material = saved.material;
      m.renderOrder = saved.renderOrder;
    }
    this.savedMeshes.clear();

    for (const savedP of this.savedPickups.values()) {
      savedP.pickup.ringMat.color.copy(savedP.ringColor);
      savedP.pickup.ringMat.opacity = savedP.ringOpacity;
      for (const ms of savedP.meshStates) {
        ms.mesh.material = ms.material;
        ms.mesh.renderOrder = ms.renderOrder;
      }
    }
    this.savedPickups.clear();

    for (const entry of this.enemyThermalMats.values()) {
      entry.mats.forEach((mt) => mt.dispose());
      entry.xrayMat.dispose();
      for (const xm of entry.xrayMeshes) {
        xm.parent?.remove(xm);
      }
    }
    this.enemyThermalMats.clear();

    if (this.savedBg && scene.background instanceof THREE.Color) {
      scene.background.copy(this.savedBg);
    }
    if (this.savedFogColor && scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(this.savedFogColor);
      scene.fog.density = this.savedFogDensity;
    }
    if (this.savedSky && skyMat) {
      skyMat.uniforms.topColor.value.copy(this.savedSky.top);
      skyMat.uniforms.midColor.value.copy(this.savedSky.mid);
      skyMat.uniforms.bottomColor.value.copy(this.savedSky.bottom);
    }
    sunLight.intensity = this.savedSunIntensity;
    hemiLight.intensity = this.savedHemiIntensity;
    scene.environmentIntensity = this.savedEnvIntensity;
  }

  public dispose() {
    this.clearThermalCollections();
    this.cachedCompoundMeshes.length = 0;
    this.cachedCompoundRoot = null;
    this.matTerrainCold.dispose();
    this.matConcreteCold.dispose();
    this.matAsphaltWarm.dispose();
    this.matMetalCool.dispose();
    this.matVehicleWarm.dispose();
    this.matHotMachinery.dispose();
    this.matFoliageIR.dispose();
    this.matLootSuppressed.dispose();
    this.matFenceIR?.dispose();
    this.matHumanHead.dispose();
    this.matHumanTorso.dispose();
    this.matHumanGear.dispose();
    this.matHumanLimb.dispose();
    this.matHumanCold.dispose();
  }
}
