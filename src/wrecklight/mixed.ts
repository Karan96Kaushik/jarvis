import * as THREE from 'three';
import { tint } from '../palmstead/shapes';

const M = new THREE.Matrix4(), C = new THREE.Vector4();
/** Many copies of several different shapes, drawn in one go. `Batch` does the same for a single shape. */
export class Mixed {
  mesh: THREE.BatchedMesh; private n = 0; private before = 0; private most: number;
  constructor(shapes: THREE.BufferGeometry[], material: THREE.Material, most: number, parent: THREE.Object3D, cast = true) {
    this.most = this.before = most; const mesh = this.mesh = new THREE.BatchedMesh(most, shapes.reduce((s, g) => s + g.attributes.position.count, 0), 0, material);
    shapes.forEach((g) => mesh.addGeometry(g)); for (let i = 0; i < most; i++) mesh.setColorAt(mesh.addInstance(0), C.set(1, 1, 1, 0));
    // Each copy is left out when it is out of view, separately for the picture and for the sun's shadows.
    mesh.perObjectFrustumCulled = true; mesh.sortObjects = mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); this.done();
  }
  start() { this.n = 0; return this; }
  /** `shape` is its place in the list given at the start. `seed`, from 0 to 1, reaches the shader with the colour. */
  pose(shape: number, p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3, colour: string, seed = 0) {
    if (this.n >= this.most) return; const { mesh } = this, c = tint(colour), i = this.n++;
    mesh.setMatrixAt(i, M.compose(p, q, s)); mesh.setColorAt(i, C.set(c.r, c.g, c.b, seed)); mesh.setGeometryIdAt(i, shape); mesh.setVisibleAt(i, true);
  }
  done() { const { mesh, n } = this; for (let i = n; i < this.before; i++) mesh.setVisibleAt(i, false); this.before = n; mesh.visible = n > 0; }
}
