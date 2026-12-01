import * as THREE from 'three';

/**
 * Generates an anatomical bone LatheGeometry aligned along +Y from 0.0 (proximal) to 1.0 (distal).
 * Features flared proximal/distal condyles (epiphyses) and a sculpted waisted diaphysis shaft.
 */
export function createAnatomicalBoneGeometry(
  shaftRadius: number,
  proximalFlare: number,
  distalFlare: number,
  isDistalTip = false,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];

  if (isDistalTip) {
    // Distal phalanx ending in an anatomical spade-like ungual tuberosity
    const profile: [number, number][] = [
      [0.0, 0.0],
      [proximalFlare * 0.85, 0.04],
      [proximalFlare * 1.08, 0.14],
      [shaftRadius * 1.02, 0.3],
      [shaftRadius * 0.82, 0.56],
      [shaftRadius * 0.78, 0.76],
      [distalFlare * 0.96, 0.89],
      [distalFlare * 0.72, 0.96],
      [0.0, 1.0],
    ];
    for (const [r, y] of profile) pts.push(new THREE.Vector2(r, y));
  } else {
    const profile: [number, number][] = [
      [0.0, 0.0],
      [proximalFlare * 0.78, 0.03],
      [proximalFlare * 1.12, 0.12],
      [proximalFlare * 0.92, 0.22],
      [shaftRadius * 0.84, 0.38],
      [shaftRadius * 0.76, 0.5],
      [shaftRadius * 0.86, 0.64],
      [distalFlare * 0.95, 0.78],
      [distalFlare * 1.14, 0.88],
      [distalFlare * 0.78, 0.96],
      [0.0, 1.0],
    ];
    for (const [r, y] of profile) pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a tapered translucent tissue/skin sleeve around each finger segment (0..1 on +Y).
 */
export function createTissueSleeveGeometry(
  baseRadius: number,
  tipRadius: number,
  cappedTip = false,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(baseRadius * 0.88, 0.0),
    new THREE.Vector2(baseRadius * 1.04, 0.18),
    new THREE.Vector2((baseRadius + tipRadius) * 0.5, 0.55),
    new THREE.Vector2(tipRadius * 0.96, 0.88),
    new THREE.Vector2(cappedTip ? tipRadius * 0.55 : tipRadius * 0.85, 0.97),
  ];
  if (cappedTip) {
    pts.push(new THREE.Vector2(0.0, 1.0));
  }
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic multi-lobed articular condyle / knuckle joint capsule.
 */
export function createJointCapsuleGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 10);
  // Slightly wider medio-laterally like real human condyles
  geo.scale(1.18, 0.92, 0.95);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an irregular organic wrist carpal bone nodule.
 */
export function createCarpalGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wobble = 1.0 + 0.14 * Math.sin(x * 19.0 + y * 13.0) * Math.cos(z * 17.0);
    pos.setXYZ(i, x * wobble * 1.15, y * wobble * 0.88, z * wobble * 0.78);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a dynamic palm soft-tissue envelope BufferGeometry updated from hand landmarks
 * (0: wrist, 1: thumb CMC, 2: thumb MCP, 5: index MCP, 9: middle MCP, 13: ring MCP, 17: pinky MCP).
 */
export function createDynamicPalmMeshGeometry(): THREE.BufferGeometry {
  // 8 perimeter vertices + 1 center vertex (front & back faces for volumetric depth)
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array(18 * 3); // 9 front + 9 back
  // Triangle fan indices for front, back, and perimeter rim
  const indices: number[] = [];

  // Perimeter indices 1..7 around center 0 (front)
  for (let i = 1; i <= 7; i++) {
    const next = i === 7 ? 1 : i + 1;
    indices.push(0, i, next);
  }
  // Back face centered at 9, perimeter 10..16
  for (let i = 1; i <= 7; i++) {
    const next = i === 7 ? 1 : i + 1;
    indices.push(9, 9 + next, 9 + i);
  }
  // Perimeter thickness stitch
  for (let i = 1; i <= 7; i++) {
    const next = i === 7 ? 1 : i + 1;
    indices.push(i, 9 + i, next);
    indices.push(next, 9 + i, 9 + next);
  }

  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  return geo;
}

export interface SharedXRayGeometries {
  metacarpal: THREE.BufferGeometry;
  proximal: THREE.BufferGeometry;
  middle: THREE.BufferGeometry;
  distal: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  joint: THREE.BufferGeometry;
  carpal: THREE.BufferGeometry;
  sleeveSegment: THREE.BufferGeometry;
  sleeveTip: THREE.BufferGeometry;
  sphere: THREE.BufferGeometry;
  ring: THREE.BufferGeometry;
  scanPlane: THREE.BufferGeometry;
  dispose: () => void;
}

export function createSharedXRayGeometries(): SharedXRayGeometries {
  const metacarpal = createAnatomicalBoneGeometry(0.145, 0.22, 0.23, false);
  const proximal = createAnatomicalBoneGeometry(0.135, 0.21, 0.2, false);
  const middle = createAnatomicalBoneGeometry(0.12, 0.19, 0.18, false);
  const distal = createAnatomicalBoneGeometry(0.105, 0.17, 0.15, true);
  const forearm = createAnatomicalBoneGeometry(0.18, 0.24, 0.26, false);
  const joint = createJointCapsuleGeometry(1.0);
  const carpal = createCarpalGeometry(1.0);
  const sleeveSegment = createTissueSleeveGeometry(0.24, 0.22, false);
  const sleeveTip = createTissueSleeveGeometry(0.22, 0.18, true);
  const sphere = new THREE.SphereGeometry(1, 28, 24);
  const ring = new THREE.TorusGeometry(1, 0.028, 10, 48);
  const scanPlane = new THREE.PlaneGeometry(16, 1.35, 1, 1);

  return {
    metacarpal,
    proximal,
    middle,
    distal,
    forearm,
    joint,
    carpal,
    sleeveSegment,
    sleeveTip,
    sphere,
    ring,
    scanPlane,
    dispose: () => {
      metacarpal.dispose();
      proximal.dispose();
      middle.dispose();
      distal.dispose();
      forearm.dispose();
      joint.dispose();
      carpal.dispose();
      sleeveSegment.dispose();
      sleeveTip.dispose();
      sphere.dispose();
      ring.dispose();
      scanPlane.dispose();
    },
  };
}
