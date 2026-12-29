import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// Keep reflection passes out of the editable scene and GLB exports. Layer 1
// only shows up for the person, so mirrors never recursively render each other.
export class Mirrors {
  private entries = new Map<string, Reflector>()
  private camera: T.PerspectiveCamera
  private scene: T.Scene
  constructor(scene: T.Scene, camera: T.PerspectiveCamera) {
    this.scene = scene
    this.camera = camera
    camera.layers.enable(1)
  }
  sync(group: T.Group) {
    const { id, type } = group.userData
    if (type !== 'vanity-station' && type !== 'wave-mirror') return
    let surface = this.entries.get(id)
    if (!surface) {
      let geometry: T.BufferGeometry | undefined
      group.traverse((o) => {
        if (o instanceof T.Mesh && o.material.name === 'Mirror') geometry = o.geometry.clone()
      })
      if (!geometry) return
      // The free-standing glass leans back 106 mm per metre in salon.py.
      const slope = type === 'wave-mirror' ? Math.atan(0.106) : 0
      geometry.rotateX(slope)
      geometry.computeBoundingBox()
      const level = geometry.boundingBox!.max.z
      geometry.translate(0, 0, -level)
      surface = new Reflector(geometry, {
        color: 0xb6babe,
        textureWidth: 768,
        textureHeight: 640,
        clipBias: 0.0001,
        multisample: 0,
      })
      surface.layers.set(1)
      surface.getReflectionCamera(this.camera).layers.set(0)
      surface.matrixAutoUpdate = false
      surface.userData.level = level
      surface.userData.slope = slope
      this.entries.set(id, surface)
      this.scene.add(surface)
    }
    // Account for independent width, height and depth edits, including a flip.
    const { slope, level } = surface.userData
    const tilt = Math.atan((Math.tan(slope) * group.scale.z) / group.scale.y)
    const position = new T.Vector3(0, 0, level + 0.0015)
      .applyAxisAngle(new T.Vector3(1, 0, 0), -slope)
      .multiply(group.scale)
      .applyQuaternion(group.quaternion)
      .add(group.position)
    const rotation = group.quaternion
      .clone()
      .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -tilt))
    const scale = group.scale.clone()
    scale.y *= Math.cos(slope) / Math.cos(tilt)
    surface.matrix.compose(position, rotation, scale)
    surface.matrixWorldNeedsUpdate = true
    surface.visible = group.visible
  }
  remove(id: string) {
    const surface = this.entries.get(id)
    if (!surface) return
    this.scene.remove(surface)
    surface.geometry.dispose()
    surface.dispose()
    this.entries.delete(id)
  }
  dispose() {
    for (const id of this.entries.keys()) this.remove(id)
  }
}
