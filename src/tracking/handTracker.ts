import {FilesetResolver, HandLandmarker} from '@mediapipe/tasks-vision';
import type {
  GestureType,
  Landmark3D,
  TrackedHand,
  TrackingFrameState,
} from '../types/studio';
import {LandmarkSmootherSet} from './oneEuroFilter';
import {detectHandGesture, detectTwoHandInteraction} from './gestureRecognizer';

const FINGERTIP_INDICES: {index: number; name: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky'}[] = [
  {index: 4, name: 'thumb'},
  {index: 8, name: 'index'},
  {index: 12, name: 'middle'},
  {index: 16, name: 'ring'},
  {index: 20, name: 'pinky'},
];

interface HandSlotState {
  smoother: LandmarkSmootherSet;
  lastHand: TrackedHand | null;
  lastSeenMs: number;
  lastPalmPos: {x: number; y: number} | null;
  lastTipPos: Map<number, {x: number; y: number}>;
  lastTimestampMs: number;
  gestureHoldCounter: Map<GestureType, number>;
}

function createEmptySlot(): HandSlotState {
  return {
    smoother: new LandmarkSmootherSet(),
    lastHand: null,
    lastSeenMs: 0,
    lastPalmPos: null,
    lastTipPos: new Map(),
    lastTimestampMs: 0,
    gestureHoldCounter: new Map(),
  };
}

export class HandTrackerService {
  private handLandmarker: HandLandmarker | null = null;
  private isInitializing = false;
  private slots: Map<string, HandSlotState> = new Map([
    ['slot_0', createEmptySlot()],
    ['slot_1', createEmptySlot()],
  ]);
  private prevInterHandDist: number | null = null;
  private prevFrameMs = 0;
  private currentNumHands = 2;
  private currentConfidence = 0.52;

  public async initialize(numHands: 1 | 2, confidence: number): Promise<void> {
    if (this.handLandmarker || this.isInitializing) return;
    this.isInitializing = true;
    this.currentNumHands = numHands;
    this.currentConfidence = confidence;

    try {
      let vision;
      try {
        vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      } catch {
        vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
        );
      }

      const localModelUrl = '/mediapipe/hand_landmarker.task';
      let modelAssetPath = localModelUrl;
      try {
        const head = await fetch(localModelUrl, {method: 'HEAD'});
        if (!head.ok) {
          modelAssetPath =
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
        }
      } catch {
        modelAssetPath =
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
      }

      try {
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands,
          minHandDetectionConfidence: confidence,
          minHandPresenceConfidence: confidence,
          minTrackingConfidence: Math.max(0.35, confidence - 0.08),
        });
      } catch {
        // Fallback to CPU delegate if WebGL GPU delegate is unavailable
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands,
          minHandDetectionConfidence: confidence,
          minHandPresenceConfidence: confidence,
          minTrackingConfidence: Math.max(0.35, confidence - 0.08),
        });
      }
    } finally {
      this.isInitializing = false;
    }
  }

  public async updateOptions(numHands: 1 | 2, confidence: number): Promise<void> {
    if (!this.handLandmarker) return;
    if (
      this.currentNumHands === numHands &&
      Math.abs(this.currentConfidence - confidence) < 0.02
    ) {
      return;
    }
    this.currentNumHands = numHands;
    this.currentConfidence = confidence;
    try {
      await this.handLandmarker.setOptions({
        numHands,
        minHandDetectionConfidence: confidence,
        minHandPresenceConfidence: confidence,
        minTrackingConfidence: Math.max(0.35, confidence - 0.08),
      });
    } catch {
      // Ignore transient setOptions errors mid-frame
    }
  }

  public detectFrame(
    video: HTMLVideoElement,
    nowMs: number,
    smoothing: number,
    sensitivity: number,
    fps: number,
  ): TrackingFrameState {
    if (!this.handLandmarker || video.readyState < 2 || video.videoWidth === 0) {
      return {
        hands: [],
        twoHandInteraction: 'none',
        interHandDistance: null,
        interHandMidpoint: null,
        fps,
        timestamp: nowMs,
      };
    }

    const result = this.handLandmarker.detectForVideo(video, nowMs);
    const dtFrameSec = this.prevFrameMs > 0 ? Math.max((nowMs - this.prevFrameMs) / 1000, 1 / 120) : 1 / 60;
    this.prevFrameMs = nowMs;

    const detectedCount = result.landmarks?.length ?? 0;
    const rawDetections: {
      landmarks: Landmark3D[];
      handedness: 'Left' | 'Right';
      confidence: number;
      palmX: number;
    }[] = [];

    for (let i = 0; i < detectedCount; i++) {
      const rawLm = result.landmarks[i];
      if (!rawLm || rawLm.length < 21) continue;

      // Mirror X coordinate so webcam feels natural (moving right moves particles right)
      const mirrored: Landmark3D[] = rawLm.map((p) => ({
        x: 1 - p.x,
        y: p.y,
        z: p.z,
      }));

      const cat = result.handednesses?.[i]?.[0];
      const rawLabel = cat?.categoryName === 'Left' ? 'Left' : 'Right';
      // Because image is mirrored horizontally, MediaPipe's 'Left' corresponds to user's visual 'Left' in mirror view
      const handedness: 'Left' | 'Right' = rawLabel;
      const confidence = cat?.score ?? 0.85;
      const palmX = (mirrored[0].x + mirrored[5].x + mirrored[9].x + mirrored[17].x) * 0.25;

      rawDetections.push({
        landmarks: mirrored,
        handedness,
        confidence,
        palmX,
      });
    }

    // Match detections consistently to slot_0 / slot_1 by nearest prior palm position to prevent ID swapping
    const assignedSlots = new Map<number, string>();
    const usedSlots = new Set<string>();

    if (rawDetections.length === 1) {
      const det = rawDetections[0];
      const s0 = this.slots.get('slot_0')!;
      const s1 = this.slots.get('slot_1')!;
      const d0 = s0.lastPalmPos ? Math.hypot(det.palmX - s0.lastPalmPos.x, det.landmarks[9].y - s0.lastPalmPos.y) : 99;
      const d1 = s1.lastPalmPos ? Math.hypot(det.palmX - s1.lastPalmPos.x, det.landmarks[9].y - s1.lastPalmPos.y) : 99;
      const bestSlot = d1 < d0 && s1.lastHand ? 'slot_1' : 'slot_0';
      assignedSlots.set(0, bestSlot);
      usedSlots.add(bestSlot);
    } else if (rawDetections.length >= 2) {
      const s0 = this.slots.get('slot_0')!;
      const s1 = this.slots.get('slot_1')!;
      if (s0.lastPalmPos && s1.lastPalmPos) {
        const costDirect =
          Math.hypot(rawDetections[0].palmX - s0.lastPalmPos.x, rawDetections[0].landmarks[9].y - s0.lastPalmPos.y) +
          Math.hypot(rawDetections[1].palmX - s1.lastPalmPos.x, rawDetections[1].landmarks[9].y - s1.lastPalmPos.y);
        const costSwap =
          Math.hypot(rawDetections[0].palmX - s1.lastPalmPos.x, rawDetections[0].landmarks[9].y - s1.lastPalmPos.y) +
          Math.hypot(rawDetections[1].palmX - s0.lastPalmPos.x, rawDetections[1].landmarks[9].y - s0.lastPalmPos.y);
        if (costSwap < costDirect) {
          assignedSlots.set(0, 'slot_1');
          assignedSlots.set(1, 'slot_0');
        } else {
          assignedSlots.set(0, 'slot_0');
          assignedSlots.set(1, 'slot_1');
        }
      } else {
        // Sort left-to-right on first acquisition
        if (rawDetections[0].palmX <= rawDetections[1].palmX) {
          assignedSlots.set(0, 'slot_0');
          assignedSlots.set(1, 'slot_1');
        } else {
          assignedSlots.set(0, 'slot_1');
          assignedSlots.set(1, 'slot_0');
        }
      }
      usedSlots.add('slot_0');
      usedSlots.add('slot_1');
    }

    const activeHands: TrackedHand[] = [];
    const nowSec = nowMs / 1000;

    rawDetections.forEach((det, idx) => {
      const slotId = assignedSlots.get(idx) ?? `slot_${idx}`;
      const slot = this.slots.get(slotId)!;

      // Reset filter if hand was gone for > 400ms so re-entry snaps cleanly
      if (nowMs - slot.lastSeenMs > 400) {
        slot.smoother.reset();
        slot.lastPalmPos = null;
        slot.lastTipPos.clear();
      }

      const smoothed = slot.smoother.smooth(det.landmarks, nowSec, smoothing);
      const dtSlotSec = slot.lastTimestampMs > 0 ? Math.max((nowMs - slot.lastTimestampMs) / 1000, 1 / 120) : 1 / 60;

      // Palm center (average of wrist & finger bases)
      const palmCenter = {
        x: (smoothed[0].x + smoothed[5].x + smoothed[9].x + smoothed[13].x + smoothed[17].x) / 5,
        y: (smoothed[0].y + smoothed[5].y + smoothed[9].y + smoothed[13].y + smoothed[17].y) / 5,
      };
      const palmScale = Math.hypot(smoothed[9].x - smoothed[0].x, smoothed[9].y - smoothed[0].y);
      const orientationRad = Math.atan2(smoothed[9].y - smoothed[0].y, smoothed[9].x - smoothed[0].x);

      let pvx = 0;
      let pvy = 0;
      if (slot.lastPalmPos) {
        pvx = (palmCenter.x - slot.lastPalmPos.x) / dtSlotSec;
        pvy = (palmCenter.y - slot.lastPalmPos.y) / dtSlotSec;
      }
      const palmSpeed = Math.hypot(pvx, pvy);

      const fingertips = FINGERTIP_INDICES.map(({index, name}) => {
        const pt = smoothed[index];
        const prev = slot.lastTipPos.get(index);
        const vx = prev ? (pt.x - prev.x) / dtSlotSec : 0;
        const vy = prev ? (pt.y - prev.y) / dtSlotSec : 0;
        slot.lastTipPos.set(index, {x: pt.x, y: pt.y});
        return {
          index,
          name,
          x: pt.x,
          y: pt.y,
          vx,
          vy,
          speed: Math.hypot(vx, vy),
        };
      });

      const prevGesture = slot.lastHand?.gesture ?? 'none';
      const gestureOut = detectHandGesture(
        smoothed,
        palmCenter,
        palmScale,
        palmSpeed,
        sensitivity,
        prevGesture,
      );

      // Compute average inter-fingertip span normalized by palmScale for finger-spread wave trigger
      const safeScale = Math.max(palmScale, 0.04);
      const spreadSum =
        Math.hypot(smoothed[4].x - smoothed[8].x, smoothed[4].y - smoothed[8].y) +
        Math.hypot(smoothed[8].x - smoothed[12].x, smoothed[8].y - smoothed[12].y) +
        Math.hypot(smoothed[12].x - smoothed[16].x, smoothed[12].y - smoothed[16].y) +
        Math.hypot(smoothed[16].x - smoothed[20].x, smoothed[16].y - smoothed[20].y);
      const fingerSpread = spreadSum / (4 * safeScale);
      const prevSpread = slot.lastHand?.fingerSpread ?? fingerSpread;
      const fingerSpreadRate = (fingerSpread - prevSpread) / dtSlotSec;

      const tracked: TrackedHand = {
        id: slotId,
        handedness: det.handedness,
        landmarks: smoothed,
        palmCenter,
        palmVelocity: {vx: pvx, vy: pvy, speed: palmSpeed},
        palmScale,
        orientationRad,
        fingerSpread,
        fingerSpreadRate,
        fingertips,
        gesture: gestureOut.gesture,
        previousGesture: prevGesture,
        pinchPoint: gestureOut.pinchPoint,
        pinchStrength: gestureOut.pinchStrength,
        confidence: det.confidence,
        isOccludedFallback: false,
      };

      slot.lastHand = tracked;
      slot.lastSeenMs = nowMs;
      slot.lastPalmPos = palmCenter;
      slot.lastTimestampMs = nowMs;
      activeHands.push(tracked);
    });

    // Occlusion recovery: predict damped position for up to 160ms on temporary hand loss
    for (const [slotId, slot] of this.slots.entries()) {
      if (usedSlots.has(slotId)) continue;
      if (slotId === 'slot_1' && this.currentNumHands === 1) continue;

      const elapsed = nowMs - slot.lastSeenMs;
      if (slot.lastHand && elapsed > 0 && elapsed < 160) {
        const damp = Math.pow(0.86, elapsed / 16.6);
        const dx = slot.lastHand.palmVelocity.vx * dtFrameSec * damp * 0.45;
        const dy = slot.lastHand.palmVelocity.vy * dtFrameSec * damp * 0.45;

        const shiftedLandmarks = slot.lastHand.landmarks.map((lm) => ({
          x: Math.max(0.01, Math.min(0.99, lm.x + dx)),
          y: Math.max(0.01, Math.min(0.99, lm.y + dy)),
          z: lm.z,
        }));

        const predictedHand: TrackedHand = {
          ...slot.lastHand,
          landmarks: shiftedLandmarks,
          palmCenter: {
            x: Math.max(0.01, Math.min(0.99, slot.lastHand.palmCenter.x + dx)),
            y: Math.max(0.01, Math.min(0.99, slot.lastHand.palmCenter.y + dy)),
          },
          palmVelocity: {
            vx: slot.lastHand.palmVelocity.vx * damp,
            vy: slot.lastHand.palmVelocity.vy * damp,
            speed: slot.lastHand.palmVelocity.speed * damp,
          },
          fingertips: slot.lastHand.fingertips.map((ft) => ({
            ...ft,
            x: Math.max(0.01, Math.min(0.99, ft.x + dx)),
            y: Math.max(0.01, Math.min(0.99, ft.y + dy)),
            vx: ft.vx * damp,
            vy: ft.vy * damp,
            speed: ft.speed * damp,
          })),
          isOccludedFallback: true,
        };
        slot.lastHand = predictedHand;
        slot.lastPalmPos = predictedHand.palmCenter;
        activeHands.push(predictedHand);
      }
    }

    const twoHand =
      activeHands.length >= 2
        ? detectTwoHandInteraction(
            activeHands[0].palmCenter,
            activeHands[1].palmCenter,
            this.prevInterHandDist,
            dtFrameSec,
            sensitivity,
          )
        : {interaction: 'none' as const, distance: null, midpoint: null};

    this.prevInterHandDist = twoHand.distance;

    return {
      hands: activeHands,
      twoHandInteraction: twoHand.interaction,
      interHandDistance: twoHand.distance,
      interHandMidpoint: twoHand.midpoint,
      fps,
      timestamp: nowMs,
    };
  }

  public dispose(): void {
    if (this.handLandmarker) {
      this.handLandmarker.close();
      this.handLandmarker = null;
    }
    this.slots.forEach((s) => s.smoother.reset());
  }
}
