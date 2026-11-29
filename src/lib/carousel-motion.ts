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
  radius: 325,
  falloffExponent: 1.1,
  spring: { stiffness: 70, damping: 24, mass: .28 },
  releaseSpring: { stiffness: 140, damping: 26, mass: .14 },
};

export function getCardMagneticTarget(offsetX: number, offsetY: number) {
  const distance = Math.hypot(offsetX, offsetY);
  if (distance >= CARD_MAGNET.radius) return null;

  const remaining = 1 - distance / CARD_MAGNET.radius;
  const falloff = Math.pow(remaining * remaining * (3 - 2 * remaining), CARD_MAGNET.falloffExponent);
  return {
    x: -offsetX * CARD_MAGNET.strength * falloff,
    y: -offsetY * CARD_MAGNET.strength * falloff,
  };
}

export class MotionValue {
  value: number;
  moving = false;
  private target: number;
  private start: number;
  private velocity = 0;
  private initialVelocity = 0;
  private elapsed = 0;
  private tweenDuration = 0;
  private tweenEasing = CAROUSEL_EASING;
  private mode: 'spring' | 'tween' = 'spring';
  private useFineThresholds = false;
  private springParameters = CAROUSEL_SPRING;

  constructor(value: number) {
    this.value = this.target = this.start = value;
  }

  set(value: number) {
    this.value = this.target = this.start = value;
    this.velocity = 0;
    this.moving = false;
  }

  spring(target: number, parameters = CAROUSEL_SPRING, restart = false) {
    if (!restart && this.moving && this.mode === 'spring' && this.target === target && this.springParameters === parameters) return;

    this.start = this.value;
    this.initialVelocity = this.velocity;
    this.target = target;
    this.springParameters = parameters;
    this.elapsed = 0;
    this.mode = 'spring';
    this.useFineThresholds = Math.abs(target - this.start) < 5;
    this.moving = this.start !== target || this.velocity !== 0;
  }

  tween(target: number, seconds: number, easing = CAROUSEL_EASING) {
    // An unchanged target must keep its original timing when the intro moves to the next stage.
    if (this.mode === 'tween' && this.target === target) return;

    this.start = this.value;
    this.target = target;
    this.elapsed = 0;
    this.tweenDuration = seconds;
    this.tweenEasing = easing;
    this.mode = 'tween';
    this.moving = this.start !== target;
    if (seconds <= 0) this.set(target);
  }

  private sampleSpring(seconds: number) {
    const { stiffness, damping, mass } = this.springParameters;
    const omega = Math.sqrt(stiffness / mass);
    const alpha = damping / (2 * mass);
    const ratio = damping / (2 * Math.sqrt(stiffness * mass));
    const displacement = this.start - this.target;

    if (ratio < 1) {
      const frequency = omega * Math.sqrt(1 - ratio * ratio);
      return this.target + Math.exp(-alpha * seconds) * (displacement * Math.cos(frequency * seconds)
        + (this.initialVelocity + alpha * displacement) / frequency * Math.sin(frequency * seconds));
    }
    if (ratio === 1) {
      return this.target + Math.exp(-omega * seconds) * (displacement + (this.initialVelocity + omega * displacement) * seconds);
    }
    const frequency = omega * Math.sqrt(ratio * ratio - 1);
    const hyperbolicTime = Math.min(frequency * seconds, 300);
    return this.target + Math.exp(-alpha * seconds) * (displacement * Math.cosh(hyperbolicTime)
      + (this.initialVelocity + alpha * displacement) / frequency * Math.sinh(hyperbolicTime));
  }

  step(deltaSeconds: number) {
    if (!this.moving || deltaSeconds <= 0) return;
    const previous = this.value;
    this.elapsed += deltaSeconds;

    if (this.mode === 'tween') {
      const progress = Math.min(1, this.elapsed / this.tweenDuration);
      this.value = this.start + (this.target - this.start) * this.tweenEasing(progress);
      this.moving = progress < 1;
    } else {
      this.value = this.sampleSpring(this.elapsed);
      const previousSampleTime = Math.max(0, this.elapsed - .005);
      const { stiffness, damping, mass } = this.springParameters;
      const underdamped = damping / (2 * Math.sqrt(stiffness * mass)) < 1;
      const speed = underdamped
        ? Math.abs((this.value - this.sampleSpring(previousSampleTime)) / (this.elapsed - previousSampleTime))
        : 0;
      this.moving = speed > (this.useFineThresholds ? .01 : 2)
        || Math.abs(this.target - this.value) > (this.useFineThresholds ? .005 : .5);
      if (!this.moving) this.value = this.target;
    }
    this.velocity = this.moving ? (this.value - previous) / deltaSeconds : 0;
  }
}

declare global {
  interface Window {
    __gabrielCarouselCursor?: number;
  }
}
