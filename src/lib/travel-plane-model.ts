import { Mesh, MeshPhongMaterial, type BufferGeometry, type Material } from 'three';
import { loadGlobeAssets } from './home-assets';

export async function loadTravelPlane() {
  const [{ GLTFLoader }, modelBytes] = await loadGlobeAssets();
  const { scene } = await new GLTFLoader().parseAsync(modelBytes, '/3d/models/');
  const planeMaterial = new MeshPhongMaterial({ color: 0xf0eeeb, specular: 0x888888, shininess: 18 });
  const geometries = new Set<BufferGeometry>();
  const originalMaterials = new Set<Material>();

  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) originalMaterials.add(material);
    object.material = planeMaterial;
  });
  for (const material of originalMaterials) material.dispose();

  return {
    scene,
    dispose() {
      scene.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      planeMaterial.dispose();
    },
  };
}
