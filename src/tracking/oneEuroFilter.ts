/**
 * One-Euro Filter for smooth, low-latency real-time signal filtering.
 * Minimizes jitter when hands are steady while keeping fast motion responsive.
 */
class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  public filterWithAlpha(value: number, alpha: number): number {
    if (this.y === null || this.s === null) {
      this.y = value;
      this.s = value;
      return value;
    }
    this.y = value;
    this.s = alpha * value + (1 - alpha) * this.s;
    return this.s;
  }

  public lastValue(): number {
    return this.s ?? 0;
  }

  public reset(): void {
    this.y = null;
    this.s = null;
  }
}

export class OneEuroFilter {
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private lastTime: number | null = null;

  private computeAlpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * Math.max(cutoff, 0.001));
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-5));
  }

  public filter(
    value: number,
    timestampSec: number,
    minCutoff = 1.2,
    beta = 0.04,
    dCutoff = 1.0,
  ): number {
    if (this.lastTime === null) {
      this.lastTime = timestampSec;
      this.dxFilter.filterWithAlpha(0, 1);
      return this.xFilter.filterWithAlpha(value, 1);
    }

    const dt = Math.max(timestampSec - this.lastTime, 1 / 240);
    this.lastTime = timestampSec;

    const prevX = this.xFilter.lastValue();
    const dx = (value - prevX) / dt;
    const edx = this.dxFilter.filterWithAlpha(dx, this.computeAlpha(dCutoff, dt));
    const cutoff = minCutoff + beta * Math.abs(edx);

    return this.xFilter.filterWithAlpha(value, this.computeAlpha(cutoff, dt));
  }

  public reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
  }
}

export class LandmarkSmootherSet {
  private filters: {x: OneEuroFilter; y: OneEuroFilter; z: OneEuroFilter}[] = Array.from(
    {length: 21},
    () => ({
      x: new OneEuroFilter(),
      y: new OneEuroFilter(),
      z: new OneEuroFilter(),
    }),
  );

  public smooth(
    landmarks: {x: number; y: number; z: number}[],
    timestampSec: number,
    smoothingAmount: number,
  ): {x: number; y: number; z: number}[] {
    // Map smoothingAmount (0.0 - 0.95) to One-Euro parameters:
    // High smoothing => lower minCutoff (removes jitter) & tuned beta (keeps fast swings snappy)
    const clamped = Math.max(0, Math.min(0.95, smoothingAmount));
    const minCutoff = 0.65 + (1 - clamped) * 6.5;
    const beta = 0.015 + (1 - clamped) * 0.25;

    return landmarks.map((lm, i) => {
      const f = this.filters[i];
      return {
        x: f.x.filter(lm.x, timestampSec, minCutoff, beta),
        y: f.y.filter(lm.y, timestampSec, minCutoff, beta),
        z: f.z.filter(lm.z, timestampSec, minCutoff, beta * 0.6),
      };
    });
  }

  public reset(): void {
    for (const f of this.filters) {
      f.x.reset();
      f.y.reset();
      f.z.reset();
    }
  }
}
