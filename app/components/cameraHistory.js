import * as THREE from 'three';

const view = new THREE.Matrix4();
const translation = new THREE.Matrix4();
const position = new THREE.Vector3();
const quaternion = new THREE.Quaternion();
const scale = new THREE.Vector3();

export class CameraHistory {
  constructor() {
    this.matrix = new THREE.Matrix4();
    this.viewProjection = new THREE.Matrix4();
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.moved = 0;
    this.turned = 0;
    this.valid = false;
    this.primed = false;
  }

  reset() {
    this.primed = false;
    this.valid = false;
  }

  update(camera) {
    camera.matrixWorld.decompose(position, quaternion, scale);
    this.moved = this.primed ? position.distanceTo(this.position) : 0;
    this.turned = this.primed ? quaternion.angleTo(this.quaternion) : 0;
    this.valid = this.primed && this.moved < 200;
    if (this.primed) this.matrix.copy(this.viewProjection).multiply(translation.makeTranslation(position.x, position.y, position.z));
    view.copy(camera.matrixWorld).invert();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, view);
    if (!this.primed) this.matrix.copy(this.viewProjection).multiply(translation.makeTranslation(position.x, position.y, position.z));
    this.position.copy(position);
    this.quaternion.copy(quaternion);
    this.primed = true;
  }
}
