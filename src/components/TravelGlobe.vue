<script lang="ts">
const orbitState = { angle: 0, elapsedSeconds: 0, bank: 0, globeRotation: 2.2 };
</script>
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { AUTHOR_ROUTE_CHANGE_EVENT } from '../lib/author-route-event';
import { loadGlobeAssets } from '../lib/home-assets';
import { useLanguage } from '../lib/language';
import { isAboutPath, type Language } from '../lib/locale';
import { MOBILE_VIEWPORT_QUERY, REDUCED_MOTION_QUERY } from '../lib/media-queries';
import { loadTravelPlane } from '../lib/travel-plane-model';

const ORBIT_RADIUS = 1.3;
const ORBIT_INCLINATION = .2;
const ORBIT_INCLINATION_SINE = Math.sin(ORBIT_INCLINATION);
const ORBIT_INCLINATION_COSINE = Math.cos(ORBIT_INCLINATION);
const BASE_ORBIT_SPEED = .4;
const MAX_SCROLL_BOOST = 15;
const MAGNET_RADIUS_PX = 325;

const props = defineProps<{ initialLanguage: Language }>();
const { t: translateLabel } = useLanguage(props.initialLanguage);
const canvas = ref<HTMLCanvasElement>();
const isPlaneReady = ref(false);
let isDisposed = false;
let release: (() => void) | undefined;

onMounted(async () => {
  const element = canvas.value;
  if (!element) return;
  const assets = await loadGlobeAssets().catch(() => undefined);
  if (isDisposed || !assets) return;
  const [THREE] = assets;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 100);
  camera.position.z = 2.8;
  const renderer = new THREE.WebGLRenderer({ canvas: element, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  scene.add(new THREE.AmbientLight(0xfaf8f5, 1.1));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2);
  keyLight.position.set(-4, 3, 5);
  scene.add(keyLight);

  const world = new THREE.Group();
  world.scale.setScalar(.6);
  scene.add(world);
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 64),
    new THREE.MeshBasicMaterial({ color: 0x9aa39f, wireframe: true, transparent: true, opacity: .26 }),
  );
  globe.rotation.set(.2, orbitState.globeRotation, 0);
  world.add(globe);
  // An invisible sphere hides the aircraft while it passes behind the globe.
  const occluder = new THREE.Mesh(new THREE.SphereGeometry(.995, 48, 48), new THREE.MeshBasicMaterial({ colorWrite: false }));
  occluder.renderOrder = -1;
  world.add(occluder);
  const dots = new THREE.Points(
    new THREE.SphereGeometry(1.015, 32, 32),
    new THREE.PointsMaterial({ color: 0x0a0a0a, size: .018, transparent: true, opacity: .6 }),
  );
  world.add(dots);
  const planeOrbit = new THREE.Group();
  planeOrbit.scale.setScalar(.06);
  world.add(planeOrbit);
  const shadowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: { uOpacity: { value: .2 * (1 - .3 * .8) } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 uv = (vUv - vec2(.5)) * 2.;
        float body = length(uv * vec2(3.5, 1.)) - .3;
        float wings = length(vec2(uv.x, uv.y - .05) * vec2(.65, 5.)) - .3;
        float tail = length(vec2(uv.x, uv.y + .38) * vec2(1.8, 8.)) - .25;
        float blend = .1;
        float shadowDistance = -blend * log(exp(-body / blend) + exp(-wings / blend) + exp(-tail / blend));
        float alpha = smoothstep(1., -.75, shadowDistance) * uOpacity;
        gl_FragColor = vec4(0., 0., 0., alpha);
      }
    `,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMaterial);
  shadow.scale.setScalar(.15 * (1 + .3 * 1.5));
  world.add(shadow);
  let disposePlane: (() => void) | undefined;

  const orbitPosition = new THREE.Vector3();
  const orbitTangent = new THREE.Vector3();
  const radialDirection = new THREE.Vector3();
  const planeUp = new THREE.Vector3();
  const shadowSide = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const orientation = new THREE.Matrix4();
  const targetRotation = new THREE.Quaternion();
  const bankRotation = new THREE.Quaternion();
  const pointerOffset = { x: 0, y: 0 };
  const magnet = { x: 0, y: 0, velocityX: 0, velocityY: 0 };
  const reduceMotion = matchMedia(REDUCED_MOTION_QUERY).matches;
  const isMobile = matchMedia(MOBILE_VIEWPORT_QUERY).matches;
  let frameId = 0;
  let lastFrameAt = performance.now();
  let scrollBoost = 0;
  let scrollImpulse = 0;
  let isActive = false;
  let isIntersecting = true;
  let lastScrollY = window.scrollY;
  let isAboutRoute = isAboutPath(location.pathname);

  function placePlane(rotationBlend = 1) {
    const { angle, bank } = orbitState;
    const tilt = .1 - angle * .16;
    const orbitX = Math.cos(angle) * ORBIT_RADIUS;
    const orbitZ = Math.sin(angle) * ORBIT_RADIUS;
    const orbitY = orbitZ * ORBIT_INCLINATION_SINE;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    orbitPosition.set(
      orbitX * cosTilt - orbitY * sinTilt,
      orbitX * sinTilt + orbitY * cosTilt,
      orbitZ * ORBIT_INCLINATION_COSINE,
    );
    planeOrbit.position.copy(orbitPosition);

    const tangentX = -orbitZ;
    const tangentZ = orbitX;
    const tangentY = tangentZ * ORBIT_INCLINATION_SINE;
    orbitTangent.set(
      tangentX * cosTilt - tangentY * sinTilt,
      tangentX * sinTilt + tangentY * cosTilt,
      tangentZ * ORBIT_INCLINATION_COSINE,
    ).normalize();
    radialDirection.copy(orbitPosition).normalize();
    bankRotation.setFromAxisAngle(orbitTangent, bank);
    planeUp.copy(radialDirection).applyQuaternion(bankRotation).normalize();
    direction.copy(orbitPosition).add(orbitTangent);
    orientation.lookAt(orbitPosition, direction, planeUp);
    targetRotation.setFromRotationMatrix(orientation);
    planeOrbit.quaternion.slerp(targetRotation, rotationBlend);

    shadow.position.copy(radialDirection).multiplyScalar(1.005);
    direction.copy(orbitTangent).addScaledVector(radialDirection, -orbitTangent.dot(radialDirection)).normalize();
    shadowSide.crossVectors(direction, radialDirection).normalize();
    orientation.makeBasis(shadowSide, direction, radialDirection);
    shadow.quaternion.setFromRotationMatrix(orientation);
  }

  function resize() {
    const { width, height } = element.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function addScrollBoost(delta: number) {
    if (!isActive || reduceMotion) return;
    const amount = THREE.MathUtils.clamp(Math.abs(delta) / 240, 0, 1);
    scrollBoost = Math.min(scrollBoost + amount * 1.1 * (1 + scrollBoost / MAX_SCROLL_BOOST * .35), MAX_SCROLL_BOOST);
    scrollImpulse += amount * 2;
  }

  function handleWheel(event: WheelEvent) {
    addScrollBoost(event.deltaY);
  }

  function handleScroll() {
    const scrollY = window.scrollY;
    if (isMobile) addScrollBoost((scrollY - lastScrollY) * 2);
    lastScrollY = scrollY;
  }

  function handlePointerMove(event: MouseEvent) {
    if (isMobile || reduceMotion || !isActive) return;
    const { left, top, width, height } = element.getBoundingClientRect();
    const offsetX = event.clientX - left - width / 2;
    const offsetY = event.clientY - top - height / 2;
    const distance = Math.hypot(offsetX, offsetY);
    const strength = distance < MAGNET_RADIUS_PX ? -.095 * Math.pow(1 - distance / MAGNET_RADIUS_PX, 1.1) : 0;
    pointerOffset.x = offsetX * strength;
    pointerOffset.y = offsetY * strength;
  }

  function resetPointer() {
    pointerOffset.x = 0;
    pointerOffset.y = 0;
  }

  function animate(now: number) {
    frameId = 0;
    const deltaSeconds = Math.min((now - lastFrameAt) / 1000, .05);
    lastFrameAt = now;
    if (!reduceMotion) {
      orbitState.elapsedSeconds += deltaSeconds;
      scrollBoost *= Math.exp(-1.5 * deltaSeconds);
      scrollImpulse *= Math.exp(-10 * deltaSeconds);
      const orbitSpeed = Math.min(BASE_ORBIT_SPEED + scrollBoost + scrollImpulse, 17.4);
      orbitState.angle += deltaSeconds * orbitSpeed;
      orbitState.bank += (Math.sin(orbitState.elapsedSeconds * 1.2) * .35 - orbitState.bank) * (1 - Math.exp(-2.6 * deltaSeconds));
      const rotationSpeed = 1 + (orbitSpeed / BASE_ORBIT_SPEED - 1) * 1.1;
      placePlane(1 - Math.exp(-20 * rotationSpeed * deltaSeconds));
      globe.rotation.y += deltaSeconds * .2;
      orbitState.globeRotation = globe.rotation.y;
      dots.rotation.y += deltaSeconds * .06;
    }

    const timeStep = deltaSeconds / 3;
    for (let step = 0; step < 3; step++) {
      magnet.velocityX += (70 * (pointerOffset.x - magnet.x) - 24 * magnet.velocityX) / .28 * timeStep;
      magnet.velocityY += (70 * (pointerOffset.y - magnet.y) - 24 * magnet.velocityY) / .28 * timeStep;
      magnet.x += magnet.velocityX * timeStep;
      magnet.y += magnet.velocityY * timeStep;
    }
    element.style.translate = `${magnet.x.toFixed(3)}px ${magnet.y.toFixed(3)}px`;
    renderer.render(scene, camera);
    if (isActive) frameId = requestAnimationFrame(animate);
  }

  function syncActive() {
    isActive = isAboutRoute && isIntersecting && !document.hidden;
    if (isActive && !frameId) {
      lastFrameAt = performance.now();
      frameId = requestAnimationFrame(animate);
    } else if (!isActive && frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
      scrollBoost = 0;
      scrollImpulse = 0;
      resetPointer();
    }
  }

  const intersectionObserver = new IntersectionObserver(([entry]) => {
    isIntersecting = entry?.isIntersecting ?? false;
    syncActive();
  });
  const resizeObserver = new ResizeObserver(resize);

  void loadTravelPlane().then(async plane => {
    if (isDisposed) {
      plane.dispose();
      return;
    }
    disposePlane = plane.dispose;
    planeOrbit.add(plane.scene);

    // Prepare the shader programs while the persistent island is still on Home.
    await renderer.compileAsync(scene, camera).catch(() => {});
    if (isDisposed) return;
    renderer.render(scene, camera);
    isPlaneReady.value = true;
  }).catch(() => {});

  resize();
  placePlane();
  intersectionObserver.observe(element);
  resizeObserver.observe(element);
  syncActive();
  const eventListeners = new AbortController();
  const { signal } = eventListeners;
  window.addEventListener('wheel', handleWheel, { passive: true, signal });
  window.addEventListener('scroll', handleScroll, { passive: true, signal });
  window.addEventListener('mousemove', handlePointerMove, { signal });
  window.addEventListener(AUTHOR_ROUTE_CHANGE_EVENT, event => {
    isAboutRoute = isAboutPath(event.detail.pathname);
    syncActive();
  }, { signal });
  document.documentElement.addEventListener('mouseleave', resetPointer, { signal });
  document.addEventListener('visibilitychange', syncActive, { signal });

  release = () => {
    cancelAnimationFrame(frameId);
    intersectionObserver.disconnect();
    resizeObserver.disconnect();
    eventListeners.abort();
    disposePlane?.();
    for (const surface of [globe, dots, occluder, shadow]) {
      surface.geometry.dispose();
      surface.material.dispose();
    }
    scene.clear();
    renderer.dispose();
    element.style.removeProperty('translate');
  };
});

onUnmounted(() => {
  isDisposed = true;
  release?.();
});
</script>

<template>
  <canvas ref="canvas" class="travel-globe" :data-plane-ready="isPlaneReady" :aria-label="translateLabel('飞机环绕的旋转地球')" />
</template>
<style scoped>
.travel-globe { opacity: 1; scale: 1; transition: opacity .7s cubic-bezier(.22,1,.36,1), scale .7s cubic-bezier(.22,1,.36,1); }
.travel-globe[data-plane-ready="false"] { opacity: 0; scale: .92; }
@media (prefers-reduced-motion: reduce) { .travel-globe { transition: none; } }
</style>

