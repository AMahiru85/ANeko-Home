export type SpringConfig = { stiffness: number; damping: number; mass?: number };

// Prepare the closed-form curve once per spring rather than once per sample.
export function springCurve(initial: number, target: number, velocity: number, config: SpringConfig) {
  const mass = config.mass ?? 1;
  const dampingRate = config.damping / (2 * mass);
  const displacement = initial - target;
  const discriminant = dampingRate ** 2 - config.stiffness / mass;
  const dampedVelocity = velocity + dampingRate * displacement;
  if (discriminant < -1e-8) {
    const frequency = Math.sqrt(-discriminant);
    const waveSpeed = dampedVelocity / frequency;
    return (seconds: number) => {
      const angle = frequency * seconds;
      return target + Math.exp(-dampingRate * seconds)
        * (displacement * Math.cos(angle) + waveSpeed * Math.sin(angle));
    };
  }
  if (discriminant > 1e-8) {
    const root = Math.sqrt(discriminant);
    const slowRate = -dampingRate + root;
    const fastRate = -dampingRate - root;
    const slowDisplacement = (velocity - fastRate * displacement) / (slowRate - fastRate);
    return (seconds: number) => target + slowDisplacement * Math.exp(slowRate * seconds)
      + (displacement - slowDisplacement) * Math.exp(fastRate * seconds);
  }
  return (seconds: number) => target + Math.exp(-dampingRate * seconds) * (displacement + dampedVelocity * seconds);
}

export function springSpeed(sample: (seconds: number) => number, elapsed: number, value: number, initial = 0) {
  const previous = Math.max(0, elapsed - .005);
  return elapsed > previous ? (value - sample(previous)) / (elapsed - previous) : initial;
}

export function springMoving(distance: number, speed: number, fine: boolean) {
  return Math.abs(speed) > (fine ? .01 : 2) || Math.abs(distance) > (fine ? .005 : .5);
}
