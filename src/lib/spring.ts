export type SpringConfig = { stiffness: number; damping: number; mass?: number };

// Closed-form displacement for underdamped, overdamped and critically damped springs.
export function sampleSpring(seconds: number, initial: number, target: number, velocity: number, config: SpringConfig) {
  const mass = config.mass ?? 1;
  const dampingRate = config.damping / (2 * mass);
  const displacement = initial - target;
  const discriminant = dampingRate ** 2 - config.stiffness / mass;
  const dampedVelocity = velocity + dampingRate * displacement;
  if (discriminant < -1e-8) {
    const frequency = Math.sqrt(-discriminant);
    const angle = frequency * seconds;
    return target + Math.exp(-dampingRate * seconds)
      * (displacement * Math.cos(angle) + dampedVelocity / frequency * Math.sin(angle));
  }
  if (discriminant > 1e-8) {
    const root = Math.sqrt(discriminant);
    const slowRate = -dampingRate + root;
    const fastRate = -dampingRate - root;
    const slowDisplacement = (velocity - fastRate * displacement) / (slowRate - fastRate);
    return target + slowDisplacement * Math.exp(slowRate * seconds)
      + (displacement - slowDisplacement) * Math.exp(fastRate * seconds);
  }
  return target + Math.exp(-dampingRate * seconds) * (displacement + dampedVelocity * seconds);
}

export function springMoving(distance: number, speed: number, fine: boolean) {
  return Math.abs(speed) > (fine ? .01 : 2) || Math.abs(distance) > (fine ? .005 : .5);
}
