import {PRESET_MAP} from '../presets/presets';
import type {
  PresetId,
  StudioSettings,
  TrackedHand,
  TrackingFrameState,
  VisualPreset,
} from '../types/studio';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  maxAge: number;
  colorIdx: number;
  r: number;
  g: number;
  b: number;
  streak: number;
  seed: number;
}

interface TrailPoint {
  x: number;
  y: number;
  timeMs: number;
  speed: number;
}

interface EnergyRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
  lineWidth: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  colorIdx: number;
}

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

const MAX_PARTICLES = 4500;

export class ParticleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  private particles: Particle[] = [];
  private cursor = 0;
  private ribbons: Map<string, TrailPoint[]> = new Map();
  private rings: EnergyRing[] = [];
  private ambientMotes: AmbientMote[] = [];

  private spriteCache: Map<string, HTMLCanvasElement[]> = new Map();
  private lastPresetId: PresetId | null = null;
  private lastWaveEmitMs = 0;
  private simTimeSec = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', {alpha: false});
    if (!context) {
      throw new Error('Unable to initialize 2D canvas rendering context.');
    }
    this.ctx = context;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 8,
        age: 0,
        maxAge: 3,
        colorIdx: 0,
        r: 255,
        g: 255,
        b: 255,
        streak: 0,
        seed: Math.random() * 100,
      });
    }

    this.resize(window.innerWidth, window.innerHeight);
    this.initAmbientMotes();
  }

  private initAmbientMotes(): void {
    this.ambientMotes = Array.from({length: 65}, (_, i) => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14,
      size: 1.4 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      colorIdx: i,
    }));
  }

  public resize(width: number, height: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    this.ribbons.clear();
    this.rings = [];
  }

  private getSpritesForPreset(preset: VisualPreset): HTMLCanvasElement[] {
    const cacheKey = `${preset.id}_${preset.particleShape}`;
    const cached = this.spriteCache.get(cacheKey);
    if (cached) return cached;

    const colors = preset.fingerPalette ? [...preset.fingerPalette, ...preset.palette] : preset.palette;
    const sprites = colors.map(([r, g, b]) => this.bakeGlowSprite(r, g, b, preset.particleShape));
    this.spriteCache.set(cacheKey, sprites);
    return sprites;
  }

  private bakeGlowSprite(
    r: number,
    g: number,
    b: number,
    shape: VisualPreset['particleShape'],
  ): HTMLCanvasElement {
    const size = 64;
    const half = size / 2;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d')!;

    // Soft outer halo
    const grad = octx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(255, 255, 255, 0.98)`);
    grad.addColorStop(0.18, `rgba(${Math.min(255, r + 55)}, ${Math.min(255, g + 55)}, ${Math.min(255, b + 55)}, 0.88)`);
    grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.42)`);
    grad.addColorStop(0.75, `rgba(${r}, ${g}, ${b}, 0.1)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(half, half, half, 0, Math.PI * 2);
    octx.fill();

    if (shape === 'star') {
      // Crisp 4-point diffraction spikes
      octx.strokeStyle = `rgba(255, 255, 255, 0.85)`;
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.moveTo(half - 18, half);
      octx.lineTo(half + 18, half);
      octx.moveTo(half, half - 18);
      octx.lineTo(half, half + 18);
      octx.stroke();
    } else if (shape === 'bolt') {
      // Intense sharp center core
      octx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      octx.beginPath();
      octx.arc(half, half, 4.5, 0, Math.PI * 2);
      octx.fill();
    }

    return off;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxAge: number,
    rgb: [number, number, number],
    colorIdx: number,
    streak = 0,
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.age = 0;
    p.maxAge = maxAge;
    p.r = rgb[0];
    p.g = rgb[1];
    p.b = rgb[2];
    p.colorIdx = colorIdx;
    p.streak = streak;
    p.seed = Math.random() * 100;
  }

  private spawnRing(
    x: number,
    y: number,
    maxRadius: number,
    maxAge: number,
    rgb: [number, number, number],
    lineWidth = 3,
  ): void {
    if (this.rings.length > 24) {
      this.rings.shift();
    }
    this.rings.push({
      x,
      y,
      radius: 12,
      maxRadius,
      age: 0,
      maxAge,
      r: rgb[0],
      g: rgb[1],
      b: rgb[2],
      lineWidth,
    });
  }

  private pickColor(preset: VisualPreset, fingerIdx?: number): {rgb: [number, number, number]; idx: number} {
    if (preset.fingerPalette && fingerIdx !== undefined) {
      const idx = fingerIdx % preset.fingerPalette.length;
      return {rgb: preset.fingerPalette[idx], idx};
    }
    const offset = preset.fingerPalette ? preset.fingerPalette.length : 0;
    const idx = Math.floor(Math.random() * preset.palette.length);
    return {rgb: preset.palette[idx], idx: offset + idx};
  }

  public stepAndRender(
    dtSec: number,
    nowMs: number,
    tracking: TrackingFrameState,
    settings: StudioSettings,
    isPaused: boolean,
  ): void {
    const preset = PRESET_MAP[settings.presetId] ?? PRESET_MAP.galaxy;
    const sprites = this.getSpritesForPreset(preset);

    if (this.lastPresetId !== preset.id) {
      this.lastPresetId = preset.id;
    }

    const simDt = isPaused ? 0 : Math.min(dtSec, 0.05) * settings.animationSpeed;
    this.simTimeSec += simDt;

    // 1. Background fill
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    this.ctx.fillStyle = settings.bgColor || '#040710';
    this.ctx.fillRect(0, 0, this.width, this.height);

    // Subtle atmospheric radial center glow tied to preset accent
    const bgGrad = this.ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      0,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72,
    );
    const [ar, ag, ab] = preset.palette[0];
    bgGrad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${0.06 * settings.glowIntensity})`);
    bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    this.ctx.fillStyle = bgGrad;
    this.ctx.fillRect(0, 0, this.width, this.height);

    // 2. Ambient background motes for depth
    this.updateAndDrawAmbientMotes(simDt, preset, settings);

    // 3. Process active hands -> ribbons, gesture bursts, and continuous emission
    if (!isPaused) {
      this.emitFromHands(simDt, nowMs, tracking, settings, preset);
    }

    // 4. Prune old ribbon points based on trailDuration (2-10 seconds)
    const maxRibbonAgeMs = settings.trailDuration * 1000;
    for (const [key, pts] of this.ribbons.entries()) {
      while (pts.length > 0 && nowMs - pts[0].timeMs > maxRibbonAgeMs) {
        pts.shift();
      }
      if (pts.length === 0) {
        this.ribbons.delete(key);
      }
    }

    // 5. Update & draw ribbons, particles, rings, arcs, and pinch orbs using additive blending
    this.ctx.globalCompositeOperation = 'lighter';

    this.drawRibbons(nowMs, maxRibbonAgeMs, preset, settings);
    this.updateAndDrawParticles(simDt, tracking.hands, preset, settings, sprites);
    this.updateAndDrawRings(simDt, settings);
    this.drawGestureOverlays(nowMs, tracking, preset, settings);

    // 6. Optional clean hand skeleton overlay (3D X-Ray engine renders its own volumetric skeleton)
    if (settings.showSkeleton && tracking.hands.length > 0 && preset.id !== 'xray_vision') {
      this.ctx.globalCompositeOperation = 'source-over';
      this.drawHandSkeletons(tracking.hands, preset);
    }

    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
  }

  private updateAndDrawAmbientMotes(
    dt: number,
    preset: VisualPreset,
    settings: StudioSettings,
  ): void {
    this.ctx.globalCompositeOperation = 'lighter';
    for (const m of this.ambientMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < -10) m.x = this.width + 10;
      if (m.x > this.width + 10) m.x = -10;
      if (m.y < -10) m.y = this.height + 10;
      if (m.y > this.height + 10) m.y = -10;

      const pulse = 0.25 + 0.25 * Math.sin(this.simTimeSec * 1.4 + m.phase);
      const [r, g, b] = preset.palette[m.colorIdx % preset.palette.length];
      this.ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${pulse * Math.min(1.2, settings.glowIntensity)})`;
      this.ctx.beginPath();
      this.ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }

  private emitFromHands(
    dt: number,
    nowMs: number,
    tracking: TrackingFrameState,
    settings: StudioSettings,
    preset: VisualPreset,
  ): void {
    const sensitivity = settings.movementSensitivity;
    const baseLifetime = settings.trailDuration; // 2 - 10s
    const densityMult = settings.particleDensity * settings.emissionRate;
    const sizeMult = settings.particleSize;

    for (const hand of tracking.hands) {
      const palmX = hand.palmCenter.x * this.width;
      const palmY = hand.palmCenter.y * this.height;
      const palmVx = hand.palmVelocity.vx * this.width * sensitivity;
      const palmVy = hand.palmVelocity.vy * this.height * sensitivity;
      const palmSpeedPx = Math.hypot(palmVx, palmVy);

      // Gesture transition rings & explosions
      if (hand.gesture !== hand.previousGesture) {
        if (hand.gesture === 'open_palm') {
          const {rgb} = this.pickColor(preset);
          this.spawnRing(palmX, palmY, 280 * sizeMult, 0.95, rgb, 4.5);
          if (preset.id === 'xray_vision') {
            this.spawnRing(palmX, palmY, 420 * sizeMult, 0.55, [224, 242, 254], 6.0);
          }
          const burstCount = Math.floor(75 * settings.particleDensity);
          for (let i = 0; i < burstCount; i++) {
            const angle = (Math.PI * 2 * i) / burstCount + (Math.random() - 0.5) * 0.2;
            const spd = (140 + Math.random() * 280) * sensitivity;
            const c = this.pickColor(preset);
            this.spawnParticle(
              palmX,
              palmY,
              Math.cos(angle) * spd,
              Math.sin(angle) * spd,
              (12 + Math.random() * 14) * sizeMult,
              baseLifetime * (0.55 + Math.random() * 0.45),
              c.rgb,
              c.idx,
              0.7,
            );
          }
        } else if (hand.gesture === 'closed_fist') {
          const {rgb} = this.pickColor(preset);
          this.spawnRing(palmX, palmY, 170 * sizeMult, 0.7, rgb, 3.2);
          // In X-Ray Vision, closing fist triggers a blue radiographic particle explosion
          if (preset.id === 'xray_vision') {
            this.spawnRing(palmX, palmY, 310 * sizeMult, 0.85, [103, 232, 249], 4.5);
            const explosionCount = Math.floor(85 * settings.particleDensity);
            for (let i = 0; i < explosionCount; i++) {
              const angle = (Math.PI * 2 * i) / explosionCount + (Math.random() - 0.5) * 0.25;
              const spd = (170 + Math.random() * 320) * sensitivity;
              const c = this.pickColor(preset);
              this.spawnParticle(
                palmX,
                palmY,
                Math.cos(angle) * spd,
                Math.sin(angle) * spd,
                (10 + Math.random() * 14) * sizeMult,
                baseLifetime * (0.5 + Math.random() * 0.4),
                c.rgb,
                c.idx,
                1.1,
              );
            }
          }
        }
      }

      // Fingers spreading apart triggers a radiating energy wave
      if (
        preset.id === 'xray_vision' &&
        hand.fingerSpreadRate > 1.35 / Math.max(0.4, sensitivity) &&
        nowMs - this.lastWaveEmitMs > 280
      ) {
        this.lastWaveEmitMs = nowMs;
        this.spawnRing(palmX, palmY, 360 * sizeMult, 1.05, [56, 189, 248], 3.8);
        for (const tip of hand.fingertips) {
          this.spawnRing(tip.x * this.width, tip.y * this.height, 95 * sizeMult, 0.75, [165, 243, 252], 2.2);
        }
      }

      // Subtle expanding energy waves from moving fingertips in X-Ray Vision
      if (preset.id === 'xray_vision') {
        for (const tip of hand.fingertips) {
          const tipSpeed = tip.speed * sensitivity;
          if (tipSpeed > 0.28 && Math.random() < 0.085 * settings.emissionRate) {
            this.spawnRing(
              tip.x * this.width,
              tip.y * this.height,
              (42 + Math.min(45, tipSpeed * 38)) * sizeMult,
              0.7,
              [56, 189, 248],
              1.6,
            );
          }
        }
      }

      // Continuous Open Palm aura emission
      if (hand.gesture === 'open_palm') {
        const count = Math.max(1, Math.floor(3.5 * densityMult));
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const spd = (45 + Math.random() * 130) * sensitivity;
          const c = this.pickColor(preset);
          this.spawnParticle(
            palmX + (Math.random() - 0.5) * 28,
            palmY + (Math.random() - 0.5) * 28,
            Math.cos(angle) * spd + palmVx * 0.15,
            Math.sin(angle) * spd + palmVy * 0.15,
            (11 + Math.random() * 12) * sizeMult,
            baseLifetime * (0.65 + Math.random() * 0.35),
            c.rgb,
            c.idx,
            0.3,
          );
        }
      }

      // Pinch energy orb sparks
      if (hand.gesture === 'pinch' && hand.pinchPoint) {
        const px = hand.pinchPoint.x * this.width;
        const py = hand.pinchPoint.y * this.height;
        const count = Math.max(1, Math.floor(3 * densityMult));
        for (let i = 0; i < count; i++) {
          const a = this.simTimeSec * 7 + i * 2.1 + Math.random() * 0.5;
          const r = 10 + Math.random() * 16;
          const c = this.pickColor(preset, 1);
          this.spawnParticle(
            px + Math.cos(a) * r,
            py + Math.sin(a) * r,
            -Math.sin(a) * 85 + palmVx * 0.12,
            Math.cos(a) * 85 + palmVy * 0.12,
            (9 + Math.random() * 10) * sizeMult,
            Math.min(baseLifetime * 0.55, 2.4),
            c.rgb,
            c.idx,
            0.4,
          );
        }
      }

      // Fingertip ribbons & streams
      hand.fingertips.forEach((tip, fingerIdx) => {
        const tx = tip.x * this.width;
        const ty = tip.y * this.height;
        const tvx = tip.vx * this.width * sensitivity;
        const tvy = tip.vy * this.height * sensitivity;
        const tipSpeedPx = Math.hypot(tvx, tvy);

        // Peace sign emphasizes index (1) & middle (2) fingers
        const isPeaceTip = hand.gesture === 'peace' && (fingerIdx === 1 || fingerIdx === 2);
        const ribbonKey = `${hand.id}_tip_${fingerIdx}`;
        let pts = this.ribbons.get(ribbonKey);
        if (!pts) {
          pts = [];
          this.ribbons.set(ribbonKey, pts);
        }

        const lastPt = pts[pts.length - 1];
        if (!lastPt || Math.hypot(tx - lastPt.x, ty - lastPt.y) > 2.2 || nowMs - lastPt.timeMs > 28) {
          pts.push({x: tx, y: ty, timeMs: nowMs, speed: tipSpeedPx});
        }

        // Particle emission per fingertip scaled by movement speed and settings
        const speedBoost = Math.min(3.5, tipSpeedPx / 280);
        const peaceBoost = isPeaceTip ? 2.1 : 1.0;
        const emitProb = (0.8 + speedBoost * 1.9) * densityMult * peaceBoost * (dt * 60);
        const emitCount = Math.floor(emitProb) + (Math.random() < emitProb % 1 ? 1 : 0);

        for (let i = 0; i < emitCount; i++) {
          const c = this.pickColor(preset, fingerIdx);
          const spreadAngle = Math.random() * Math.PI * 2;
          const jitterSpeed = (18 + Math.random() * 48 + tipSpeedPx * 0.08) * (isPeaceTip ? 1.25 : 1);
          const inheritedVx = tvx * 0.22 + Math.cos(spreadAngle) * jitterSpeed;
          const inheritedVy = tvy * 0.22 + Math.sin(spreadAngle) * jitterSpeed;

          // Helical twist for Peace Sign twin trails
          const helicalOffset = isPeaceTip ? Math.sin(this.simTimeSec * 12 + fingerIdx * Math.PI) * 8 : 0;

          const pSize =
            (9 + Math.random() * 11 + Math.min(8, speedBoost * 3.5)) *
            sizeMult *
            (isPeaceTip ? 1.2 : 1);

          this.spawnParticle(
            tx + helicalOffset,
            ty + helicalOffset * 0.5,
            inheritedVx,
            inheritedVy,
            pSize,
            baseLifetime * (0.65 + Math.random() * 0.35),
            c.rgb,
            c.idx,
            Math.min(1.5, speedBoost * 0.5),
          );
        }
      });

      // Fast hand movement streaks
      if (palmSpeedPx > 520) {
        const streakCount = Math.min(8, Math.floor((palmSpeedPx / 350) * densityMult));
        for (let i = 0; i < streakCount; i++) {
          const c = this.pickColor(preset);
          this.spawnParticle(
            palmX + (Math.random() - 0.5) * 44,
            palmY + (Math.random() - 0.5) * 44,
            palmVx * (0.28 + Math.random() * 0.22),
            palmVy * (0.28 + Math.random() * 0.22),
            (13 + Math.random() * 12) * sizeMult,
            baseLifetime * 0.6,
            c.rgb,
            c.idx,
            1.6,
          );
        }
      }
    }

    // Two-hand interactions
    if (tracking.hands.length >= 2 && tracking.interHandMidpoint) {
      const mx = tracking.interHandMidpoint.x * this.width;
      const my = tracking.interHandMidpoint.y * this.height;

      if (tracking.twoHandInteraction === 'hands_apart' && nowMs - this.lastWaveEmitMs > 260) {
        this.lastWaveEmitMs = nowMs;
        const c = this.pickColor(preset);
        this.spawnRing(mx, my, Math.max(this.width, this.height) * 0.55, 1.35, c.rgb, 5.5);

        const waveParticles = Math.floor(48 * settings.particleDensity);
        for (let i = 0; i < waveParticles; i++) {
          const a = (Math.PI * 2 * i) / waveParticles;
          const spd = 220 * sensitivity;
          const pc = this.pickColor(preset);
          this.spawnParticle(
            mx,
            my,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            14 * sizeMult,
            baseLifetime * 0.75,
            pc.rgb,
            pc.idx,
            1.1,
          );
        }
      } else if (tracking.twoHandInteraction === 'hands_together') {
        const convergeCount = Math.max(2, Math.floor(5 * densityMult));
        const h0 = tracking.hands[0];
        const h1 = tracking.hands[1];
        for (let i = 0; i < convergeCount; i++) {
          const sourceHand = i % 2 === 0 ? h0 : h1;
          const sx = sourceHand.palmCenter.x * this.width + (Math.random() - 0.5) * 30;
          const sy = sourceHand.palmCenter.y * this.height + (Math.random() - 0.5) * 30;
          const dx = mx - sx;
          const dy = my - sy;
          const dist = Math.hypot(dx, dy) || 1;
          const c = this.pickColor(preset);
          this.spawnParticle(
            sx,
            sy,
            (dx / dist) * 210 + -dy * 0.45,
            (dy / dist) * 210 + dx * 0.45,
            (11 + Math.random() * 10) * sizeMult,
            Math.min(baseLifetime * 0.5, 2.2),
            c.rgb,
            c.idx,
            0.8,
          );
        }
      }
    }
  }

  private drawRibbons(
    nowMs: number,
    maxAgeMs: number,
    preset: VisualPreset,
    settings: StudioSettings,
  ): void {
    const glowMult = settings.glowIntensity;
    const widthMult = settings.particleSize;

    for (const [key, pts] of this.ribbons.entries()) {
      if (pts.length < 2) continue;

      const tipIdxMatch = key.match(/_tip_(\d+)$/);
      const fingerIdx = tipIdxMatch ? Number(tipIdxMatch[1]) : 0;

      const baseRgb = preset.fingerPalette
        ? preset.fingerPalette[fingerIdx % preset.fingerPalette.length]
        : preset.palette[fingerIdx % preset.palette.length];

      const [r, g, b] = baseRgb;

      // Draw multi-layer glowing ribbon using quadratic midpoint splines
      for (let layer = 0; layer < preset.ribbonLayers; layer++) {
        const isCore = layer === preset.ribbonLayers - 1;
        const layerWidthScale = isCore ? 0.34 : 1.8 - layer * 0.48;
        const layerAlpha = isCore
          ? Math.min(1, preset.ribbonAlpha * 1.15 * glowMult)
          : Math.min(0.65, (preset.ribbonAlpha / (layer + 1.4)) * glowMult);

        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';

        for (let i = 1; i < pts.length; i++) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          const age = nowMs - p1.timeMs;
          const life = Math.max(0, 1 - age / maxAgeMs);
          if (life <= 0.01) continue;

          const fade = Math.pow(life, preset.trailFadePower);
          const speedBoost = Math.min(1.5, 0.8 + p1.speed / 900);
          const lineW = Math.max(
            0.8,
            preset.ribbonWidth * widthMult * layerWidthScale * fade * speedBoost,
          );

          this.ctx.strokeStyle = isCore
            ? `rgba(255, 255, 255, ${fade * layerAlpha * 0.85})`
            : `rgba(${r}, ${g}, ${b}, ${fade * layerAlpha})`;
          this.ctx.lineWidth = lineW;

          this.ctx.beginPath();
          if (i === 1) {
            this.ctx.moveTo(p0.x, p0.y);
            this.ctx.lineTo(p1.x, p1.y);
          } else {
            const pPrev = pts[i - 2];
            const mid1x = (pPrev.x + p0.x) * 0.5;
            const mid1y = (pPrev.y + p0.y) * 0.5;
            const mid2x = (p0.x + p1.x) * 0.5;
            const mid2y = (p0.y + p1.y) * 0.5;
            this.ctx.moveTo(mid1x, mid1y);
            this.ctx.quadraticCurveTo(p0.x, p0.y, mid2x, mid2y);
          }
          this.ctx.stroke();

          // Aurora vertical curtain shimmer
          if (preset.curtainWave && layer === 0 && i % 2 === 0) {
            const waveH = (26 + Math.sin(this.simTimeSec * 3 + i * 0.35) * 14) * fade * widthMult;
            const grad = this.ctx.createLinearGradient(p1.x, p1.y - waveH, p1.x, p1.y + waveH * 0.3);
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
            grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${fade * 0.22 * glowMult})`);
            grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            this.ctx.strokeStyle = grad;
            this.ctx.lineWidth = lineW * 1.4;
            this.ctx.beginPath();
            this.ctx.moveTo(p1.x, p1.y - waveH);
            this.ctx.lineTo(p1.x, p1.y + waveH * 0.3);
            this.ctx.stroke();
          }
        }
      }
    }
  }

  private updateAndDrawParticles(
    dt: number,
    hands: TrackedHand[],
    preset: VisualPreset,
    settings: StudioSettings,
    sprites: HTMLCanvasElement[],
  ): void {
    const glowMult = settings.glowIntensity;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;

    // Collect closed-fist attractors & open-palm gentle repulsors
    const attractors: {x: number; y: number}[] = [];
    for (const hand of hands) {
      if (hand.gesture === 'closed_fist') {
        attractors.push({
          x: hand.palmCenter.x * this.width,
          y: hand.palmCenter.y * this.height,
        });
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      if (dt > 0) {
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }

        // Curl-like smooth organic flow field
        const angle =
          Math.sin(p.x * 0.0045 + this.simTimeSec * 0.9 + p.seed) * Math.PI +
          Math.cos(p.y * 0.0045 - this.simTimeSec * 0.7) * Math.PI;
        p.vx += Math.cos(angle) * preset.turbulence * dt;
        p.vy += (Math.sin(angle) * preset.turbulence + preset.buoyancy) * dt;

        // Swirl around canvas center (especially Galaxy & Liquid Light)
        if (preset.swirlForce !== 0) {
          const dx = p.x - cx;
          const dy = p.y - cy;
          const dist = Math.hypot(dx, dy) + 60;
          const tangX = -dy / dist;
          const tangY = dx / dist;
          p.vx += tangX * preset.swirlForce * 24 * dt;
          p.vy += tangY * preset.swirlForce * 24 * dt;
        }

        // Closed-fist gravitational singularity attractor
        for (const att of attractors) {
          const dx = att.x - p.x;
          const dy = att.y - p.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 420 * 420 && distSq > 64) {
            const dist = Math.sqrt(distSq);
            const pull = (1 - dist / 420) * 980;
            // Spiral inward
            p.vx += ((dx / dist) * pull + (-dy / dist) * pull * 0.45) * dt;
            p.vy += ((dy / dist) * pull + (dx / dist) * pull * 0.45) * dt;
          }
        }

        // Damping
        const damp = Math.exp(-preset.drag * dt);
        p.vx *= damp;
        p.vy *= damp;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      const lifeRatio = p.age / p.maxAge;
      const fadeIn = Math.min(1, p.age / 0.08);
      const fadeOut = Math.pow(Math.max(0, 1 - lifeRatio), preset.trailFadePower);
      const alpha = Math.min(1, fadeIn * fadeOut * 0.85 * glowMult);
      if (alpha <= 0.01) continue;

      const drawRadius = p.size * (0.45 + 0.55 * (1 - lifeRatio * 0.55));
      const sprite = sprites[p.colorIdx % sprites.length];

      this.ctx.globalAlpha = alpha;
      this.ctx.drawImage(
        sprite,
        p.x - drawRadius,
        p.y - drawRadius,
        drawRadius * 2,
        drawRadius * 2,
      );

      // Velocity streak for fast particles
      if (p.streak > 0.25) {
        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 140) {
          const len = Math.min(34, speed * 0.045 * p.streak);
          const nx = p.vx / speed;
          const ny = p.vy / speed;
          this.ctx.strokeStyle = `rgba(${p.r}, ${p.g}, ${p.b}, ${alpha * 0.55})`;
          this.ctx.lineWidth = Math.max(1.2, drawRadius * 0.24);
          this.ctx.beginPath();
          this.ctx.moveTo(p.x, p.y);
          this.ctx.lineTo(p.x - nx * len, p.y - ny * len);
          this.ctx.stroke();
        }
      }
    }
    this.ctx.globalAlpha = 1;
  }

  private updateAndDrawRings(dt: number, settings: StudioSettings): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (dt > 0) {
        ring.age += dt;
        if (ring.age >= ring.maxAge) {
          this.rings.splice(i, 1);
          continue;
        }
        const progress = ring.age / ring.maxAge;
        // Ease-out expansion
        ring.radius = 12 + (ring.maxRadius - 12) * (1 - Math.pow(1 - progress, 3));
      }
      const alpha = Math.pow(1 - ring.age / ring.maxAge, 1.5) * 0.78 * settings.glowIntensity;
      this.ctx.strokeStyle = `rgba(${ring.r}, ${ring.g}, ${ring.b}, ${Math.min(1, alpha)})`;
      this.ctx.lineWidth = ring.lineWidth * (1 - (ring.age / ring.maxAge) * 0.6);
      this.ctx.beginPath();
      this.ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      this.ctx.stroke();
    }
  }

  private drawGestureOverlays(
    nowMs: number,
    tracking: TrackingFrameState,
    preset: VisualPreset,
    settings: StudioSettings,
  ): void {
    const glow = settings.glowIntensity;

    for (const hand of tracking.hands) {
      // Pinch concentrated energy orb
      if (hand.gesture === 'pinch' && hand.pinchPoint) {
        const px = hand.pinchPoint.x * this.width;
        const py = hand.pinchPoint.y * this.height;
        const pulse = 1 + 0.18 * Math.sin(nowMs * 0.014);
        const orbR = 32 * settings.particleSize * pulse;
        const [r, g, b] = preset.palette[0];

        const grad = this.ctx.createRadialGradient(px, py, 0, px, py, orbR * 2.1);
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * glow})`);
        grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, ${0.85 * glow})`);
        grad.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, ${0.25 * glow})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        this.ctx.fillStyle = grad;
        this.ctx.beginPath();
        this.ctx.arc(px, py, orbR * 2.1, 0, Math.PI * 2);
        this.ctx.fill();
      }

      // Plasma lightning arcs OR subtle X-Ray Vision electrical joint sparks
      if (preset.lightningArcs && hand.fingertips.length >= 2) {
        const [r, g, b] = preset.palette[1 % preset.palette.length];
        for (let i = 0; i < hand.fingertips.length - 1; i++) {
          if (Math.random() > 0.38) continue;
          const a = hand.fingertips[i];
          const bTip = hand.fingertips[i + 1];
          this.drawLightningArc(
            a.x * this.width,
            a.y * this.height,
            bTip.x * this.width,
            bTip.y * this.height,
            r,
            g,
            b,
            0.55 * glow,
          );
        }
      } else if (preset.id === 'xray_vision') {
        const jointPairs: [number, number][] = [
          [2, 3], [5, 6], [6, 7], [9, 10], [10, 11], [13, 14], [14, 15], [17, 18],
        ];
        for (const [jA, jB] of jointPairs) {
          if (Math.random() > 0.14) continue;
          const a = hand.landmarks[jA];
          const b = hand.landmarks[jB];
          this.drawLightningArc(
            a.x * this.width,
            a.y * this.height,
            b.x * this.width,
            b.y * this.height,
            103,
            232,
            249,
            0.42 * glow,
          );
        }
      }
    }

    // Two-hand convergence bridge between palms
    if (tracking.hands.length >= 2 && tracking.twoHandInteraction === 'hands_together') {
      const p0 = {
        x: tracking.hands[0].palmCenter.x * this.width,
        y: tracking.hands[0].palmCenter.y * this.height,
      };
      const p1 = {
        x: tracking.hands[1].palmCenter.x * this.width,
        y: tracking.hands[1].palmCenter.y * this.height,
      };
      const [r, g, b] = preset.palette[0];
      for (let k = 0; k < 3; k++) {
        this.drawLightningArc(p0.x, p0.y, p1.x, p1.y, r, g, b, 0.72 * glow);
      }
    }
  }

  private drawLightningArc(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
  ): void {
    const segments = 7;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) return;
    const nx = -dy / len;
    const ny = dx / len;
    const jitter = Math.min(28, len * 0.18);

    this.ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(1, alpha)})`;
    this.ctx.lineWidth = 2.2;
    this.ctx.beginPath();
    this.ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const offset = (Math.random() - 0.5) * 2 * jitter;
      this.ctx.lineTo(x1 + dx * t + nx * offset, y1 + dy * t + ny * offset);
    }
    this.ctx.lineTo(x2, y2);
    this.ctx.stroke();

    this.ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.9, alpha * 0.7)})`;
    this.ctx.lineWidth = 0.9;
    this.ctx.stroke();
  }

  private drawHandSkeletons(hands: TrackedHand[], preset: VisualPreset): void {
    for (const hand of hands) {
      const alphaScale = hand.isOccludedFallback ? 0.35 : 0.65;
      this.ctx.strokeStyle = `rgba(226, 232, 240, ${0.28 * alphaScale})`;
      this.ctx.lineWidth = 1.4;

      for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
        const a = hand.landmarks[aIdx];
        const b = hand.landmarks[bIdx];
        this.ctx.beginPath();
        this.ctx.moveTo(a.x * this.width, a.y * this.height);
        this.ctx.lineTo(b.x * this.width, b.y * this.height);
        this.ctx.stroke();
      }

      hand.landmarks.forEach((lm, idx) => {
        const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
        const x = lm.x * this.width;
        const y = lm.y * this.height;
        this.ctx.fillStyle = isTip
          ? preset.accentHex
          : `rgba(241, 245, 249, ${0.55 * alphaScale})`;
        this.ctx.beginPath();
        this.ctx.arc(x, y, isTip ? 3.8 : 2.1, 0, Math.PI * 2);
        this.ctx.fill();
      });
    }
  }
}
