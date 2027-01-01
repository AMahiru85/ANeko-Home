import * as THREE from 'three';
import gallery from '../../data/travel-gallery.json';
import { applyPointerDeadZone, clamp, FlightMotion, smoothStep } from './flight-motion';
import { MOBILE_MAX, REDUCED_MOTION_QUERY } from '../../lib/media-queries';
import { loadPlane } from './plane';

type CardLayout = (typeof gallery.groups)[number]['cards'][number];
type GalleryGroup = { groupSpacing: Record<DeviceLayout, number>; cards: CardLayout[] };
type PhotoMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
type TrailPoint = { x: number; y: number; life: number };
type PhotoTexture = { texture: THREE.Texture; aspect: number };
type DeviceLayout = 'desktop' | 'mobile';

const MAX_PIXEL_RATIO = 1.75;
const PLANE_CAMERA = { y: -.43, z: 4.9, fieldOfViewDegrees: 38, lookY: -.7 } as const;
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
  desktop: { cardSpread: 1.53, groupParallax: 3, driftAmount: .28, cardScale: 1.03, layoutSpread: 1, nearFadeStart: .83 },
  mobile: { cardSpread: .95, groupParallax: 1.35, driftAmount: .38, cardScale: 1.5, layoutSpread: 1.32, nearFadeStart: .93 },
} as const;
const GALLERY_DEPTH_RANGE = GALLERY_LAYOUT.behindCameraZ - GALLERY_LAYOUT.farZ;
const TRAIL_INTERVAL_SECONDS = 1 / 45;
const TAP_RADIUS_PX = 12;
const TAP_DURATION_MS = 400;

function shuffledImagePaths() {
  const imagePaths = [...gallery.images];
  for (let index = imagePaths.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [imagePaths[index], imagePaths[swapIndex]] = [imagePaths[swapIndex], imagePaths[index]];
  }
  return imagePaths;
}

function createGroups(): GalleryGroup[] {
  return gallery.groups.map(group => ({
    groupSpacing: group.groupSpacing,
    cards: group.cards,
  }));
}

function destinationLayout(galleryGroups: GalleryGroup[], device: DeviceLayout) {
  let cycleLength = 0;
  const groups = galleryGroups.map(destination => {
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

const groupIndex = (group: number) => ((group % gallery.groups.length) + gallery.groups.length) % gallery.groups.length;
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

export function startScene(
  {
    galleryCanvas,
    trailCanvas,
    root,
    onReturn,
    onError,
  }: {
    galleryCanvas: HTMLCanvasElement;
    trailCanvas: HTMLCanvasElement;
    root: HTMLElement;
    onReturn: () => void;
    onError: () => void;
  },
) {
  let isDisposed = false;
  let release: (() => void) | undefined;
  const motion = new FlightMotion();
  try {
    const imagePaths = shuffledImagePaths();
    const galleryGroups = createGroups();
    const groupImageOffsets = galleryGroups.map((_, groupIndex) =>
      galleryGroups.slice(0, groupIndex).reduce((offset, group) => offset + group.cards.length, 0));
    const cardsPerCycle = galleryGroups.reduce((count, group) => count + group.cards.length, 0);

    function imagePathFor(group: number, cardIndex: number) {
      const cyclesCompleted = Math.floor(group / galleryGroups.length);
      const imageIndex = cyclesCompleted * cardsPerCycle + groupImageOffsets[groupIndex(group)] + cardIndex;
      const wrappedIndex = (imageIndex % imagePaths.length + imagePaths.length) % imagePaths.length;
      return imagePaths[wrappedIndex];
    }

    const destinationLayouts = {
      desktop: destinationLayout(galleryGroups, 'desktop'),
      mobile: destinationLayout(galleryGroups, 'mobile'),
    };

    const pixelRatio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    const renderer = new THREE.WebGLRenderer({ canvas: galleryCanvas, alpha: true, antialias: devicePixelRatio < 1.5 });
    renderer.setPixelRatio(pixelRatio);
    renderer.autoClear = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0xffffff, 1);

    const galleryScene = new THREE.Scene();
    const planeScene = new THREE.Scene();
    const galleryCamera = new THREE.PerspectiveCamera(36, 1, .1, 100);
    galleryCamera.position.z = 7.5;
    const galleryWorldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(galleryCamera.fov / 2)) * galleryCamera.position.z;
    const planeCamera = new THREE.PerspectiveCamera(PLANE_CAMERA.fieldOfViewDegrees, 1, .1, 100);
    planeCamera.position.set(0, PLANE_CAMERA.y, PLANE_CAMERA.z);
    planeCamera.lookAt(0, PLANE_CAMERA.lookY, 0);
    const planeWorldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(planeCamera.fov / 2)) *
      Math.hypot(PLANE_CAMERA.z, PLANE_CAMERA.y);
    planeScene.add(new THREE.AmbientLight(0xfaf8f5, .85));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(2, 8, 6);
    planeScene.add(keyLight);

    const planeLayout = new THREE.Group();
    planeScene.add(planeLayout);
    const plane = new THREE.Group();
    planeLayout.add(plane);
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
    const reduceMotion = matchMedia(REDUCED_MOTION_QUERY).matches;
    const textureAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    let disposePlane: (() => void) | undefined;
    let frameId = 0;
    let lastFrameAt = performance.now();
    let width = 1;
    let height = 1;
    let device: DeviceLayout = 'desktop';
    let planeWidth = 1;
    let planeHeight = 1;
    let planeCenterX = 0;
    let previousNearestGroup: number | undefined;
    let isDragging = false;
    let pointerId = -1;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let previousPointerY = 0;
    let pointerStartedAt = 0;
    let trailElapsedSeconds = 0;

    function groupAnchor(group: number) {
      const layout = destinationLayouts[device];
      return Math.floor(group / layout.groups.length) * layout.cycleLength + layout.groups[groupIndex(group)].anchor;
    }

    function nearestGroup(scrollZ: number) {
      const estimate = Math.round((scrollZ - GALLERY_LAYOUT.triggerZ) / destinationLayouts[device].averageSpacing);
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

    function preloadPhoto(imagePath: string) {
      if (pendingTextures.has(imagePath) || photoTextures.has(imagePath)) return;
      pendingTextures.add(imagePath);
      textureLoader.load(imagePath, texture => {
        pendingTextures.delete(imagePath);
        if (isDisposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = textureAnisotropy;
        photoTextures.set(imagePath, { texture, aspect: texture.image.width / texture.image.height });
      }, undefined, () => pendingTextures.delete(imagePath));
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
      let selected = groupIndex(nearest);
      let selectedDistance = Infinity;

      for (let group = firstGroup; group <= lastGroup; group++) {
        const index = groupIndex(group);
        const destination = destinationLayouts[device].groups[index];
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
          const imagePath = imagePathFor(group, cardIndex);
          const baseDepth = groupZ + card.flowOffset * settings.cardSpread;
          const relativeDepth = depthProgress(baseDepth);
          const z = baseDepth + (relativeDepth - .5) * settings.groupParallax * card.depthTravel +
            (groupDepth - .5) * destination.spacing * card.flowSpeedBias * GALLERY_LAYOUT.groupSpeedVariance * .36;
          mesh.visible = z >= GALLERY_LAYOUT.farZ && z <= GALLERY_LAYOUT.visibleZ;
          if (!mesh.visible) continue;

          if (shouldLoadPhotos) preloadPhoto(imagePath);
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
          const image = photoTextures.get(imagePath);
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
      motion.changeDestination(selected);
    }

    function resize() {
      width = Math.max(1, root.clientWidth);
      height = Math.max(1, root.clientHeight);
      const isMobile = width <= MOBILE_MAX;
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

    function drawTrails(deltaSeconds: number, strength: number) {
      const context = trailContext;
      if (!context) return;
      context.clearRect(0, 0, width, height);
      context.lineCap = 'round';
      const isMobile = device === 'mobile';
      const shouldAddPoint = plane.visible && strength > .08 && trailElapsedSeconds > TRAIL_INTERVAL_SECONDS;
      const lifetimeSeconds = isMobile ? .38 + strength * .67 : .45 + strength;
      const driftX = (isMobile ? 48 : 56) * deltaSeconds * (.4 + strength);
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
          point.life -= deltaSeconds / lifetimeSeconds;
          point.x += direction * driftX;
          point.y += 35 * deltaSeconds;
          if (point.life <= 0) points.splice(index, 1);
        }
        for (let index = 1; index < points.length; index++) {
          const from = points[index - 1];
          const to = points[index];
          const alpha = from.life * to.life * (1 - index / points.length * .65) * .55;
          context.beginPath();
          context.moveTo(from.x, from.y);
          context.lineTo(to.x, to.y);
          context.strokeStyle = `rgba(170,170,170,${alpha * .2})`;
          context.lineWidth = 2.2;
          context.stroke();
          context.strokeStyle = `rgba(255,255,255,${alpha})`;
          context.lineWidth = 1.3;
          context.stroke();
        }
      }
      if (trailElapsedSeconds > TRAIL_INTERVAL_SECONDS) trailElapsedSeconds = 0;
    }

    function animate(now: number) {
      const deltaSeconds = Math.min((now - lastFrameAt) / 1000, .05);
      lastFrameAt = now;

      const planeWorldWidth = planeWorldHeight * width / height;
      const state = motion.step(deltaSeconds, planeWorldWidth, planeWorldHeight, device === 'mobile', reduceMotion);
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
      plane.visible = state.visible && disposePlane !== undefined;
      renderer.clear();
      renderer.render(galleryScene, galleryCamera);
      renderer.clearDepth();
      renderer.render(planeScene, planeCamera);
      trailElapsedSeconds += deltaSeconds;
      drawTrails(deltaSeconds, state.trailStrength);
      frameId = requestAnimationFrame(animate);
    }

    function handlePointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') {
        if (event.pointerId !== pointerId) return;
        const deltaY = previousPointerY - event.clientY;
        previousPointerY = event.clientY;
        if (Math.hypot(event.clientX - pointerStartX, event.clientY - pointerStartY) > TAP_RADIUS_PX) isDragging = true;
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
      const isTap = !isDragging && performance.now() - pointerStartedAt <= TAP_DURATION_MS && distance <= TAP_RADIUS_PX;
      pointerId = -1;
      if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
      if (isTap) onReturn();
    }

    function handlePointerCancel() {
      pointerId = -1;
      isDragging = false;
    }

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      const pixelMultiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? height : 1;
      motion.scrollBy(event.deltaY * pixelMultiplier);
    }

    function syncAnimation() {
      cancelAnimationFrame(frameId);
      if (!document.hidden) {
        lastFrameAt = performance.now();
        frameId = requestAnimationFrame(animate);
      }
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    const eventListeners = new AbortController();
    const { signal } = eventListeners;
    root.addEventListener('pointermove', handlePointerMove, { signal });
    root.addEventListener('pointerdown', handlePointerDown, { signal });
    root.addEventListener('pointerup', handlePointerUp, { signal });
    root.addEventListener('pointercancel', handlePointerCancel, { signal });
    root.addEventListener('wheel', handleWheel, { passive: false, signal });
    document.addEventListener('visibilitychange', syncAnimation, { signal });

    release = () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      eventListeners.abort();
      for (const meshes of photoGroups.values()) for (const mesh of meshes) mesh.material.dispose();
      for (const image of photoTextures.values()) image.texture.dispose();
      disposePlane?.();
      photoGeometry.dispose();
      renderer.dispose();
      trailContext?.clearRect(0, 0, width, height);
    };

    void loadPlane({ Mesh: THREE.Mesh, MeshPhongMaterial: THREE.MeshPhongMaterial }).then(model => {
      if (isDisposed) {
        model.dispose();
        return;
      }
      disposePlane = model.dispose;
      const bounds = new THREE.Box3().setFromObject(model.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      leftWing.set(bounds.min.x * .92, center.y, center.z);
      rightWing.set(bounds.max.x * .92, center.y, center.z);
      plane.add(model.scene);
      motion.resetEntry();
    }).catch(() => { if (!isDisposed) onError(); });

    resize();
    syncAnimation();
  } catch {
    onError();
  }

  return () => {
    if (isDisposed) return;
    isDisposed = true;
    release?.();
  };
}
