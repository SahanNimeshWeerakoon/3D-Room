import * as T from 'three'
import { base, clamp, fit, openings, type Layout, type Item, type Point } from './layout'

const radius = 0.145
const walkingSpeed = 1.35
const lookSpeed = 0.0032
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

function eyeLevel(layout: Layout) {
  const bed = layout.items.find((i) => i.type === 'treatment-bed' && !i.hidden)
  return clamp(2 * (bed?.h ?? base('treatment-bed')[2]), 0.1, layout.room.height - 0.09)
}

type Grab = {
  item: Item
  height: number
  distance: number
  offset: Point
}

// Heading is measured clockwise from -Z. Only the viewing direction pitches,
// so looking at the floor never slows down or tilts the walking plane.
export class Walk {
  camera = new T.PerspectiveCamera(56, 1, 0.025, 40)
  keys = new Set<string>()
  x = 0
  z = 0
  yaw = 0
  pitch = 0
  height = 0
  stride = 0
  speed = 0
  lastTime = 0
  grab: Grab | null = null

  home(layout: Layout) {
    this.stop()
    this.grab = null
    const { room, items } = layout
    this.x = room.length / 2 - 0.18
    this.z = openings(room).door - room.width / 2
    this.height = eyeLevel(layout)
    let targets = items.filter((i) => !i.hidden && i.type === 'vanity-station')
    if (!targets.length) targets = items.filter((i) => !i.hidden && i.type === 'styling-chair')
    const center = (axis: 'x' | 'z') => targets.reduce((sum, i) => sum + i[axis], 0) / targets.length
    const dx = (targets.length ? center('x') : -room.length / 2) - this.x
    const dz = (targets.length ? center('z') : 0) - this.z
    this.yaw = Math.atan2(dx, -dz)
    this.pitch = Math.atan2(-this.height * 0.4, Math.max(1.25, Math.hypot(dx, dz)))
  }

  aim(width: number, height: number, layout: Layout) {
    const c = this.camera
    this.height = eyeLevel(layout)
    c.aspect = width / height
    // Keep both stations in frame on a portrait screen.
    c.fov = clamp(T.MathUtils.radToDeg(2 * Math.atan(0.435 / c.aspect)), 54, 92)
    c.updateProjectionMatrix()
    const bob = reduceMotion.matches || this.grab ? 0 : Math.sin(this.stride * 2) * 0.012 * this.speed
    c.position.set(this.x, this.height + bob, this.z)
    c.rotation.set(this.pitch, -this.yaw, 0, 'YXZ')
    c.updateMatrixWorld()
  }

  press(key: string, down: boolean) {
    if (down) {
      if (!this.keys.size) this.lastTime = performance.now() - 16
      this.keys.add(key)
    } else this.keys.delete(key)
  }
  stop() {
    this.keys.clear()
    this.speed = 0
    this.stride = 0
    this.lastTime = 0
  }

  step(layout: Layout) {
    const now = performance.now()
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 0.08)
    this.lastTime = now
    const forward = Number(this.keys.has('ArrowUp')) - Number(this.keys.has('ArrowDown'))
    const right = Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'))
    const magnitude = Math.hypot(forward, right)
    if (!magnitude) {
      this.speed = 0
      return
    }
    this.speed = Math.min(1, Math.max(0.5, this.speed) + dt * 5)
    const delta = (walkingSpeed * dt * this.speed) / magnitude
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw)
    const prevX = this.x,
      prevZ = this.z
    this.x += (forward * sin + right * cos) * delta
    this.z += (-forward * cos + right * sin) * delta
    // Slide along rotated furniture edges. A mat or a piece above the head
    // shouldn't obstruct the person. Skip the piece currently being carried.
    for (const i of layout.items) {
      if (i.hidden || i.id === this.grab?.item.id || i.h + i.y < 0.075 || i.y > this.height + 0.08)
        continue
      const angle = T.MathUtils.degToRad(i.angle),
        c = Math.cos(angle),
        s = Math.sin(angle)
      const x = (this.x - i.x) * c - (this.z - i.z) * s
      const z = (this.x - i.x) * s + (this.z - i.z) * c
      const dx = x - clamp(x, -i.w / 2, i.w / 2),
        dz = z - clamp(z, -i.d / 2, i.d / 2)
      const dist = Math.hypot(dx, dz)
      if (dist < radius && dist > 0.0001) {
        const k = (radius - dist) / dist
        this.x += (dx * c + dz * s) * k
        this.z += (dz * c - dx * s) * k
      }
    }
    const left = layout.room.length / 2 - radius,
      back = layout.room.width / 2 - radius
    this.x = clamp(this.x, -left, left)
    this.z = clamp(this.z, -back, back)
    this.stride += Math.hypot(this.x - prevX, this.z - prevZ) * 4.5
  }

  take(item: Item, point: T.Vector3) {
    this.grab = {
      item,
      height: point.y,
      distance: Math.hypot(point.x - this.x, point.z - this.z),
      offset: { x: item.x - point.x, z: item.z - point.z },
    }
  }
  look(dx: number, dy: number) {
    this.yaw += dx * lookSpeed
    if (this.grab) {
      // Dragging up pushes the contact point away. Compensate the pitch so
      // the grabbed point stays on the reticle, even around the horizon.
      this.grab.distance = clamp(this.grab.distance * Math.exp(-dy * 0.005), 0.16, 18)
      this.pitch = Math.atan2(this.grab.height - this.height, this.grab.distance)
    } else this.pitch = clamp(this.pitch - dy * lookSpeed, -1.48, 1.42)
  }
  carried(layout: Layout, snap: boolean) {
    const { item, distance, offset } = this.grab!
    return fit(
      {
        ...item,
        x: this.x + Math.sin(this.yaw) * distance + offset.x,
        z: this.z - Math.cos(this.yaw) * distance + offset.z,
      },
      layout.room,
      snap,
    )
  }
}
