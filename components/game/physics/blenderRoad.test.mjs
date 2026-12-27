import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Mesh, Raycaster, Vector3, DoubleSide } from 'three';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { outsideDrive } from '../environment/hotelDrive.ts';
import { SOURCE_ROAD_WIDTH, ROAD_LENGTH, roadFrame, roadSurfaceHeightAt, nearestLoopPoint } from '../environment/track.ts';

// The drive to the Papan Suhu leaves the loop where the file has a verge.
// ease-junction.mjs straightened the bend at KM 19.2 after this file was exported. The world cells draw the new road there, so the old one is not compared.
const straightened=(x,z)=>Math.hypot(x-1605,z+1375)<105||outsideDrive(x,z)<12;

test('Blender pavement preserves its 18 m source surface and clears terrain', async () => {
  const { scene } = await loadGeometryGLB(await fs.readFile('public/maps/genting/blender/course.glb'));
  scene.updateMatrixWorld(true);
  const road=scene.getObjectByName('Pavement'), terrain=scene.getObjectByName('Terrain');
  assert.ok(road instanceof Mesh); assert.ok(terrain instanceof Mesh);
  // level-loop.mjs moved the exported road up and down with the route, so its corners lie on the surface that the game drives on.
  let highest=0;
  for(let i=0;i<road.geometry.attributes.position.count;i++) {
    const p=new Vector3().fromBufferAttribute(road.geometry.attributes.position,i).applyMatrix4(road.matrixWorld);
    if(straightened(p.x,p.z))continue;
    highest=Math.max(highest,Math.abs(p.y-roadSurfaceHeightAt(p.x,p.z)));
    assert.ok(nearestLoopPoint(p.x,p.z).away<SOURCE_ROAD_WIDTH/2+.3,`Export altered pavement at ${p.toArray()}`);
  }
  assert.ok(highest<.022,`Pavement ${highest} m off the surface`);
  road.material.side=DoubleSide; terrain.material.side=DoubleSide;
  const ray=new Raycaster();
  let checks=0;
  for(let d=10;d<ROAD_LENGTH-10;d+=45) {
    const {point,right}=roadFrame(d/ROAD_LENGTH);
    if(straightened(point.x,point.z))continue;
    for(const offset of [-8,-4,0,4,8]) {
      const p=point.clone().addScaledVector(right,offset); p.y=roadSurfaceHeightAt(p.x,p.z);
      ray.set(p.clone().add(new Vector3(0,3,0)),new Vector3(0,-1,0));
      const hit=ray.intersectObject(road)[0];
      assert.ok(hit,`Missing pavement at ${d}m / offset ${offset}`);
      assert.ok(Math.abs(hit.point.y-p.y)<0.22,`Pavement discontinuity at ${d}m`);
      const ground=ray.intersectObject(terrain)[0];
      assert.ok(!ground || ground.point.y<hit.point.y+0.03,`Terrain intrudes at ${d}m`);
      checks++;
    }
  }
  for(const side of [-1,1]) {
    const rail=scene.getObjectByName(`Rail_${side}`), wall=scene.getObjectByName(`CollisionRail_${side}`);
    assert.ok(rail instanceof Mesh); assert.ok(wall instanceof Mesh);
    assert.equal(rail.geometry.attributes.position.count>0,true);
  }
  console.log(`Verified ${checks} wide-course ground contacts against exported Blender meshes.`);
});
