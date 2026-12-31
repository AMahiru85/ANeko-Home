import { sampleSpring, springMoving } from '../../lib/spring';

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

const CAROUSEL_SPRING = { stiffness: 190, damping: 18, mass: 1 };
export const CARD_MAGNET = {
  strength: .095,
  radiusPx: 325,
  falloffExponent: 1.1,
  spring: { stiffness: 70, damping: 24, mass: .28 },
  releaseSpring: { stiffness: 140, damping: 26, mass: .14 },
};

export function cardMagnet(dx: number, dy: number) {
  const distance = Math.hypot(dx, dy);
  if (distance >= CARD_MAGNET.radiusPx) return null;

  const remaining = 1 - distance / CARD_MAGNET.radiusPx;
  const falloff = Math.pow(remaining * remaining * (3 - 2 * remaining), CARD_MAGNET.falloffExponent);
  return {
    x: -dx * CARD_MAGNET.strength * falloff,
    y: -dy * CARD_MAGNET.strength * falloff,
  };
}

export class MotionValue {
  value: number;
  isMoving = false;
  private target: number;
  private start: number;
  private velocity = 0;
  private startSpeed = 0;
  private elapsedSeconds = 0;
  private tweenDurationSeconds = 0;
  private tweenEasing = CAROUSEL_EASING;
  private mode: 'spring' | 'tween' = 'spring';
  private fine = false;
  private config = CAROUSEL_SPRING;

  constructor(value: number) {
    this.value = this.target = this.start = value;
  }

  set(value: number) {
    this.value = this.target = this.start = value;
    this.velocity = 0;
    this.isMoving = false;
  }

  spring(target: number, parameters = CAROUSEL_SPRING, restart = false) {
    if (!restart && this.isMoving && this.mode === 'spring' && this.target === target && this.config === parameters) return;

    this.start = this.value;
    this.startSpeed = this.velocity;
    this.target = target;
    this.config = parameters;
    this.elapsedSeconds = 0;
    this.mode = 'spring';
    this.fine = Math.abs(target - this.start) < 5;
    this.isMoving = this.start !== target || this.velocity !== 0;
  }

  tween(target: number, durationSeconds: number, easing = CAROUSEL_EASING) {
    // An unchanged target must keep its original timing when the intro moves to the next stage.
    if (this.mode === 'tween' && this.target === target) return;

    this.start = this.value;
    this.target = target;
    this.elapsedSeconds = 0;
    this.tweenDurationSeconds = durationSeconds;
    this.tweenEasing = easing;
    this.mode = 'tween';
    this.isMoving = this.start !== target;
    if (durationSeconds <= 0) this.set(target);
  }

  private sampleSpring(seconds: number) {
    return sampleSpring(seconds, this.start, this.target, this.startSpeed, this.config);
  }

  step(deltaSeconds: number) {
    if (!this.isMoving || deltaSeconds <= 0) return;
    const previousValue = this.value;
    this.elapsedSeconds += deltaSeconds;

    if (this.mode === 'tween') {
      const progress = Math.min(1, this.elapsedSeconds / this.tweenDurationSeconds);
      this.value = this.start + (this.target - this.start) * this.tweenEasing(progress);
      this.isMoving = progress < 1;
    } else {
      this.value = this.sampleSpring(this.elapsedSeconds);
      const previousSample = Math.max(0, this.elapsedSeconds - .005);
      const { stiffness, damping, mass } = this.config;
      const isUnderdamped = damping / (2 * Math.sqrt(stiffness * mass)) < 1;
      const speed = isUnderdamped
        ? (this.value - this.sampleSpring(previousSample)) / (this.elapsedSeconds - previousSample)
        : 0;
      this.isMoving = springMoving(this.target - this.value, speed, this.fine);
      if (!this.isMoving) this.value = this.target;
    }
    this.velocity = this.isMoving ? (this.value - previousValue) / deltaSeconds : 0;
  }
}
