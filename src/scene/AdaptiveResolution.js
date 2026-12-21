// Samples arrive about twice a second. Require sustained changes to avoid
// reallocating WebGL targets for isolated stalls or after a hidden tab resumes.
export class AdaptiveResolution {
  scale = 1;
  slow = 0;
  fast = 0;

  sample(fps, elapsedMs) {
    const valid = elapsedMs <= 1000;
    this.slow = valid && fps < 46 ? this.slow + 1 : 0;
    this.fast = valid && fps >= 58 ? this.fast + 1 : 0;
    if (this.slow < 3 && this.fast < 12) return false;

    const previous = this.scale;
    this.scale = Math.max(0.6, Math.min(1, previous + (this.slow ? -0.1 : 0.1)));
    this.scale = Math.round(this.scale * 10) / 10;
    this.slow = this.fast = 0;
    return this.scale !== previous;
  }
}
