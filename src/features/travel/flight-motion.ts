const FLIGHT_SETTINGS = {
  entryDelayMs: 400,
  entryDurationMs: 1450,
  planeScale: .3,
  restZ: -1.15,
  verticalTravel: .27,
} as const;

const SCROLL_SENSITIVITY = .0115;
const SCROLL_DAMPING = 7;
const AUTO_SCROLL_SPEED = 1.4;
const DESTINATION_SWAY_DURATION_SECONDS = 4.1;
const MAX_FRAME_SECONDS = .05;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const damp = (value: number, target: number, rate: number, deltaSeconds: number) =>
  target + (value - target) * Math.exp(-rate * deltaSeconds);
const interpolate = (from: number, to: number, progress: number) => from + (to - from) * progress;

export function smoothStep(value: number) {
  const progress = clamp(value, 0, 1);
  return progress * progress * (3 - 2 * progress);
}

function smootherStep(value: number) {
  const progress = clamp(value, 0, 1);
  return progress * progress * progress * (progress * (progress * 6 - 15) + 10);
}

export function applyPointerDeadZone(value: number) {
  const magnitude = Math.abs(value);
  if (magnitude <= .03) return 0;
  return clamp((magnitude - .03) / .97 * Math.sign(value), -.88, .88);
}

class FlightSpring {
  velocity = 0;

  constructor(public value = 0) {}

  step(target: number, timeStep: number, frequencyHz: number, damping = 1) {
    const angularFrequency = Math.max(.0001, frequencyHz) * Math.PI * 2;
    const dampingTerm = 1 + 2 * timeStep * Math.max(0, damping) * angularFrequency;
    const accelerationTerm = timeStep * angularFrequency * angularFrequency;
    const positionTerm = timeStep * accelerationTerm;
    const denominator = dampingTerm + positionTerm;
    const nextValue = (dampingTerm * this.value + timeStep * this.velocity + positionTerm * target) / denominator;
    this.velocity = (this.velocity + accelerationTerm * (target - this.value)) / denominator;
    this.value = nextValue;
    return nextValue;
  }
}

export class FlightMotion {
  scrollPosition = 0;
  scrollVelocity = 0;

  private scrollTarget = 0;
  private scrollDirection = 1;
  private elapsedSeconds = 0;
  private pointerX = 0;
  private pointerY = 0;
  private readonly followX = new FlightSpring();
  private readonly followY = new FlightSpring();
  private readonly bank = new FlightSpring();
  private readonly pitch = new FlightSpring();
  private readonly pressure = new FlightSpring();
  private readonly speed = new FlightSpring();
  private readonly scrollBank = new FlightSpring();
  private readonly scrollPitch = new FlightSpring();
  private readonly size = new FlightSpring(1);
  private swayX = 0;
  private swayBank = 0;
  private swaySize = 1;
  private destinationIndex = -1;
  private destinationSwayAt = -100;
  private lastDestinationChangeTime = -100;

  setPointer(x: number, y: number) {
    this.pointerX = x;
    this.pointerY = y;
  }

  scrollBy(deltaPixels: number) {
    if (deltaPixels) this.scrollDirection = Math.sign(deltaPixels);
    this.scrollTarget += deltaPixels * SCROLL_SENSITIVITY;
  }

  changeDestination(index: number) {
    if (index === this.destinationIndex) return;
    if (this.destinationIndex !== -1 && this.elapsedSeconds - this.lastDestinationChangeTime > DESTINATION_SWAY_DURATION_SECONDS) {
      this.destinationSwayAt = this.elapsedSeconds + .42;
      this.lastDestinationChangeTime = this.elapsedSeconds;
    }
    this.destinationIndex = index;
  }

  resetEntry() {
    this.elapsedSeconds = 0;
  }

  step(frameSeconds: number, viewportWidth: number, viewportHeight: number, isMobile: boolean, reduceMotion: boolean) {
    const deltaSeconds = clamp(frameSeconds, 0, MAX_FRAME_SECONDS);
    this.elapsedSeconds += deltaSeconds;
    if (!reduceMotion) this.scrollTarget += AUTO_SCROLL_SPEED * deltaSeconds * this.scrollDirection;
    const previousScroll = this.scrollPosition;
    this.scrollPosition = damp(this.scrollPosition, this.scrollTarget, SCROLL_DAMPING, deltaSeconds);
    const scrollVelocity = deltaSeconds ? (this.scrollPosition - previousScroll) / deltaSeconds : 0;
    this.scrollVelocity = clamp(damp(this.scrollVelocity, scrollVelocity, SCROLL_DAMPING, deltaSeconds), -44, 44);

    const horizontalRange = viewportWidth * .2 * .58;
    const verticalRange = viewportHeight * .2 * 2 * FLIGHT_SETTINGS.verticalTravel;
    const followsPointer = !isMobile && !reduceMotion;
    this.followX.step(followsPointer ? this.pointerX * horizontalRange : 0, deltaSeconds, .486, 1.2);
    this.followY.step(followsPointer ? this.pointerY * verticalRange : 0, deltaSeconds, .486, 1.2);
    const horizontalTurn = Math.tanh(this.followX.velocity / Math.max(horizontalRange, .00001) * 1.1);
    const verticalTurn = Math.tanh(this.followY.velocity / Math.max(verticalRange, .00001) * 1.1 * .82);
    const bankTarget = -horizontalTurn * .59;
    const increasingBank = Math.abs(bankTarget) > Math.abs(this.bank.value) + .0001;
    this.bank.step(bankTarget, deltaSeconds, increasingBank ? .9 : 1.55, 1.12);
    this.pitch.step(verticalTurn * .59 * .08, deltaSeconds, 1.9375, 1.15);

    const pressure = clamp(this.pressure.step(smoothStep(Math.abs(this.scrollVelocity) * .118), deltaSeconds, 1.6325, 1.05), 0, 1);
    this.speed.step(Math.abs(this.scrollVelocity) < .02 ? 0 : Math.tanh(this.scrollVelocity * .085), deltaSeconds, 1.15, 1.15);
    const windTime = this.elapsedSeconds * .73;
    const shakeTime = windTime * 1.15;
    this.scrollBank.step(clamp(this.speed.velocity * .085, -.12, .12) + pressure * (Math.sin(windTime * .52) * .038 + Math.sin(windTime * .91 + 1.2) * .016), deltaSeconds, 2.1);
    this.scrollPitch.step(-pressure * .028 - clamp(this.pressure.velocity * .012, -.04, .04) + pressure * Math.sin(windTime * .68 + .4) * .012, deltaSeconds, 1.9, 1.05);
    this.size.step(interpolate(1, .84, pressure), deltaSeconds, 1.3, 1.1);

    const swayElapsedSeconds = this.elapsedSeconds - this.destinationSwayAt;
    const swayProgress = swayElapsedSeconds >= 0 && swayElapsedSeconds < DESTINATION_SWAY_DURATION_SECONDS
      ? smootherStep(swayElapsedSeconds / DESTINATION_SWAY_DURATION_SECONDS)
      : 0;
    const arc = Math.sin(Math.PI * swayProgress);
    const swayAngle = Math.PI * 2 * swayProgress;
    const swayCosine = Math.cos(swayAngle);
    this.swayX = damp(this.swayX, .8 * Math.sin(swayAngle), 12, deltaSeconds);
    this.swayBank = damp(this.swayBank, (swayCosine >= 0 ? -.57 : -.59) * swayCosine * arc, 13, deltaSeconds);
    this.swaySize = damp(this.swaySize, interpolate(1, .76, arc), 11, deltaSeconds);

    const entryElapsedMs = this.elapsedSeconds * 1000 - FLIGHT_SETTINGS.entryDelayMs;
    const entryProgress = reduceMotion ? 1 : clamp(entryElapsedMs / FLIGHT_SETTINGS.entryDurationMs, 0, 1);
    const entry = 1 - (1 - entryProgress) ** 2.4;
    const windStrength = interpolate(1, .42, pressure);
    const shakeStrength = interpolate(1, .22, pressure);
    const windX = (Math.sin(windTime * 1.85) * .045 + Math.sin(windTime * .73) * .018) * interpolate(1, .56, arc * arc);
    const windY = Math.sin(windTime * 1.42) * .035 + Math.cos(windTime * .61) * .015;
    const shakePitch = .9 * (Math.sin(shakeTime * 4.23 + .6) * .018 + Math.cos(shakeTime * 8.15) * .009);
    const shakeYaw = .9 * (Math.sin(shakeTime * 3.95) * .012 + Math.sin(shakeTime * 7.4 + .3) * .006);
    const shakeBank = .9 * (Math.sin(shakeTime * 3.71) * .024 + Math.sin(shakeTime * 6.47 + 1.1) * .014 + Math.sin(shakeTime * 11.3) * .007);
    const jitterX = .9 * .014 * (Math.sin(shakeTime * 4.35) * .55 + Math.sin(shakeTime * 7.8 + .5) * .35);
    const jitterY = .9 * .011 * (Math.sin(shakeTime * 3.6 + .2) * .5 + Math.cos(shakeTime * 6.9) * .3);

    return {
      visible: reduceMotion || entryElapsedMs >= 0,
      followX: this.followX.value,
      followY: this.followY.value,
      x: interpolate(0, windX * windStrength + pressure * (Math.sin(windTime * .44) * .022 + Math.sin(windTime * .97 + .8) * .01), entry) + this.swayX + jitterX * shakeStrength,
      y: interpolate(-6.16, windY * windStrength + pressure * (Math.sin(windTime * .78) * .018 + Math.sin(windTime * 1.35 + .6) * .007), entry) - .1 + jitterY * shakeStrength,
      z: interpolate(-1.75, FLIGHT_SETTINGS.restZ, entry),
      pitch: interpolate(.78, Math.sin(windTime * 1.22) * .055 * 1.6 * windStrength + shakePitch * shakeStrength + this.scrollPitch.value + this.pitch.value, entry),
      yaw: interpolate(0, Math.sin(windTime * .88) * .035 * 1.6 * windStrength + shakeYaw * shakeStrength, entry),
      bank: interpolate(0, Math.sin(windTime * 1.68) * .085 * 1.6 * windStrength + this.swayBank + shakeBank * shakeStrength + this.scrollBank.value + this.bank.value, entry),
      scale: FLIGHT_SETTINGS.planeScale * clamp(this.size.value, .5, 1.15) * this.swaySize,
      trailStrength: reduceMotion ? 0 : clamp(Math.sin(entryProgress * Math.PI) + pressure * .55 + arc + Math.abs(horizontalTurn) * .92 + Math.abs(verticalTurn) * .28, 0, 1),
    };
  }
}
