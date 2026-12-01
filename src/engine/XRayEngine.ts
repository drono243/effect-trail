import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import type {Landmark3D, StudioSettings, TrackedHand, TrackingFrameState} from '../types/studio';
import {
  createDynamicPalmMeshGeometry,
  createSharedXRayGeometries,
  type SharedXRayGeometries,
} from './xrayGeometry';
import {
  createEnergySphereMaterial,
  createScanBeamMaterial,
  createXRayBoneMaterial,
  createXRayJointMaterial,
  createXRayTissueMaterial,
} from './xrayShaders';

// Pre-allocated math scratch objects for zero-GC render loop
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _palmAxisY = new THREE.Vector3();
const _palmAxisX = new THREE.Vector3();
const _palmNormal = new THREE.Vector3();
const _carpalPos = new THREE.Vector3();
const _forearmTarget = new THREE.Vector3();

interface BoneDef {
  a: number;
  b: number;
  kind: 'metacarpal' | 'proximal' | 'middle' | 'distal';
  thickness: number;
  hasSleeve: boolean;
}

const BONE_DEFS: BoneDef[] = [
  // Thumb
  {a: 0, b: 1, kind: 'metacarpal', thickness: 1.05, hasSleeve: true},
  {a: 1, b: 2, kind: 'proximal', thickness: 1.02, hasSleeve: true},
  {a: 2, b: 3, kind: 'middle', thickness: 0.98, hasSleeve: true},
  {a: 3, b: 4, kind: 'distal', thickness: 0.95, hasSleeve: true},
  // Index
  {a: 0, b: 5, kind: 'metacarpal', thickness: 1.0, hasSleeve: false},
  {a: 5, b: 6, kind: 'proximal', thickness: 0.98, hasSleeve: true},
  {a: 6, b: 7, kind: 'middle', thickness: 0.92, hasSleeve: true},
  {a: 7, b: 8, kind: 'distal', thickness: 0.88, hasSleeve: true},
  // Middle
  {a: 0, b: 9, kind: 'metacarpal', thickness: 1.04, hasSleeve: false},
  {a: 9, b: 10, kind: 'proximal', thickness: 1.02, hasSleeve: true},
  {a: 10, b: 11, kind: 'middle', thickness: 0.95, hasSleeve: true},
  {a: 11, b: 12, kind: 'distal', thickness: 0.9, hasSleeve: true},
  // Ring
  {a: 0, b: 13, kind: 'metacarpal', thickness: 0.96, hasSleeve: false},
  {a: 13, b: 14, kind: 'proximal', thickness: 0.94, hasSleeve: true},
  {a: 14, b: 15, kind: 'middle', thickness: 0.88, hasSleeve: true},
  {a: 15, b: 16, kind: 'distal', thickness: 0.84, hasSleeve: true},
  // Pinky
  {a: 0, b: 17, kind: 'metacarpal', thickness: 0.9, hasSleeve: false},
  {a: 17, b: 18, kind: 'proximal', thickness: 0.84, hasSleeve: true},
  {a: 18, b: 19, kind: 'middle', thickness: 0.78, hasSleeve: true},
  {a: 19, b: 20, kind: 'distal', thickness: 0.74, hasSleeve: true},
];

const JOINT_INDICES = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19];

const CARPAL_OFFSETS: [number, number, number, number][] = [
  [-0.22, -0.05, 0.02, 0.14],
  [-0.08, -0.06, -0.02, 0.15],
  [0.08, -0.05, -0.02, 0.15],
  [0.22, -0.03, 0.02, 0.13],
  [-0.18, 0.11, 0.01, 0.13],
  [-0.04, 0.12, -0.01, 0.14],
  [0.11, 0.12, -0.01, 0.13],
  [0.23, 0.1, 0.02, 0.12],
];

class HandSkeletonRig {
  public readonly group = new THREE.Group();
  public readonly boneMat: THREE.ShaderMaterial;
  public readonly jointMat: THREE.ShaderMaterial;
  public readonly tissueMat: THREE.ShaderMaterial;

  private boneMeshes: THREE.Mesh[] = [];
  private sleeveMeshes: (THREE.Mesh | null)[] = [];
  private jointMeshes: THREE.Mesh[] = [];
  private carpalMeshes: THREE.Mesh[] = [];
  private radiusMesh: THREE.Mesh;
  private ulnaMesh: THREE.Mesh;
  private palmMesh: THREE.Mesh;
  private palmGeo: THREE.BufferGeometry;
  private worldPts: THREE.Vector3[] = Array.from({length: 21}, () => new THREE.Vector3());

  constructor(geos: SharedXRayGeometries, isGhost: boolean) {
    this.boneMat = createXRayBoneMaterial(isGhost);
    this.jointMat = createXRayJointMaterial(isGhost);
    this.tissueMat = createXRayTissueMaterial(isGhost);

    for (const def of BONE_DEFS) {
      const geo = geos[def.kind];
      const mesh = new THREE.Mesh(geo, this.boneMat);
      mesh.frustumCulled = false;
      this.boneMeshes.push(mesh);
      this.group.add(mesh);

      if (def.hasSleeve) {
        const sGeo = def.kind === 'distal' ? geos.sleeveTip : geos.sleeveSegment;
        const sleeve = new THREE.Mesh(sGeo, this.tissueMat);
        sleeve.frustumCulled = false;
        this.sleeveMeshes.push(sleeve);
        this.group.add(sleeve);
      } else {
        this.sleeveMeshes.push(null);
      }
    }

    for (let i = 0; i < JOINT_INDICES.length; i++) {
      const jMesh = new THREE.Mesh(geos.joint, this.jointMat);
      jMesh.frustumCulled = false;
      this.jointMeshes.push(jMesh);
      this.group.add(jMesh);
    }

    for (let i = 0; i < CARPAL_OFFSETS.length; i++) {
      const cMesh = new THREE.Mesh(geos.carpal, this.boneMat);
      cMesh.frustumCulled = false;
      this.carpalMeshes.push(cMesh);
      this.group.add(cMesh);
    }

    this.radiusMesh = new THREE.Mesh(geos.forearm, this.boneMat);
    this.radiusMesh.frustumCulled = false;
    this.ulnaMesh = new THREE.Mesh(geos.forearm, this.boneMat);
    this.ulnaMesh.frustumCulled = false;
    this.group.add(this.radiusMesh, this.ulnaMesh);

    this.palmGeo = createDynamicPalmMeshGeometry();
    this.palmMesh = new THREE.Mesh(this.palmGeo, this.tissueMat);
    this.palmMesh.frustumCulled = false;
    this.group.add(this.palmMesh);

    this.group.visible = false;
  }

  public updateFromLandmarks(
    landmarks: Landmark3D[],
    visibleWidth: number,
    visibleHeight: number,
    scaleMultiplier: number,
    zOffset = 0,
  ): void {
    const wristZ = landmarks[0].z;
    for (let i = 0; i < 21; i++) {
      const lm = landmarks[i];
      this.worldPts[i].set(
        (lm.x - 0.5) * visibleWidth,
        -(lm.y - 0.5) * visibleHeight,
        -(lm.z - wristZ) * visibleWidth * 0.72 + zOffset,
      );
    }

    const palmLen = this.worldPts[0].distanceTo(this.worldPts[9]);
    const baseThick = Math.max(0.18, palmLen * 0.36) * scaleMultiplier;

    // 1. Align all 20 bones + finger soft-tissue sleeves
    for (let i = 0; i < BONE_DEFS.length; i++) {
      const def = BONE_DEFS[i];
      const pA = this.worldPts[def.a];
      const pB = this.worldPts[def.b];

      _dir.subVectors(pB, pA);
      const len = _dir.length();
      const mesh = this.boneMeshes[i];

      if (len < 0.001) {
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      _dir.divideScalar(len);
      _quat.setFromUnitVectors(_up, _dir);

      const radiusScale = baseThick * def.thickness;
      mesh.position.copy(pA);
      mesh.quaternion.copy(_quat);
      mesh.scale.set(radiusScale, len, radiusScale);

      const sleeve = this.sleeveMeshes[i];
      if (sleeve) {
        sleeve.visible = true;
        sleeve.position.copy(pA);
        sleeve.quaternion.copy(_quat);
        sleeve.scale.set(radiusScale * 1.18, len, radiusScale * 1.18);
      }
    }

    // 2. Align articular joint capsules
    for (let i = 0; i < JOINT_INDICES.length; i++) {
      const lmIdx = JOINT_INDICES[i];
      const jMesh = this.jointMeshes[i];
      const isMcp = lmIdx === 5 || lmIdx === 9 || lmIdx === 13 || lmIdx === 17 || lmIdx === 2;
      const r = baseThick * (isMcp ? 0.25 : 0.19);
      jMesh.position.copy(this.worldPts[lmIdx]);
      jMesh.scale.setScalar(r);
    }

    // 3. Palm orthonormal basis for wrist carpals & radius/ulna forearm bones
    _palmAxisY.subVectors(this.worldPts[9], this.worldPts[0]).normalize();
    _palmAxisX.subVectors(this.worldPts[5], this.worldPts[17]).normalize();
    _palmNormal.crossVectors(_palmAxisX, _palmAxisY).normalize();
    // Ensure orthogonal X
    _palmAxisX.crossVectors(_palmAxisY, _palmNormal).normalize();

    const wrist = this.worldPts[0];
    for (let i = 0; i < CARPAL_OFFSETS.length; i++) {
      const [ox, oy, oz, rad] = CARPAL_OFFSETS[i];
      _carpalPos
        .copy(wrist)
        .addScaledVector(_palmAxisX, ox * palmLen * 0.55)
        .addScaledVector(_palmAxisY, oy * palmLen * 0.55)
        .addScaledVector(_palmNormal, oz * palmLen * 0.55);

      const cMesh = this.carpalMeshes[i];
      cMesh.position.copy(_carpalPos);
      cMesh.scale.setScalar(rad * palmLen * 0.48 * scaleMultiplier);
      cMesh.quaternion.setFromUnitVectors(_up, _palmAxisY);
    }

    // Distal Radius (thumb side) & Ulna (pinky side) forearm bone stubs
    const forearmLen = palmLen * 0.65;
    _vA.copy(wrist).addScaledVector(_palmAxisX, palmLen * 0.16).addScaledVector(_palmAxisY, -forearmLen);
    _forearmTarget.copy(wrist).addScaledVector(_palmAxisX, palmLen * 0.14);
    _dir.subVectors(_forearmTarget, _vA).normalize();
    _quat.setFromUnitVectors(_up, _dir);
    this.radiusMesh.position.copy(_vA);
    this.radiusMesh.quaternion.copy(_quat);
    this.radiusMesh.scale.set(baseThick * 1.15, forearmLen, baseThick * 1.15);

    _vB.copy(wrist).addScaledVector(_palmAxisX, -palmLen * 0.16).addScaledVector(_palmAxisY, -forearmLen);
    _forearmTarget.copy(wrist).addScaledVector(_palmAxisX, -palmLen * 0.14);
    _dir.subVectors(_forearmTarget, _vB).normalize();
    _quat.setFromUnitVectors(_up, _dir);
    this.ulnaMesh.position.copy(_vB);
    this.ulnaMesh.quaternion.copy(_quat);
    this.ulnaMesh.scale.set(baseThick * 0.95, forearmLen, baseThick * 0.95);

    // 4. Update dynamic palm holographic silhouette mesh
    const posAttr = this.palmGeo.attributes.position as THREE.BufferAttribute;
    const thickness = palmLen * 0.085;
    const perimIndices = [0, 1, 2, 5, 9, 13, 17];
    // Center point
    _vA.set(0, 0, 0);
    for (const idx of perimIndices) _vA.add(this.worldPts[idx]);
    _vA.divideScalar(perimIndices.length);

    posAttr.setXYZ(
      0,
      _vA.x + _palmNormal.x * thickness,
      _vA.y + _palmNormal.y * thickness,
      _vA.z + _palmNormal.z * thickness,
    );
    posAttr.setXYZ(
      9,
      _vA.x - _palmNormal.x * thickness,
      _vA.y - _palmNormal.y * thickness,
      _vA.z - _palmNormal.z * thickness,
    );

    for (let i = 0; i < perimIndices.length; i++) {
      const p = this.worldPts[perimIndices[i]];
      // Slightly expand outward from palm center for clean soft-tissue silhouette
      _dir.subVectors(p, _vA).multiplyScalar(1.1);
      const px = _vA.x + _dir.x;
      const py = _vA.y + _dir.y;
      const pz = _vA.z + _dir.z;
      posAttr.setXYZ(1 + i, px + _palmNormal.x * thickness * 0.85, py + _palmNormal.y * thickness * 0.85, pz + _palmNormal.z * thickness * 0.85);
      posAttr.setXYZ(10 + i, px - _palmNormal.x * thickness * 0.85, py - _palmNormal.y * thickness * 0.85, pz - _palmNormal.z * thickness * 0.85);
    }
    posAttr.needsUpdate = true;
    this.palmGeo.computeVertexNormals();
  }

  public setUniforms(
    time: number,
    opacity: number,
    glow: number,
    scanY: number,
    scanActive: number,
    flash: number,
    ghostAge: number,
  ): void {
    const mats = [this.boneMat, this.jointMat, this.tissueMat];
    for (const m of mats) {
      m.uniforms.uTime.value = time;
      m.uniforms.uGlow.value = glow;
      m.uniforms.uScanY.value = scanY;
      m.uniforms.uScanActive.value = scanActive;
      m.uniforms.uFlash.value = flash;
      m.uniforms.uGhostAge.value = ghostAge;
    }
    this.boneMat.uniforms.uOpacity.value = opacity;
    this.jointMat.uniforms.uOpacity.value = opacity;
    this.tissueMat.uniforms.uOpacity.value = opacity * 0.55;
  }

  public dispose(): void {
    this.palmGeo.dispose();
    this.boneMat.dispose();
    this.jointMat.dispose();
    this.tissueMat.dispose();
  }
}

interface GhostSlot {
  active: boolean;
  rig: HandSkeletonRig;
  landmarks: Landmark3D[];
  age: number;
  maxAge: number;
  scale: number;
  zDrift: number;
}

interface EnergyOrbRig {
  group: THREE.Group;
  core: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

const MAX_GHOST_SLOTS = 36;

export class XRayEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl: boolean;
  private contextLost = false;

  private geos: SharedXRayGeometries;
  private liveRigs: HandSkeletonRig[] = [];
  private ghostSlots: GhostSlot[] = [];
  private ghostCursor = 0;

  private scanBeamMesh: THREE.Mesh;
  private scanBeamMat: THREE.ShaderMaterial;
  private fistOrbs: EnergyOrbRig[] = [];
  private pinchOrbs: EnergyOrbRig[] = [];
  private combinedFieldOrb: EnergyOrbRig;

  private lastSampledPos: Map<string, {x: number; y: number; timeMs: number; landmarks: Landmark3D[]}> =
    new Map();
  private flashTimers: Map<string, number> = new Map();
  private prevGestures: Map<string, string> = new Map();

  private width = 1280;
  private height = 720;
  private visibleWidth = 10;
  private visibleHeight = 6;
  private simTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    // Probe WebGL2 renderer string for software WebGL guard
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    this.camera.position.set(0, 0, 8.5);
    this.camera.lookAt(0, 0, 0);

    // Subtle warm/cool radiographic lighting rig
    const hemi = new THREE.HemisphereLight('#7dd3fc', '#082f49', 0.8);
    const key = new THREE.DirectionalLight('#e0f2fe', 1.1);
    key.position.set(2, 4, 6);
    this.scene.add(hemi, key);

    this.geos = createSharedXRayGeometries();

    // 2 live articulated 3D hands
    for (let i = 0; i < 2; i++) {
      const rig = new HandSkeletonRig(this.geos, false);
      this.liveRigs.push(rig);
      this.scene.add(rig.group);
    }

    // 36 pre-allocated 3D ghost trail skeletons
    for (let i = 0; i < MAX_GHOST_SLOTS; i++) {
      const rig = new HandSkeletonRig(this.geos, true);
      this.scene.add(rig.group);
      this.ghostSlots.push({
        active: false,
        rig,
        landmarks: [],
        age: 0,
        maxAge: 6,
        scale: 1,
        zDrift: 0,
      });
    }

    // Travelling blue radiographic scanning beam
    this.scanBeamMat = createScanBeamMaterial();
    this.scanBeamMesh = new THREE.Mesh(this.geos.scanPlane, this.scanBeamMat);
    this.scanBeamMesh.position.set(0, 0, 0.35);
    this.scanBeamMesh.visible = false;
    this.scene.add(this.scanBeamMesh);

    // Fist compression spheres (1 per hand)
    for (let i = 0; i < 2; i++) {
      const orb = this.createEnergyOrb(0.42, '#38bdf8');
      this.fistOrbs.push(orb);
      this.scene.add(orb.group);
    }

    // Pinch energy point orbs (1 per hand)
    for (let i = 0; i < 2; i++) {
      const orb = this.createEnergyOrb(0.16, '#a5f3fc');
      this.pinchOrbs.push(orb);
      this.scene.add(orb.group);
    }

    // Combined 2-hand X-ray energy field
    this.combinedFieldOrb = this.createEnergyOrb(0.85, '#22d3ee');
    this.scene.add(this.combinedFieldOrb.group);

    // Post-processing UnrealBloomPass on GPU devices
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.72,
        0.55,
        0.18,
      );
      this.composer.addPass(this.bloomPass);
    }

    this.resize(window.innerWidth, window.innerHeight);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private createEnergyOrb(baseRadius: number, colorHex: string): EnergyOrbRig {
    const group = new THREE.Group();
    const mat = createEnergySphereMaterial();
    mat.uniforms.uColor.value = new THREE.Color(colorHex);

    const core = new THREE.Mesh(this.geos.sphere, mat);
    core.scale.setScalar(baseRadius);

    const ringA = new THREE.Mesh(this.geos.ring, mat);
    ringA.scale.setScalar(baseRadius * 1.45);
    ringA.rotation.x = Math.PI * 0.35;

    const ringB = new THREE.Mesh(this.geos.ring, mat);
    ringB.scale.setScalar(baseRadius * 1.75);
    ringB.rotation.y = Math.PI * 0.42;

    group.add(core, ringA, ringB);
    group.visible = false;
    return {group, core, ringA, ringB, mat};
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
  };

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.visibleHeight =
      2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.visibleWidth = this.visibleHeight * this.camera.aspect;

    this.renderer.setSize(this.width, this.height);
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(this.width, this.height);
    }
    this.scanBeamMesh.scale.set(this.visibleWidth / 12, 1, 1);
  }

  public clear(): void {
    for (const slot of this.ghostSlots) {
      slot.active = false;
      slot.rig.group.visible = false;
    }
    this.lastSampledPos.clear();
  }

  private spawnGhost(landmarks: Landmark3D[], maxAge: number, scale: number): void {
    const slot = this.ghostSlots[this.ghostCursor];
    this.ghostCursor = (this.ghostCursor + 1) % MAX_GHOST_SLOTS;

    slot.active = true;
    slot.landmarks = landmarks.map((p) => ({x: p.x, y: p.y, z: p.z}));
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.scale = scale;
    slot.zDrift = -0.18 - Math.random() * 0.14;
    slot.rig.group.visible = true;
  }

  private toWorld(nx: number, ny: number, z = 0): THREE.Vector3 {
    return new THREE.Vector3(
      (nx - 0.5) * this.visibleWidth,
      -(ny - 0.5) * this.visibleHeight,
      z,
    );
  }

  public stepAndRender(
    dtSec: number,
    nowMs: number,
    tracking: TrackingFrameState,
    settings: StudioSettings,
    isPaused: boolean,
  ): void {
    if (this.contextLost) return;

    const simDt = isPaused ? 0 : Math.min(dtSec, 0.05) * settings.animationSpeed;
    this.simTime += simDt;

    // 5-10s ghost trail duration (honoring user's trailDuration slider)
    const ghostLifetime = Math.max(5.0, Math.min(10.0, settings.trailDuration));
    const glow = settings.glowIntensity;
    const boneScale = 0.85 + settings.particleSize * 0.25;

    // Sweeping vertical X-ray scanning beam
    const hasHands = tracking.hands.length > 0;
    const scanY = Math.sin(this.simTime * 1.45) * (this.visibleHeight * 0.42);
    this.scanBeamMesh.visible = hasHands;
    this.scanBeamMesh.position.y = scanY;
    this.scanBeamMat.uniforms.uTime.value = this.simTime;
    this.scanBeamMat.uniforms.uOpacity.value = hasHands ? 0.65 * Math.min(1.5, glow) : 0;

    // Reset orb visibility
    this.fistOrbs.forEach((o) => (o.group.visible = false));
    this.pinchOrbs.forEach((o) => (o.group.visible = false));
    this.combinedFieldOrb.group.visible = false;

    // Update live 3D hand rigs & sample ghost trails
    for (let i = 0; i < 2; i++) {
      const rig = this.liveRigs[i];
      const hand: TrackedHand | undefined = tracking.hands[i];
      if (!hand) {
        rig.group.visible = false;
        continue;
      }

      // Open palm flash trigger
      const prevGest = this.prevGestures.get(hand.id) ?? 'none';
      if (hand.gesture === 'open_palm' && prevGest !== 'open_palm') {
        this.flashTimers.set(hand.id, 1.0);
      }
      this.prevGestures.set(hand.id, hand.gesture);

      let flashVal = this.flashTimers.get(hand.id) ?? 0;
      if (!isPaused && flashVal > 0) {
        flashVal = Math.max(0, flashVal - simDt * 2.4);
        this.flashTimers.set(hand.id, flashVal);
      }

      rig.group.visible = true;
      rig.updateFromLandmarks(hand.landmarks, this.visibleWidth, this.visibleHeight, boneScale, 0);

      // Dim live skeleton slightly if occluded fallback or fist compressed
      const liveOpacity = hand.isOccludedFallback ? 0.55 : hand.gesture === 'open_palm' ? 1.0 : 0.92;
      rig.setUniforms(this.simTime, liveOpacity, glow, scanY, 1.0, flashVal, 0);

      // Sample ghost trail poses when moving
      if (!isPaused) {
        const last = this.lastSampledPos.get(hand.id);
        const dist = last
          ? Math.hypot(hand.palmCenter.x - last.x, hand.palmCenter.y - last.y)
          : 99;
        const dtSample = last ? nowMs - last.timeMs : 999;
        const speedFactor = hand.palmVelocity.speed * settings.movementSensitivity;
        const minDist = speedFactor > 0.45 ? 0.015 : 0.026;
        const minMs = speedFactor > 0.45 ? 24 : 75;

        if (dist > minDist && dtSample > minMs) {
          // Interpolate intermediate ghost pose on fast sweeps for dense dramatic trails
          if (last && dist > 0.055) {
            const midLandmarks: Landmark3D[] = hand.landmarks.map((lm, idx) => ({
              x: (lm.x + last.landmarks[idx].x) * 0.5,
              y: (lm.y + last.landmarks[idx].y) * 0.5,
              z: (lm.z + last.landmarks[idx].z) * 0.5,
            }));
            this.spawnGhost(midLandmarks, ghostLifetime, boneScale);
          }
          this.spawnGhost(hand.landmarks, ghostLifetime, boneScale);
          this.lastSampledPos.set(hand.id, {
            x: hand.palmCenter.x,
            y: hand.palmCenter.y,
            timeMs: nowMs,
            landmarks: hand.landmarks.map((p) => ({x: p.x, y: p.y, z: p.z})),
          });
        }
      }

      // Closed fist -> compressed X-ray glowing sphere
      if (hand.gesture === 'closed_fist' && this.fistOrbs[i]) {
        const orb = this.fistOrbs[i];
        const pos = this.toWorld(hand.palmCenter.x, hand.palmCenter.y, 0.15);
        orb.group.visible = true;
        orb.group.position.copy(pos);
        const pulse = 1 + 0.14 * Math.sin(this.simTime * 7.5);
        orb.group.scale.setScalar(pulse * settings.particleSize);
        orb.ringA.rotation.z += simDt * 2.8;
        orb.ringB.rotation.x += simDt * 2.2;
        orb.mat.uniforms.uTime.value = this.simTime;
        orb.mat.uniforms.uOpacity.value = 0.92 * Math.min(1.3, glow);
      }

      // Pinch -> concentrated energy point between thumb & index
      if (hand.gesture === 'pinch' && hand.pinchPoint && this.pinchOrbs[i]) {
        const orb = this.pinchOrbs[i];
        const pos = this.toWorld(hand.pinchPoint.x, hand.pinchPoint.y, 0.2);
        orb.group.visible = true;
        orb.group.position.copy(pos);
        const pulse = 1 + 0.2 * Math.sin(this.simTime * 11.0);
        orb.group.scale.setScalar(pulse * settings.particleSize);
        orb.ringA.rotation.y += simDt * 4.2;
        orb.ringB.rotation.z -= simDt * 3.6;
        orb.mat.uniforms.uTime.value = this.simTime;
        orb.mat.uniforms.uOpacity.value = 0.98 * Math.min(1.4, glow);
      }
    }

    // Two hands together -> large combined X-ray energy field
    if (
      tracking.hands.length >= 2 &&
      tracking.twoHandInteraction === 'hands_together' &&
      tracking.interHandMidpoint
    ) {
      const mid = this.toWorld(tracking.interHandMidpoint.x, tracking.interHandMidpoint.y, 0.22);
      this.combinedFieldOrb.group.visible = true;
      this.combinedFieldOrb.group.position.copy(mid);
      const pulse = 1 + 0.12 * Math.sin(this.simTime * 5.2);
      this.combinedFieldOrb.group.scale.setScalar(pulse * settings.particleSize);
      this.combinedFieldOrb.ringA.rotation.y += simDt * 1.9;
      this.combinedFieldOrb.ringB.rotation.x -= simDt * 1.6;
      this.combinedFieldOrb.mat.uniforms.uTime.value = this.simTime;
      this.combinedFieldOrb.mat.uniforms.uOpacity.value = 0.85 * Math.min(1.4, glow);
    }

    // Update all active 3D ghost trail skeletons
    for (const slot of this.ghostSlots) {
      if (!slot.active) continue;
      if (!isPaused) {
        slot.age += simDt;
        if (slot.age >= slot.maxAge) {
          slot.active = false;
          slot.rig.group.visible = false;
          continue;
        }
      }

      const ageNorm = slot.age / slot.maxAge;
      const fade = Math.pow(Math.max(0, 1 - ageNorm), 1.45);
      slot.rig.updateFromLandmarks(
        slot.landmarks,
        this.visibleWidth,
        this.visibleHeight,
        slot.scale * (1 - ageNorm * 0.08),
        slot.zDrift * ageNorm,
      );
      slot.rig.setUniforms(
        this.simTime,
        0.58 * fade,
        glow * 0.9,
        scanY,
        0.35,
        0,
        ageNorm,
      );
    }

    if (this.bloomPass) {
      this.bloomPass.strength = 0.52 + settings.glowIntensity * 0.28;
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.liveRigs.forEach((r) => r.dispose());
    this.ghostSlots.forEach((s) => s.rig.dispose());
    this.fistOrbs.forEach((o) => o.mat.dispose());
    this.pinchOrbs.forEach((o) => o.mat.dispose());
    this.combinedFieldOrb.mat.dispose();
    this.scanBeamMat.dispose();
    this.geos.dispose();

    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
