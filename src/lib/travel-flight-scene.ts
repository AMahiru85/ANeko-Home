import destinations from '../data/travel-destinations.json';
import { applyPointerDeadZone, clamp, FlightMotion, FLIGHT_SETTINGS, smoothStep } from './flight-motion';
import type * as Three from 'three';

type TravelCard = (typeof destinations)[number]['cards'][number];
type PhotoMesh = Three.Mesh<Three.PlaneGeometry, Three.ShaderMaterial>;
type TrailPoint = { x: number; y: number; life: number };
type PhotoTexture = { texture: Three.Texture; aspect: number };
type DeviceLayout = 'desktop' | 'mobile';

const MOBILE_BREAKPOINT = 768;
const MAX_PIXEL_RATIO = 1.75;
const GALLERY_LAYOUT = {
  anchorZ: -6,
  farZ: -22,
  behindCameraZ: 8.8,
  triggerZ: .25,
  visibleZ: 7.3,
  visibleBehind: 2,
  visibleAhead: 4,
  groupSpeedVariance: 1.59,
  fogStart: .27,
  fogStrength: .62,
} as const;
const DEVICE_LAYOUTS = {
  desktop: { cardSpread: 1.53, groupParallax: 3, driftAmount: .28, cardScale: 1.03, layoutSpread: 1, nearFadeStart: .83, imageWidth: '1100' },
  mobile: { cardSpread: .95, groupParallax: 1.35, driftAmount: .38, cardScale: 1.5, layoutSpread: 1.32, nearFadeStart: .93, imageWidth: '700' },
} as const;
const GALLERY_DEPTH_RANGE = GALLERY_LAYOUT.behindCameraZ - GALLERY_LAYOUT.farZ;
const MODEL_URL = '/3d/models/plane.glb';
const TRAIL_INTERVAL = 1 / 45;
const TAP_RADIUS = 12;
const TAP_DURATION_MS = 400;

function prepareDestinationLayout(device: DeviceLayout) {
  let cycleLength = 0;
  const groups = destinations.map(destination => {
    const anchor = cycleLength;
    const spacing = destination.groupSpacing[device];
    cycleLength += spacing;
    return {
      cards: destination.cards,
      anchor,
      spacing,
      leadingOffset: Math.min(...destination.cards.map(card => card.flowOffset)),
    };
  });
  return { groups, cycleLength, averageSpacing: cycleLength / groups.length };
}

const DESTINATION_LAYOUTS = {
  desktop: prepareDestinationLayout('desktop'),
  mobile: prepareDestinationLayout('mobile'),
};
const destinationIndex = (group: number) => ((group % destinations.length) + destinations.length) % destinations.length;
const smoothRange = (start: number, end: number, value: number) => smoothStep((value - start) / (end - start));
const depthProgress = (z: number) => clamp((z - GALLERY_LAYOUT.farZ) / GALLERY_DEPTH_RANGE, 0, 1);

const PHOTO_VERTEX_SHADER = `
  varying vec2 vUv;
  uniform float scrollVelocity;

  void main() {
    vUv = uv;
    vec3 bentPosition = position;
    bentPosition.z -= pow(abs(uv.y - .5) * 2., 2.) * scrollVelocity * .05;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(bentPosition, 1.);
  }
`;
const PHOTO_FRAGMENT_SHADER = `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform float opacity;
  uniform float fogAmount;
  uniform float loaded;

  void main() {
    vec3 color = vec3(.92);
    if (loaded > .5) color = texture2D(map, vUv).rgb;
    gl_FragColor = vec4(mix(color, vec3(1.), fogAmount), opacity);
    #include <colorspace_fragment>
  }
`;

export function startTravelFlight(
  galleryCanvas: HTMLCanvasElement,
  trailCanvas: HTMLCanvasElement,
  root: HTMLElement,
  onDestinationChange: (name: string) => void,
  onError: () => void,
) {
  let disposed = false;
  let release: (() => void) | undefined;
  const motion = new FlightMotion();
  void initialize().catch(() => { if (!disposed) onError(); });

  async function initialize() {
    const [THREE, { GLTFLoader }] = await Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js')]);
    if (disposed) return;

    const pixelRatio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    const renderer = new THREE.WebGLRenderer({ canvas: galleryCanvas, alpha: true, antialias: devicePixelRatio < 1.5 });
    renderer.setPixelRatio(pixelRatio);
    renderer.autoClear = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const galleryScene = new THREE.Scene();
    const planeScene = new THREE.Scene();
    const galleryCamera = new THREE.PerspectiveCamera(36, 1, .1, 100);
    galleryCamera.position.z = 7.5;
    const galleryWorldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(galleryCamera.fov / 2)) * galleryCamera.position.z;
    const planeCamera = new THREE.PerspectiveCamera(FLIGHT_SETTINGS.cameraFov, 1, .1, 100);
    planeCamera.position.set(0, FLIGHT_SETTINGS.cameraY, FLIGHT_SETTINGS.cameraZ);
    planeCamera.lookAt(0, FLIGHT_SETTINGS.cameraLookY, 0);
    const planeWorldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(planeCamera.fov / 2)) *
      Math.hypot(FLIGHT_SETTINGS.cameraZ, FLIGHT_SETTINGS.cameraY);
    planeScene.add(new THREE.AmbientLight(0xfaf8f5, .85));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(2, 8, 6);
    planeScene.add(keyLight);

    const planeLayout = new THREE.Group();
    planeScene.add(planeLayout);
    const plane = new THREE.Group();
    planeLayout.add(plane);
    const planeMaterial = new THREE.MeshPhongMaterial({ color: '#f0eeeb', specular: '#888888', shininess: 18 });
    const planeGeometries = new Set<Three.BufferGeometry>();
    const photoGeometry = new THREE.PlaneGeometry(1, 1, 26, 26);
    const textureLoader = new THREE.TextureLoader();
    const photoTextures = new Map<string, PhotoTexture>();
    const pendingTextures = new Set<string>();
    const photoGroups = new Map<number, PhotoMesh[]>();
    const trailContext = trailCanvas.getContext('2d');
    const leftTrail: TrailPoint[] = [];
    const rightTrail: TrailPoint[] = [];
    const leftWing = new THREE.Vector3(-1, 0, 0);
    const rightWing = new THREE.Vector3(1, 0, 0);
    const wingTrails = [[leftTrail, leftWing, -1], [rightTrail, rightWing, 1]] as const;
    const projectedWing = new THREE.Vector3();
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const textureAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    let modelReady = false;
    let frameId = 0;
    let lastFrameAt = performance.now();
    let width = 1;
    let height = 1;
    let device: DeviceLayout = 'desktop';
    let planeWidth = 1;
    let planeHeight = 1;
    let planeCenterX = 0;
    let activeDestination = -1;
    let previousNearestGroup: number | undefined;
    let isDragging = false;
    let pointerId = -1;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let previousPointerY = 0;
    let pointerStartedAt = 0;
    let trailElapsed = 0;

    function groupAnchor(group: number) {
      const layout = DESTINATION_LAYOUTS[device];
      return Math.floor(group / layout.groups.length) * layout.cycleLength + layout.groups[destinationIndex(group)].anchor;
    }

    function nearestGroup(scrollZ: number) {
      const estimate = Math.round((scrollZ - GALLERY_LAYOUT.triggerZ) / DESTINATION_LAYOUTS[device].averageSpacing);
      let nearest = estimate;
      let nearestDistance = Infinity;
      for (let group = estimate - 5; group <= estimate + 5; group++) {
        const distance = Math.abs(scrollZ - groupAnchor(group) - GALLERY_LAYOUT.triggerZ);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = group;
        }
      }
      return nearest;
    }

    function loadPhoto(card: TravelCard) {
      const imageUrl = card.imageUrl;
      if (pendingTextures.has(imageUrl) || photoTextures.has(imageUrl)) return;
      pendingTextures.add(imageUrl);
      const url = new URL(imageUrl);
      url.searchParams.set('w', DEVICE_LAYOUTS[device].imageWidth);
      url.searchParams.set('q', '80');
      textureLoader.load(url.href, texture => {
        pendingTextures.delete(imageUrl);
        if (disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = textureAnisotropy;
        photoTextures.set(imageUrl, { texture, aspect: texture.image.width / texture.image.height });
      }, undefined, () => pendingTextures.delete(imageUrl));
    }

    function createPhoto() {
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          map: { value: null },
          opacity: { value: 0 },
          fogAmount: { value: 0 },
          scrollVelocity: { value: 0 },
          loaded: { value: 0 },
        },
        vertexShader: PHOTO_VERTEX_SHADER,
        fragmentShader: PHOTO_FRAGMENT_SHADER,
      });
      const mesh = new THREE.Mesh(photoGeometry, material);
      galleryScene.add(mesh);
      return mesh;
    }

    function updateGallery() {
      const settings = DEVICE_LAYOUTS[device];
      const scrollZ = GALLERY_LAYOUT.anchorZ + motion.scrollPosition;
      const nearest = nearestGroup(scrollZ);
      const firstGroup = nearest - GALLERY_LAYOUT.visibleBehind;
      const lastGroup = nearest + GALLERY_LAYOUT.visibleAhead;
      const worldWidth = galleryWorldHeight * width / height;
      let selected = destinationIndex(nearest);
      let selectedDistance = Infinity;

      for (let group = firstGroup; group <= lastGroup; group++) {
        const index = destinationIndex(group);
        const destination = DESTINATION_LAYOUTS[device].groups[index];
        const groupZ = scrollZ - groupAnchor(group);
        const triggerZ = groupZ + destination.leadingOffset * settings.cardSpread * .42;
        const triggerDistance = Math.abs(triggerZ - GALLERY_LAYOUT.triggerZ);
        if (triggerDistance < selectedDistance) {
          selected = index;
          selectedDistance = triggerDistance;
        }

        let meshes = photoGroups.get(group);
        if (!meshes) {
          meshes = destination.cards.map(createPhoto);
          photoGroups.set(group, meshes);
        }
        const groupDepth = depthProgress(groupZ);
        const shouldLoadPhotos = group >= nearest - 1 && group <= nearest + 2;
        for (const [cardIndex, card] of destination.cards.entries()) {
          const mesh = meshes[cardIndex];
          const baseDepth = groupZ + card.flowOffset * settings.cardSpread;
          const relativeDepth = depthProgress(baseDepth);
          const z = baseDepth + (relativeDepth - .5) * settings.groupParallax * card.depthTravel +
            (groupDepth - .5) * destination.spacing * card.flowSpeedBias * GALLERY_LAYOUT.groupSpeedVariance * .36;
          mesh.visible = z >= GALLERY_LAYOUT.farZ && z <= GALLERY_LAYOUT.visibleZ;
          if (!mesh.visible) continue;

          if (shouldLoadPhotos) loadPhoto(card);
          const progress = depthProgress(z);
          const drift = (progress - .5) * 1.35;
          mesh.position.set(
            (card.left + card.width / 2 - .5) * worldWidth * settings.layoutSpread + drift * card.driftX * worldWidth * settings.driftAmount,
            (.5 - card.top - card.height / 2) * galleryWorldHeight * settings.layoutSpread + drift * card.driftY * galleryWorldHeight * settings.driftAmount,
            z,
          );
          let photoWidth = card.width * worldWidth * settings.cardScale;
          let photoHeight = card.height * galleryWorldHeight * settings.cardScale;
          if (device === 'mobile') photoHeight *= (worldWidth / galleryWorldHeight) / (1440 / 900);
          const image = photoTextures.get(card.imageUrl);
          const uniforms = mesh.material.uniforms;
          if (image) {
            uniforms.map.value = image.texture;
            uniforms.loaded.value = 1;
            if (image.aspect > photoWidth / photoHeight) photoHeight = photoWidth / image.aspect;
            else photoWidth = photoHeight * image.aspect;
          }
          mesh.scale.set(photoWidth, photoHeight, 1);
          uniforms.opacity.value = smoothRange(.02, .32, progress) * (1 - smoothRange(settings.nearFadeStart, 1, progress));
          uniforms.fogAmount.value = (1 - smoothRange(GALLERY_LAYOUT.fogStart, .46, progress)) * GALLERY_LAYOUT.fogStrength;
          uniforms.scrollVelocity.value = motion.scrollVelocity;
        }
      }

      if (nearest !== previousNearestGroup) {
        for (const [group, meshes] of photoGroups) {
          if (group >= firstGroup && group <= lastGroup) continue;
          for (const mesh of meshes) {
            mesh.removeFromParent();
            mesh.material.dispose();
          }
          photoGroups.delete(group);
        }
        previousNearestGroup = nearest;
      }
      if (selected !== activeDestination) {
        activeDestination = selected;
        motion.changeDestination(selected);
        onDestinationChange(destinations[selected].name);
      }
    }

    function resize() {
      width = Math.max(1, root.clientWidth);
      height = Math.max(1, root.clientHeight);
      const isMobile = width <= MOBILE_BREAKPOINT;
      device = isMobile ? 'mobile' : 'desktop';
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
      renderer.setSize(width, height, false);
      galleryCamera.aspect = width / height;
      galleryCamera.updateProjectionMatrix();
      planeHeight = Math.min(height * (isMobile ? .46 : .52), (isMobile ? 26 : 32) * rem);
      planeWidth = Math.min(30 * rem, width * .92);
      planeCenterX = width / 2 + (isMobile ? .4 : .76) * rem;
      planeCamera.aspect = planeWidth / planeHeight;
      planeCamera.updateProjectionMatrix();
      trailCanvas.width = Math.round(width * pixelRatio);
      trailCanvas.height = Math.round(height * pixelRatio);
      trailContext?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      leftTrail.length = 0;
      rightTrail.length = 0;
    }

    function drawTrails(deltaTime: number, strength: number) {
      const context = trailContext;
      if (!context) return;
      context.clearRect(0, 0, width, height);
      context.lineCap = 'round';
      const isMobile = device === 'mobile';
      const shouldAddPoint = plane.visible && strength > .08 && trailElapsed > TRAIL_INTERVAL;
      const lifetime = isMobile ? .38 + strength * .67 : .45 + strength;
      const drift = (isMobile ? 48 : 56) * deltaTime * (.4 + strength);
      for (const [points, wing, direction] of wingTrails) {
        if (shouldAddPoint) {
          plane.localToWorld(projectedWing.copy(wing)).project(planeCamera);
          const x = (projectedWing.x + 1) * width / 2;
          const y = (1 - projectedWing.y) * height / 2;
          if (y > -height && y < height * 2) points.unshift({ x, y, life: 1 });
          points.splice(isMobile ? 28 : 64);
        }
        for (let index = points.length - 1; index >= 0; index--) {
          const point = points[index];
          point.life -= deltaTime / lifetime;
          point.x += direction * drift;
          point.y += 35 * deltaTime;
          if (point.life <= 0) points.splice(index, 1);
        }
        for (let index = 1; index < points.length; index++) {
          const from = points[index - 1];
          const to = points[index];
          const alpha = from.life * to.life * (1 - index / points.length * .65) * .55;
          context.beginPath();
          context.moveTo(from.x, from.y);
          context.lineTo(to.x, to.y);
          context.strokeStyle = 'rgba(170,170,170,' + alpha * .2 + ')';
          context.lineWidth = 2.2;
          context.stroke();
          context.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
          context.lineWidth = 1.3;
          context.stroke();
        }
      }
      if (trailElapsed > TRAIL_INTERVAL) trailElapsed = 0;
    }

    function animate(now: number) {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);
      const deltaTime = Math.min((now - lastFrameAt) / 1000, .05);
      lastFrameAt = now;
      if (document.hidden) return;

      const planeWorldWidth = planeWorldHeight * width / height;
      const state = motion.step(deltaTime, planeWorldWidth, planeWorldHeight, device === 'mobile', reduceMotion);
      updateGallery();

      const planeCenterY = height - planeHeight / 2;
      planeLayout.position.set(
        (planeCenterX / width - .5) * planeWorldWidth + state.followX,
        (.5 - planeCenterY / height) * planeWorldHeight + state.followY,
        0,
      );
      planeLayout.scale.set(planeWidth / width, planeHeight / height, planeHeight / height);
      plane.position.set(state.x, state.y, state.z);
      plane.rotation.set(state.pitch, state.yaw, state.bank);
      plane.scale.setScalar(state.scale);
      plane.visible = state.visible && modelReady;
      plane.updateMatrixWorld(true);
      renderer.setViewport(0, 0, width, height);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.render(galleryScene, galleryCamera);
      renderer.clearDepth();
      renderer.render(planeScene, planeCamera);
      trailElapsed += deltaTime;
      drawTrails(deltaTime, state.trailStrength);
    }

    function handlePointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') {
        if (event.pointerId !== pointerId) return;
        const deltaY = previousPointerY - event.clientY;
        previousPointerY = event.clientY;
        if (Math.hypot(event.clientX - pointerStartX, event.clientY - pointerStartY) > TAP_RADIUS) isDragging = true;
        if (isDragging) motion.scrollBy(deltaY * 3);
        return;
      }
      motion.setPointer(
        applyPointerDeadZone(event.clientX / width * 2 - 1),
        applyPointerDeadZone(-(event.clientY / height * 2 - 1)),
      );
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest('button,a')) return;
      pointerId = event.pointerId;
      pointerStartX = event.clientX;
      previousPointerY = pointerStartY = event.clientY;
      pointerStartedAt = performance.now();
      isDragging = false;
      if (event.pointerType === 'touch') root.setPointerCapture(event.pointerId);
    }

    function handlePointerUp(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      const distance = Math.hypot(event.clientX - pointerStartX, event.clientY - pointerStartY);
      const isTap = !isDragging && performance.now() - pointerStartedAt <= TAP_DURATION_MS && distance <= TAP_RADIUS;
      pointerId = -1;
      if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
      if (isTap) root.dispatchEvent(new CustomEvent('flight:return'));
    }

    function handlePointerCancel() {
      pointerId = -1;
      isDragging = false;
    }

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
      motion.scrollBy(event.deltaY * unit);
    }

    function resetFrameTime() {
      lastFrameAt = performance.now();
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    root.addEventListener('pointermove', handlePointerMove);
    root.addEventListener('pointerdown', handlePointerDown);
    root.addEventListener('pointerup', handlePointerUp);
    root.addEventListener('pointercancel', handlePointerCancel);
    root.addEventListener('wheel', handleWheel, { passive: false });
    document.addEventListener('visibilitychange', resetFrameTime);

    release = () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      root.removeEventListener('pointermove', handlePointerMove);
      root.removeEventListener('pointerdown', handlePointerDown);
      root.removeEventListener('pointerup', handlePointerUp);
      root.removeEventListener('pointercancel', handlePointerCancel);
      root.removeEventListener('wheel', handleWheel);
      document.removeEventListener('visibilitychange', resetFrameTime);
      for (const meshes of photoGroups.values()) for (const mesh of meshes) mesh.material.dispose();
      for (const image of photoTextures.values()) image.texture.dispose();
      for (const geometry of planeGeometries) geometry.dispose();
      planeMaterial.dispose();
      photoGeometry.dispose();
      renderer.dispose();
      trailContext?.clearRect(0, 0, width, height);
    };

    new GLTFLoader().load(MODEL_URL, gltf => {
      const originalMaterials = new Set<Three.Material>();
      gltf.scene.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        planeGeometries.add(object.geometry);
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) originalMaterials.add(material);
        object.material = planeMaterial;
      });
      for (const material of originalMaterials) material.dispose();
      if (disposed) {
        for (const geometry of planeGeometries) geometry.dispose();
        return;
      }
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      leftWing.set(bounds.min.x * .92, center.y, center.z);
      rightWing.set(bounds.max.x * .92, center.y, center.z);
      plane.add(gltf.scene);
      modelReady = true;
      motion.resetEntry();
    }, undefined, () => { if (!disposed) onError(); });

    resize();
    frameId = requestAnimationFrame(animate);
  }

  return () => {
    if (disposed) return;
    disposed = true;
    release?.();
  };
}
