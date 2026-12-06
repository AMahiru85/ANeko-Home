import { onMounted, onUnmounted, ref, type Ref } from 'vue';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from './media-queries';

type ButtonSpring = { stiffness: number; damping: number; mass?: number };

function sampleSpring(elapsedSeconds: number, initial: number, target: number, velocity: number, config: ButtonSpring) {
  const mass = config.mass ?? 1;
  const dampingRate = config.damping / (2 * mass);
  const displacement = initial - target;
  const discriminant = dampingRate ** 2 - config.stiffness / mass;
  const dampedVelocity = velocity + dampingRate * displacement;
  if (discriminant < -1e-8) {
    const frequency = Math.sqrt(-discriminant);
    const angle = frequency * elapsedSeconds;
    return target + Math.exp(-dampingRate * elapsedSeconds)
      * (displacement * Math.cos(angle) + dampedVelocity / frequency * Math.sin(angle));
  }
  if (discriminant > 1e-8) {
    const root = Math.sqrt(discriminant);
    const slowRate = -dampingRate + root;
    const fastRate = -dampingRate - root;
    const slowDisplacement = (velocity - fastRate * displacement) / (slowRate - fastRate);
    return target + slowDisplacement * Math.exp(slowRate * elapsedSeconds)
      + (displacement - slowDisplacement) * Math.exp(fastRate * elapsedSeconds);
  }
  return target + Math.exp(-dampingRate * elapsedSeconds) * (displacement + dampedVelocity * elapsedSeconds);
}

class ButtonMotionValue {
  private value: number;
  private velocity = 0;
  private frameId = 0;
  private generation = 0;

  constructor(value: number, private update: (value: number) => void) {
    this.value = value;
  }

  set(value: number) {
    this.stop();
    this.value = value;
    this.velocity = 0;
    this.update(value);
  }

  stop() {
    this.generation += 1;
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  spring(target: number, config: ButtonSpring, delaySeconds = 0, onFinish?: () => void) {
    this.stop();
    if (matchMedia(REDUCED_MOTION_QUERY).matches) {
      this.set(target);
      onFinish?.();
      return;
    }
    const initial = this.value;
    const initialVelocity = this.velocity;
    const generation = this.generation;
    const startTime = performance.now() + delaySeconds * 1000;
    const hasSmallDisplacement = Math.abs(target - initial) < 5;
    const step = (now: number) => {
      if (generation !== this.generation) return;
      const elapsedSeconds = (now - startTime) / 1000;
      if (elapsedSeconds < 0) {
        this.frameId = requestAnimationFrame(step);
        return;
      }
      this.value = sampleSpring(elapsedSeconds, initial, target, initialVelocity, config);
      const previousSampleTime = Math.max(0, elapsedSeconds - .005);
      this.velocity = elapsedSeconds > previousSampleTime
        ? (this.value - sampleSpring(previousSampleTime, initial, target, initialVelocity, config)) / (elapsedSeconds - previousSampleTime)
        : initialVelocity;
      const isMoving = Math.abs(this.velocity) > (hasSmallDisplacement ? .01 : 2)
        || Math.abs(target - this.value) > (hasSmallDisplacement ? .005 : .5);
      this.update(this.value);
      if (isMoving) {
        this.frameId = requestAnimationFrame(step);
      } else {
        this.value = target;
        this.velocity = 0;
        this.update(target);
        this.frameId = 0;
        onFinish?.();
      }
    };
    this.frameId = requestAnimationFrame(step);
  }
}

export function useButtonMotion(initialValue: number) {
  const value = ref(initialValue);
  const motion = new ButtonMotionValue(initialValue, nextValue => { value.value = nextValue; });
  onUnmounted(() => motion.stop());
  return { value, motion };
}

const MAGNET_RADIUS_PX = 40;
const MAGNET_SPRING = { stiffness: 150, damping: 12, mass: .1 };
const MAGNET_RELEASE_SPRING = { stiffness: 160, damping: 26, mass: .14 };

export function useButtonMagnet(element: Ref<HTMLElement | null>) {
  const x = useButtonMotion(0);
  const y = useButtonMotion(0);
  let isPointerInRadius = false;
  function reset() {
    if (!isPointerInRadius) return;
    isPointerInRadius = false;
    x.motion.spring(0, MAGNET_RELEASE_SPRING);
    y.motion.spring(0, MAGNET_RELEASE_SPRING);
  }
  function onMouseMove(event: MouseEvent) {
    if (matchMedia(MOBILE_VIEWPORT_QUERY).matches) {
      reset();
      return;
    }
    if (!element.value) return;
    const rect = element.value.getBoundingClientRect();
    const offsetX = event.clientX - (rect.left + rect.width / 2);
    const offsetY = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(offsetX, offsetY);
    if (distance >= MAGNET_RADIUS_PX) {
      reset();
      return;
    }
    const fraction = 1 - distance / MAGNET_RADIUS_PX;
    const falloff = fraction ** 2 * (3 - 2 * fraction);
    isPointerInRadius = true;
    x.motion.spring(offsetX * .15 * falloff, MAGNET_SPRING);
    y.motion.spring(offsetY * .15 * falloff, MAGNET_SPRING);
  }
  onMounted(() => {
    window.addEventListener('mousemove', onMouseMove);
    document.documentElement.addEventListener('mouseleave', reset);
  });
  onUnmounted(() => {
    window.removeEventListener('mousemove', onMouseMove);
    document.documentElement.removeEventListener('mouseleave', reset);
  });
  return { x: x.value, y: y.value };
}

export const BUTTON_ROTATE_SPRING = { stiffness: 200, damping: 20 };
export const EASE_OUT_CUBIC = 'cubic-bezier(.215,.61,.355,1)';
export const EASE_IN_OUT_CIRC = 'cubic-bezier(.785,.135,.15,.86)';
