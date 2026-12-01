export type PresetId =
  | 'xray_vision'
  | 'galaxy'
  | 'neon_flow'
  | 'fire_energy'
  | 'magic_dust'
  | 'aurora'
  | 'liquid_light'
  | 'plasma'
  | 'rainbow';

export type GestureType =
  | 'open_palm'
  | 'closed_fist'
  | 'pinch'
  | 'peace'
  | 'fast_move'
  | 'none';

export type TwoHandInteraction = 'hands_apart' | 'hands_together' | 'none';

export interface Landmark3D {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  id: string;
  handedness: 'Left' | 'Right';
  landmarks: Landmark3D[];
  palmCenter: {x: number; y: number};
  palmVelocity: {vx: number; vy: number; speed: number};
  palmScale: number;
  orientationRad: number;
  fingerSpread: number;
  fingerSpreadRate: number;
  fingertips: {
    index: number;
    name: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
    x: number;
    y: number;
    vx: number;
    vy: number;
    speed: number;
  }[];
  gesture: GestureType;
  previousGesture: GestureType;
  pinchPoint: {x: number; y: number} | null;
  pinchStrength: number;
  confidence: number;
  isOccludedFallback: boolean;
}

export interface TrackingFrameState {
  hands: TrackedHand[];
  twoHandInteraction: TwoHandInteraction;
  interHandDistance: number | null;
  interHandMidpoint: {x: number; y: number} | null;
  fps: number;
  timestamp: number;
}

export interface StudioSettings {
  presetId: PresetId;
  particleSize: number; // 0.4 - 2.5
  particleDensity: number; // 0.3 - 2.0
  trailDuration: number; // 2.0 - 10.0 seconds
  glowIntensity: number; // 0.2 - 2.0
  movementSensitivity: number; // 0.3 - 2.5
  trackingSmoothing: number; // 0.0 - 0.95
  emissionRate: number; // 0.2 - 2.5
  animationSpeed: number; // 0.3 - 2.2
  bgColor: string;
  trackingConfidence: number; // 0.3 - 0.9
  maxHands: 1 | 2;
  showWebcam: boolean;
  showSkeleton: boolean;
}

export interface VisualPreset {
  id: PresetId;
  name: string;
  subtitle: string;
  accentHex: string;
  palette: [number, number, number][]; // RGB tuples 0-255
  fingerPalette?: [number, number, number][]; // Optional per-fingertip RGB
  ribbonAlpha: number;
  ribbonWidth: number;
  ribbonLayers: number;
  particleShape: 'orb' | 'star' | 'spark' | 'smoke' | 'bolt';
  drag: number; // velocity damping per second
  turbulence: number;
  swirlForce: number;
  buoyancy: number; // negative = rises upward
  trailFadePower: number;
  lightningArcs: boolean;
  curtainWave: boolean;
}

export interface AiChoreographyResult {
  presetId: PresetId;
  particleSize: number;
  particleDensity: number;
  trailDuration: number;
  glowIntensity: number;
  animationSpeed: number;
  bgColor: string;
  choreographyNote: string;
  latencyMs?: number;
  model?: string;
}

export interface VideoAnalysisResult {
  summary: string;
  dominantMotion: string;
  visualMood: string;
  keyMoments: {timestamp: string; observation: string}[];
  recommendations: string[];
  model?: string;
}
