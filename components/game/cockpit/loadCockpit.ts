import { LoadingManager, RepeatWrapping, SRGBColorSpace, TextureLoader, type Group, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const SURFACES = ["grain", "weave", "carpet"] as const;
export type Surface = (typeof SURFACES)[number];
export type CockpitFiles = { scene: Group; surfaces: Record<Surface, { color: Texture; relief: Texture }> };

const kept = new Map<string, Promise<CockpitFiles>>();

async function fetchAll(file: string): Promise<CockpitFiles> {
  // Its own, so that the loading screen takes no notice.
  const manager = new LoadingManager(), textures = new TextureLoader(manager);
  const surface = async (name: string, picture: boolean) => {
    const texture = await textures.loadAsync(`/models/cockpit/${name}.webp?v=1`);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = 4;
    if (picture) texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  const [{ scene }, ...pairs] = await Promise.all([
    new GLTFLoader(manager).loadAsync(file),
    ...SURFACES.map(async name => { const [color, relief] = await Promise.all([surface(name, true), surface(`${name}-relief`, false)]); return [name, { color, relief }] as const; }),
  ]);
  return { scene, surfaces: Object.fromEntries(pairs) as CockpitFiles["surfaces"] };
}

/** Fetched once. After a failure the next call tries again. */
export function loadCockpit(file: string) {
  const loading = kept.get(file) ?? fetchAll(file);
  kept.set(file, loading);
  loading.catch(() => kept.delete(file));
  return loading;
}
