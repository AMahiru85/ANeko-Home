import type { BufferGeometry, Material } from 'three';

type PlaneEngine = Pick<typeof import('three'), 'Mesh' | 'MeshPhongMaterial'>;
const MODEL_DIR = '/3d/models/';

async function fetchModel() {
  const response = await fetch(MODEL_DIR + 'plane.glb');
  if (!response.ok || response.status === 206) throw new Error('Could not download the plane model');
  return response.arrayBuffer();
}

let planeAssets: ReturnType<typeof fetchAssets> | undefined;

function fetchAssets() {
  return Promise.all([import('three/addons/loaders/GLTFLoader.js'), fetchModel()]);
}

export function preloadPlane() {
  return planeAssets ??= fetchAssets().catch(error => {
    planeAssets = undefined;
    throw error;
  });
}

// The scenes provide these constructors so the preload path can stay independent of the renderer.
export async function loadPlane({ Mesh, MeshPhongMaterial }: PlaneEngine) {
  const [{ GLTFLoader }, bytes] = await preloadPlane();
  const { scene } = await new GLTFLoader().parseAsync(bytes, MODEL_DIR);
  const material = new MeshPhongMaterial({ color: 0xf0eeeb, specular: 0x888888, shininess: 18 });
  const geometries = new Set<BufferGeometry>();
  const originalMaterials = new Set<Material>();

  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const original of materials) originalMaterials.add(original);
    object.material = material;
  });
  for (const original of originalMaterials) original.dispose();

  return {
    scene,
    dispose() {
      scene.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
    },
  };
}
