import * as THREE from 'three';

export interface XRayMaterialUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uGlow: THREE.IUniform<number>;
  uScanY: THREE.IUniform<number>;
  uScanActive: THREE.IUniform<number>;
  uFlash: THREE.IUniform<number>;
  uGhostAge: THREE.IUniform<number>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uRimColor: THREE.IUniform<THREE.Color>;
}

const BONE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BONE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uGlow;
  uniform float uScanY;
  uniform float uScanActive;
  uniform float uFlash;
  uniform float uGhostAge;
  uniform vec3 uCoreColor;
  uniform vec3 uRimColor;

  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    float ndotv = abs(dot(N, V));

    // Radiographic cortical density: bright dense edges, translucent marrow core
    float fresnel = pow(1.0 - ndotv, 1.85);
    float cortex = smoothstep(0.15, 0.92, fresnel);

    // Subtle trabecular bone density modulation + radiographic pulse
    float trabecular = 0.92 + 0.08 * sin(vUv.y * 42.0 + vWorldPos.x * 8.0);
    float pulse = 0.92 + 0.08 * sin(uTime * 3.1 - vWorldPos.y * 2.0);

    // Sweeping horizontal X-ray scanner beam
    float scanDist = abs(vWorldPos.y - uScanY);
    float scanBand = exp(-scanDist * scanDist * 18.0) * uScanActive;
    float scanLine = exp(-scanDist * scanDist * 190.0) * uScanActive;

    // Color shifts slightly deeper icy-blue as ghost ages
    vec3 deepCore = mix(uCoreColor, vec3(0.02, 0.24, 0.58), uGhostAge * 0.75);
    vec3 brightRim = mix(uRimColor, vec3(0.22, 0.74, 0.98), uGhostAge * 0.6);
    vec3 hotWhite = vec3(0.92, 0.98, 1.0);

    vec3 col = mix(deepCore * 0.72, brightRim, cortex);
    col += hotWhite * pow(fresnel, 3.6) * 0.75 * (1.0 - uGhostAge * 0.65);
    col += vec3(0.55, 0.94, 1.0) * scanBand * 0.65 + hotWhite * scanLine * 0.95;
    col += hotWhite * uFlash * 0.85;
    col *= trabecular * pulse * uGlow;

    float alpha = (0.26 + 0.72 * cortex + scanBand * 0.25 + uFlash * 0.25) * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

export function createXRayBoneMaterial(isGhost = false): THREE.ShaderMaterial {
  const uniforms: XRayMaterialUniforms = {
    uTime: {value: 0},
    uOpacity: {value: isGhost ? 0.45 : 0.95},
    uGlow: {value: 1.25},
    uScanY: {value: 0},
    uScanActive: {value: isGhost ? 0.25 : 1.0},
    uFlash: {value: 0},
    uGhostAge: {value: isGhost ? 0.35 : 0},
    uCoreColor: {value: new THREE.Color('#075985')},
    uRimColor: {value: new THREE.Color('#67e8f9')},
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: BONE_VERTEX_SHADER,
    fragmentShader: BONE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createXRayJointMaterial(isGhost = false): THREE.ShaderMaterial {
  const mat = createXRayBoneMaterial(isGhost);
  mat.uniforms.uCoreColor.value = new THREE.Color('#0ea5e9');
  mat.uniforms.uRimColor.value = new THREE.Color('#e0f2fe');
  return mat;
}

export function createXRayTissueMaterial(isGhost = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uOpacity: {value: isGhost ? 0.2 : 0.52},
      uGlow: {value: 1.15},
      uScanY: {value: 0},
      uScanActive: {value: isGhost ? 0.2 : 1.0},
      uFlash: {value: 0},
      uGhostAge: {value: isGhost ? 0.4 : 0},
      uColor: {value: new THREE.Color('#38bdf8')},
    },
    vertexShader: BONE_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uGlow;
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uFlash;
      uniform float uGhostAge;
      uniform vec3 uColor;

      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = abs(dot(N, V));

        // Translucent blue glass body + crisp glowing outline
        float rim = pow(1.0 - ndotv, 2.75);
        float scanlines = 0.85 + 0.15 * sin(vWorldPos.y * 64.0 - uTime * 4.5);

        float scanDist = abs(vWorldPos.y - uScanY);
        float scanBoost = exp(-scanDist * scanDist * 28.0) * uScanActive;

        vec3 glassFill = vec3(0.03, 0.28, 0.58) * 0.35;
        vec3 outline = mix(uColor, vec3(0.75, 0.96, 1.0), rim * 0.65);

        vec3 col = (glassFill + outline * rim * 1.45 + vec3(0.4, 0.9, 1.0) * scanBoost * 0.55 + vec3(0.8, 0.97, 1.0) * uFlash * 0.5) * scanlines * uGlow;
        float alpha = (0.045 + rim * 0.62 + scanBoost * 0.16 + uFlash * 0.12) * (1.0 - uGhostAge * 0.55) * uOpacity;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createScanBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uOpacity: {value: 0.75},
      uColor: {value: new THREE.Color('#38bdf8')},
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float distY = abs(vUv.y - 0.5) * 2.0;
        float coreLine = exp(-distY * distY * 140.0);
        float halo = exp(-distY * distY * 8.0);
        float edgeFadeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float grid = 0.85 + 0.15 * sin(vUv.x * 120.0 + uTime * 3.0);

        vec3 col = uColor * halo * 0.7 + vec3(0.85, 0.98, 1.0) * coreLine * 1.35;
        float alpha = (halo * 0.28 + coreLine * 0.85) * edgeFadeX * grid * uOpacity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createEnergySphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uOpacity: {value: 0.9},
      uColor: {value: new THREE.Color('#38bdf8')},
    },
    vertexShader: BONE_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = abs(dot(N, V));
        float rim = pow(1.0 - ndotv, 2.1);

        float waves = 0.5 + 0.5 * sin(vWorldPos.x * 18.0 + uTime * 6.0) * cos(vWorldPos.y * 18.0 - uTime * 5.0);
        vec3 col = mix(uColor, vec3(0.88, 0.98, 1.0), rim * 0.8 + waves * 0.2);
        float alpha = (0.18 + rim * 0.8 + waves * 0.15) * uOpacity;
        gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}
