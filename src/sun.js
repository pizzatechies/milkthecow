// The sun, with two shadow maps: a sharp one for the yard and a wide one for the rest of the farm.
// three.js draws these ("SunLight"), but its own version splits them too far out for a scene
// this close up. This is that class (MIT, three.js authors), fitted to ours.
import * as THREE from 'three';

const turn = new THREE.Matrix4(), toLight = new THREE.Matrix4(), aim = new THREE.Vector3(), mid = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const near = Array.from({ length: 4 }, () => new THREE.Vector3()), far = near.map((v) => v.clone()), box = Array.from({ length: 8 }, () => new THREE.Vector3());

class SunShadow extends THREE.LightShadow {
  constructor() {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
    this.isSunLightShadow = true;
    this.reach = [8, 85];     // metres from the camera that each map covers
    this._cameras = [0, 1].map(() => new THREE.OrthographicCamera());
    this._matrices = [0, 1].map(() => new THREE.Matrix4());
    this._frustums = [0, 1].map(() => new THREE.Frustum());
    this._cascadeData = [0, 1].map(() => new THREE.Vector4());
    this._viewports = [0, 1].map(() => new THREE.Vector4());
    this._viewportCount = 2;
    this._frameExtents.set(2, 1);
  }
  getCamera(i = 0) { return this._cameras[i]; }
  getMatrix(i = 0) { return this._matrices[i]; }
  getFrustum(i = 0) { return this._frustums[i]; }

  updateMatrices(light, eye) {
    if (!eye) return;
    const inset = Math.min(0.25, (Math.ceil(this.radius) + 1) / this.mapSize.x), size = this.mapSize.x * (1 - 2 * inset);
    aim.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    turn.lookAt(mid.set(0, 0, 0), aim, up);
    toLight.copy(turn).transpose().multiply(eye.matrixWorld);
    const end = this.reach[1];
    let top = -Infinity;
    for (let i = 0; i < 4; i++) {
      near[i].set(i < 2 ? 1 : -1, i === 0 || i === 3 ? 1 : -1, -1).applyMatrix4(eye.projectionMatrixInverse);
      far[i].copy(near[i]).multiplyScalar(end / eye.near).applyMatrix4(toLight);
      near[i].applyMatrix4(toLight);
      top = Math.max(top, near[i].z, far[i].z);
    }
    let from = eye.near;
    this.reach.forEach((to, i) => {
      const fade = to - (to - from) * 0.12;
      this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
      this._cascadeData[i].set(i ? from : -1e10, to, fade, 0);
      mid.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        box[j * 2].lerpVectors(near[j], far[j], (from - eye.near) / (end - eye.near));
        box[j * 2 + 1].lerpVectors(near[j], far[j], (to - eye.near) / (end - eye.near));
        mid.add(box[j * 2]).add(box[j * 2 + 1]);
      }
      mid.multiplyScalar(1 / 8);
      let r = 0, low = Infinity;
      for (const p of box) { r = Math.max(r, p.distanceTo(mid)); low = Math.min(low, p.z); }
      r /= 1 - 1 / size;
      const texel = (2 * r) / size;     // move in whole texels, so edges do not crawl as the camera sways
      mid.x = Math.round(mid.x / texel) * texel;
      mid.y = Math.round(mid.y / texel) * texel;
      const ceiling = top + 40, cam = this._cameras[i];
      mid.z = ceiling + 0.5;
      cam.position.copy(mid.applyMatrix4(turn));
      cam.quaternion.setFromRotationMatrix(turn);
      Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: ceiling - low + 1, coordinateSystem: this.camera.coordinateSystem });
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
      from = fade;
    });
  }
}

export class Sun extends THREE.Light {
  constructor(colour, intensity) {
    super(colour, intensity);
    this.isSunLight = true;
    this.type = 'SunLight';
    this.shadow = new SunShadow();
  }
  dispose() { super.dispose(); this.shadow.dispose(); }
}
