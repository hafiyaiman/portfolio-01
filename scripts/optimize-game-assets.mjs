// Reproducible, lossless course compression and a distant-tree LOD.
// Source exports remain untouched. Run: node scripts/optimize-game-assets.mjs
import sharp from 'sharp';
import { isLeafCards, readAccessor, readGlb, simplifyPrimitive, writeGlb } from './lib/glb.mjs';

const root = 'public/maps/genting/blender/';

const isLeaves = mesh => mesh.name.startsWith('Leaves');

/** Reduces every tree for the older Blender world. Its output must not change. */
function simplifyLow(gltf, views) {
  for (const mesh of gltf.meshes) for (const primitive of mesh.primitives) {
    const leafCards = isLeaves(mesh) && isLeafCards(readAccessor(gltf, views, primitive.indices));
    // Tree variants share index accessors, so each variant reduces the previous result again.
    // Drop overwriteShared to keep more foliage; it stays so the published file does not change.
    simplifyPrimitive(gltf, views, primitive, { leafCards, overwriteShared: true });
  }
}

async function optimize(input, output, simplify) {
  const { gltf, views, byteLength } = await readGlb(root + input);
  simplify?.(gltf, views);
  // Keep alpha on foliage; 512px is enough for these small, repeated tree crowns.
  if (input.includes('trees')) for (const image of gltf.images ?? []) {
    const size = simplify ? 256 : 512;
    const pipeline = sharp(views[image.bufferView]).resize(size, size, { fit: 'inside', withoutEnlargement: true });
    views[image.bufferView] = image.mimeType === 'image/jpeg'
      ? await pipeline.jpeg({ quality: 80 }).toBuffer()
      : await pipeline.png({ compressionLevel: 9 }).toBuffer();
  }
  const size = await writeGlb(root + output, gltf, views);
  console.log(`${output}: ${(byteLength / 1048576).toFixed(2)} -> ${(size / 1048576).toFixed(2)} MiB`);
}
await optimize('course.glb', 'course-laptop.glb');
await optimize('tropical-trees.glb', 'tropical-trees-laptop.glb');
await optimize('tropical-trees.glb', 'tropical-trees-low.glb', simplifyLow);
