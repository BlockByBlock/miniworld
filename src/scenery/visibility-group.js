// A group of things that costs nothing while nobody can see it, such as a far room.
import { Group } from 'three';

export class VisibilityGroup extends Group {
  updateMatrixWorld(force) {
    // Three.js traverses invisible children during the scene's matrix update.
    if (this.visible) super.updateMatrixWorld(force);
  }
}
