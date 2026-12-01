import type {GestureType, Landmark3D, TwoHandInteraction} from '../types/studio';

function dist2D(a: {x: number; y: number}, b: {x: number; y: number}): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Checks if a non-thumb finger is extended using tip-to-wrist vs pip-to-wrist ratio
 * combined with joint vector alignment (scale- and orientation-invariant).
 */
function isFingerExtended(
  landmarks: Landmark3D[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  const tipToWrist = dist2D(tip, wrist);
  const pipToWrist = dist2D(pip, wrist);
  const mcpToWrist = dist2D(mcp, wrist);

  // Vector alignment check from mcp->pip and pip->tip
  const v1x = pip.x - mcp.x;
  const v1y = pip.y - mcp.y;
  const v2x = tip.x - pip.x;
  const v2y = tip.y - pip.y;
  const len1 = Math.hypot(v1x, v1y) || 1e-5;
  const len2 = Math.hypot(v2x, v2y) || 1e-5;
  const cosAngle = (v1x * v2x + v1y * v2y) / (len1 * len2);

  return tipToWrist > pipToWrist * 1.07 && tipToWrist > mcpToWrist * 1.25 && cosAngle > 0.35;
}

function isFingerCurled(
  landmarks: Landmark3D[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  palmCenter: {x: number; y: number},
  palmScale: number,
): boolean {
  const wrist = landmarks[0];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];
  const tipToWrist = dist2D(tip, wrist);
  const pipToWrist = dist2D(pip, wrist);
  const tipToPalm = dist2D(tip, palmCenter);

  return tipToWrist < pipToWrist * 1.08 || tipToPalm < palmScale * 0.72;
}

function isThumbExtended(landmarks: Landmark3D[], palmScale: number): boolean {
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];

  const tipToPinkyMcp = dist2D(thumbTip, pinkyMcp);
  const ipToPinkyMcp = dist2D(thumbIp, pinkyMcp);
  const tipToIndexMcp = dist2D(thumbTip, indexMcp);

  return tipToPinkyMcp > ipToPinkyMcp * 1.05 && tipToIndexMcp > palmScale * 0.58;
}

export interface GestureDetectionOutput {
  gesture: GestureType;
  pinchPoint: {x: number; y: number} | null;
  pinchStrength: number;
}

export function detectHandGesture(
  landmarks: Landmark3D[],
  palmCenter: {x: number; y: number},
  palmScale: number,
  palmSpeed: number,
  sensitivity: number,
  previousGesture: GestureType,
): GestureDetectionOutput {
  const safeScale = Math.max(palmScale, 0.04);

  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const pinchDist = dist2D(thumbTip, indexTip);
  const pinchRatio = pinchDist / safeScale;

  // Hysteresis for pinch stability
  const pinchThreshold = previousGesture === 'pinch' ? 0.46 : 0.36;
  const pinchStrength = Math.max(0, Math.min(1, 1 - pinchRatio / 0.6));

  if (pinchRatio < pinchThreshold) {
    return {
      gesture: 'pinch',
      pinchPoint: {
        x: (thumbTip.x + indexTip.x) * 0.5,
        y: (thumbTip.y + indexTip.y) * 0.5,
      },
      pinchStrength,
    };
  }

  const thumbOpen = isThumbExtended(landmarks, safeScale);
  const indexOpen = isFingerExtended(landmarks, 5, 6, 8);
  const middleOpen = isFingerExtended(landmarks, 9, 10, 12);
  const ringOpen = isFingerExtended(landmarks, 13, 14, 16);
  const pinkyOpen = isFingerExtended(landmarks, 17, 18, 20);

  const indexCurled = isFingerCurled(landmarks, 5, 6, 8, palmCenter, safeScale);
  const middleCurled = isFingerCurled(landmarks, 9, 10, 12, palmCenter, safeScale);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16, palmCenter, safeScale);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20, palmCenter, safeScale);

  // Peace sign: index + middle extended, ring + pinky curled
  if (indexOpen && middleOpen && ringCurled && pinkyCurled) {
    return {
      gesture: 'peace',
      pinchPoint: null,
      pinchStrength: 0,
    };
  }

  // Closed fist: all 4 main fingers curled
  if (indexCurled && middleCurled && ringCurled && pinkyCurled && !indexOpen && !middleOpen) {
    return {
      gesture: 'closed_fist',
      pinchPoint: null,
      pinchStrength: 0,
    };
  }

  // Open palm: at least 4 fingers open including index/middle/ring/pinky
  const openCount = [thumbOpen, indexOpen, middleOpen, ringOpen, pinkyOpen].filter(Boolean).length;
  if (openCount >= 4 && indexOpen && middleOpen && ringOpen) {
    return {
      gesture: 'open_palm',
      pinchPoint: null,
      pinchStrength: 0,
    };
  }

  // Fast hand movement threshold scaled by user sensitivity
  const fastThreshold = 0.72 / Math.max(0.35, sensitivity);
  if (palmSpeed > fastThreshold) {
    return {
      gesture: 'fast_move',
      pinchPoint: null,
      pinchStrength: 0,
    };
  }

  return {
    gesture: 'none',
    pinchPoint: null,
    pinchStrength: 0,
  };
}

export function detectTwoHandInteraction(
  leftPalm: {x: number; y: number} | null,
  rightPalm: {x: number; y: number} | null,
  prevDistance: number | null,
  dtSec: number,
  sensitivity: number,
): {interaction: TwoHandInteraction; distance: number | null; midpoint: {x: number; y: number} | null} {
  if (!leftPalm || !rightPalm) {
    return {interaction: 'none', distance: null, midpoint: null};
  }

  const distance = dist2D(leftPalm, rightPalm);
  const midpoint = {
    x: (leftPalm.x + rightPalm.x) * 0.5,
    y: (leftPalm.y + rightPalm.y) * 0.5,
  };

  if (prevDistance !== null && dtSec > 0.001) {
    const radialVel = (distance - prevDistance) / dtSec;
    const divergeThreshold = 0.42 / Math.max(0.4, sensitivity);
    const convergeThreshold = -0.35 / Math.max(0.4, sensitivity);

    if (radialVel > divergeThreshold && distance > 0.24) {
      return {interaction: 'hands_apart', distance, midpoint};
    }
    if (distance < 0.28 || radialVel < convergeThreshold) {
      return {interaction: 'hands_together', distance, midpoint};
    }
  } else if (distance < 0.25) {
    return {interaction: 'hands_together', distance, midpoint};
  }

  return {interaction: 'none', distance, midpoint};
}

export const GESTURE_LABELS: Record<GestureType, string> = {
  open_palm: 'Open Palm Burst',
  closed_fist: 'Gravity Fist',
  pinch: 'Energy Pinch Orb',
  peace: 'Twin Light Trails',
  fast_move: 'Kinetic Streak',
  none: 'Free Flow',
};
