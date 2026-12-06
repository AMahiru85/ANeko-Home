function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const sample = (time: number, first: number, second: number) =>
    3 * first * (1 - time) ** 2 * time + 3 * second * (1 - time) * time * time + time ** 3;

  return (progress: number) => {
    if (progress <= 0 || progress >= 1) return Math.max(0, Math.min(1, progress));
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 24; iteration++) {
      const midpoint = (low + high) / 2;
      if (sample(midpoint, x1, x2) < progress) low = midpoint;
      else high = midpoint;
    }
    return sample((low + high) / 2, y1, y2);
  };
}

const CAROUSEL_EASING = cubicBezier(.32, 0, 0, 1);
export const CAROUSEL_OPACITY_EASING = cubicBezier(.25, .1, .35, 1);
export const CAROUSEL_ROUTE_EASING = cubicBezier(.22, 1, .36, 1);

type SpringParameters = { stiffness: number; damping: number; mass: number };
const CAROUSEL_SPRING: SpringParameters = { stiffness: 190, damping: 18, mass: 1 };
export const CARD_MAGNET = {
  strength: .095,
  radiusPx: 325,
  falloffExponent: 1.1,
  spring: { stiffness: 70, damping: 24, mass: .28 },
  releaseSpring: { stiffness: 140, damping: 26, mass: .14 },
};

export function getCardMagneticTarget(offsetXPx: number, offsetYPx: number) {
  const distancePx = Math.hypot(offsetXPx, offsetYPx);
  if (distancePx >= CARD_MAGNET.radiusPx) return null;

  const remaining = 1 - distancePx / CARD_MAGNET.radiusPx;
  const falloff = Math.pow(remaining * remaining * (3 - 2 * remaining), CARD_MAGNET.falloffExponent);
  return {
    x: -offsetXPx * CARD_MAGNET.strength * falloff,
    y: -offsetYPx * CARD_MAGNET.strength * falloff,
  };
}

export class MotionValue {
  value: number;
  isMoving = false;
  private target: number;
  private startValue: number;
  private velocity = 0;
  private initialVelocity = 0;
  private elapsedSeconds = 0;
  private tweenDurationSeconds = 0;
  private tweenEasing = CAROUSEL_EASING;
  private mode: 'spring' | 'tween' = 'spring';
  private usesFineThresholds = false;
  private springParameters = CAROUSEL_SPRING;

  constructor(value: number) {
    this.value = this.target = this.startValue = value;
  }

  set(value: number) {
    this.value = this.target = this.startValue = value;
    this.velocity = 0;
    this.isMoving = false;
  }

  spring(target: number, parameters = CAROUSEL_SPRING, shouldRestart = false) {
    if (!shouldRestart && this.isMoving && this.mode === 'spring' && this.target === target && this.springParameters === parameters) return;

    this.startValue = this.value;
    this.initialVelocity = this.velocity;
    this.target = target;
    this.springParameters = parameters;
    this.elapsedSeconds = 0;
    this.mode = 'spring';
    this.usesFineThresholds = Math.abs(target - this.startValue) < 5;
    this.isMoving = this.startValue !== target || this.velocity !== 0;
  }

  tween(target: number, durationSeconds: number, easing = CAROUSEL_EASING) {
    // An unchanged target must keep its original timing when the intro moves to the next stage.
    if (this.mode === 'tween' && this.target === target) return;

    this.startValue = this.value;
    this.target = target;
    this.elapsedSeconds = 0;
    this.tweenDurationSeconds = durationSeconds;
    this.tweenEasing = easing;
    this.mode = 'tween';
    this.isMoving = this.startValue !== target;
    if (durationSeconds <= 0) this.set(target);
  }

  private sampleSpring(seconds: number) {
    const { stiffness, damping, mass } = this.springParameters;
    const naturalFrequency = Math.sqrt(stiffness / mass);
    const decayRate = damping / (2 * mass);
    const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));
    const displacement = this.startValue - this.target;

    if (dampingRatio < 1) {
      const frequency = naturalFrequency * Math.sqrt(1 - dampingRatio * dampingRatio);
      return this.target + Math.exp(-decayRate * seconds) * (displacement * Math.cos(frequency * seconds)
        + (this.initialVelocity + decayRate * displacement) / frequency * Math.sin(frequency * seconds));
    }
    if (dampingRatio === 1) {
      return this.target + Math.exp(-naturalFrequency * seconds)
        * (displacement + (this.initialVelocity + naturalFrequency * displacement) * seconds);
    }
    const frequency = naturalFrequency * Math.sqrt(dampingRatio * dampingRatio - 1);
    const hyperbolicTime = Math.min(frequency * seconds, 300);
    return this.target + Math.exp(-decayRate * seconds) * (displacement * Math.cosh(hyperbolicTime)
      + (this.initialVelocity + decayRate * displacement) / frequency * Math.sinh(hyperbolicTime));
  }

  step(deltaSeconds: number) {
    if (!this.isMoving || deltaSeconds <= 0) return;
    const previousValue = this.value;
    this.elapsedSeconds += deltaSeconds;

    if (this.mode === 'tween') {
      const progress = Math.min(1, this.elapsedSeconds / this.tweenDurationSeconds);
      this.value = this.startValue + (this.target - this.startValue) * this.tweenEasing(progress);
      this.isMoving = progress < 1;
    } else {
      this.value = this.sampleSpring(this.elapsedSeconds);
      const previousSampleSeconds = Math.max(0, this.elapsedSeconds - .005);
      const { stiffness, damping, mass } = this.springParameters;
      const isUnderdamped = damping / (2 * Math.sqrt(stiffness * mass)) < 1;
      const speed = isUnderdamped
        ? Math.abs((this.value - this.sampleSpring(previousSampleSeconds)) / (this.elapsedSeconds - previousSampleSeconds))
        : 0;
      this.isMoving = speed > (this.usesFineThresholds ? .01 : 2)
        || Math.abs(this.target - this.value) > (this.usesFineThresholds ? .005 : .5);
      if (!this.isMoving) this.value = this.target;
    }
    this.velocity = this.isMoving ? (this.value - previousValue) / deltaSeconds : 0;
  }
}
