import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { buildRoom } from './room'
import { lighting } from './light'
import { Walk } from './walk'
import { Mirrors } from './mirrors'
import {
  base,
  catalog,
  clamp,
  download,
  fit,
  ft,
  imperial,
  kinds,
  type Item,
  type Layout,
  type Point,
  type Kind,
} from './layout'

export type Tool = 'select' | 'pan'
export type Options = {
  selected: string | null
  plan: boolean
  tool: Tool
  measure: boolean
  snap: boolean
  grid: boolean
}
export type Events = {
  select: (id: string | null) => void
  move: (item: Item) => void
  zoom: (v: number) => void
  ready: () => void
  locked: (locked: boolean) => void
  notify: (text: string) => void
  target: (id: string | null, held: boolean) => void
  fail: (error: unknown) => void
}
type Drag = {
  type: 'pan' | 'move' | 'turn' | 'look' | 'carry'
  x: number
  y: number
  start: Point
  time: number
  px: number
  py: number
  item?: Item
  moved: boolean
}
const V = T.Vector3
const mainMaterial: Partial<Record<Kind, string>> = {
  'styling-chair': 'Ivory leather',
  'treatment-bed': 'Cognac upholstery',
  'vanity-station': 'Satin lacquer',
  'wave-mirror': 'Polished brass',
  stool: 'Taupe',
  ottoman: 'Charcoal leather',
  'side-cabinet': 'Satin lacquer',
  'mesh-trolley': 'Powder coated steel',
  'glass-trolley': 'Porcelain',
  plant: 'Porcelain',
  'botanical-rug': 'Woven sand',
  'ring-light': 'Powder coated steel',
  'dryer-stand': 'Chrome',
}
function modelRoot(group: T.Group) {
  group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.castShadow = true
    o.receiveShadow = true
    const m = o.material as T.MeshStandardMaterial
    if (m.name === 'Mirror') {
      m.metalness = 0.42
      m.roughness = 0.29
      m.color.set('#b6c8d0')
      m.envMapIntensity = 1.14
      m.onBeforeCompile = (s) => {
        s.vertexShader =
          'varying vec2 glass;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nglass=position.xy;',
          )
        s.fragmentShader =
          'varying vec2 glass;\n' +
          s.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          float p=fract(glass.x-.49*glass.y+.86);
          float gleam=smoothstep(.34,.38,p)*(1.-smoothstep(.42,.60,p))+.35*smoothstep(.61,.62,p)*(1.-smoothstep(.64,.65,p));
          outgoingLight=mix(outgoingLight,vec3(.48,.54,.55),.32)+gleam*.235+glass.y*.039;
          #include <opaque_fragment>`,
          )
      }
    }
    if (m.name === 'Chrome' || m.name === 'Polished brass') m.envMapIntensity = 2.35
    if (m.name === 'Frosted glass') {
      m.transparent = true
      m.opacity = 0.5
      m.depthWrite = false
    }
    m.userData.original = m.color.getHex()
  })
  return group
}
export class Viewport {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  walk = new Walk()
  mirrors = new Mirrors(this.scene, this.walk.camera)
  planCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 80)
  models = new Map<Kind, T.Group>()
  objects = new Map<string, T.Group>()
  content = new T.Group()
  light: ReturnType<typeof lighting>
  shell: ReturnType<typeof buildRoom>
  layout: Layout
  opt: Options
  canvas: HTMLCanvasElement
  overlay: HTMLCanvasElement
  events: Events
  w = 1
  h = 1
  unit = 1
  targetId: string | null = null
  held = false
  get camera() {
    return this.opt.plan ? this.planCamera : this.walk.camera
  }
  freeLook = false
  get locked() {
    return document.pointerLockElement === this.canvas || this.freeLook
  }
  zoom = 1
  px = 0
  py = 0
  observer: ResizeObserver
  raf = 0
  lookTimer = 0
  dead = false
  drag: Drag | null = null
  ghost: Item | null = null
  handle: T.Vector2 | null = null
  pointers = new Map<number, T.Vector2>()
  pinch = 0
  space = false
  constructor(
    canvas: HTMLCanvasElement,
    overlay: HTMLCanvasElement,
    layout: Layout,
    opt: Options,
    events: Events,
  ) {
    this.canvas = canvas
    this.overlay = overlay
    this.layout = layout
    this.opt = opt
    this.events = events
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(2, Math.max(window.devicePixelRatio, 1.3)))
    this.walk.home(layout)
    this.light = lighting(this.renderer, this.scene)
    this.shell = buildRoom(this.layout.room)
    this.scene.add(this.shell.root, this.content)
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(canvas)
    this.resize()
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.cancel)
    canvas.addEventListener('wheel', this.wheel, { passive: false })
    document.addEventListener('pointerlockchange', this.lockChange)
    document.addEventListener('pointerlockerror', this.fallbackLook)
    document.addEventListener('mousemove', this.lockedMove)
    window.addEventListener('blur', this.blur)
    canvas.oncontextmenu = (e) => e.preventDefault()
    const loader = new GLTFLoader()
    Promise.all([
      ...kinds.map(async (k) => {
        const model = await loader.loadAsync('./' + k + '.glb')
        this.models.set(k, modelRoot(model.scene))
      }),
      new EXRLoader().loadAsync('./studio.exr').then((env) => {
        env.mapping = T.EquirectangularReflectionMapping
        this.scene.environment = env
      }),
    ])
      .then(() => {
        if (this.dead) return
        this.sync(this.layout, this.opt)
        this.render()
        events.ready()
      })
      .catch(events.fail)
  }
  resize = () => {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    this.w = w
    this.h = h
    this.renderer.setSize(w, h, false)
    this.overlay.width = w * 2
    this.overlay.height = h * 2
    this.request()
  }
  sync(layout: Layout, opt: Options) {
    const roomChanged = layout.room !== this.layout.room
    if (roomChanged) {
      this.scene.remove(this.shell.root)
      this.shell.dispose()
      this.shell = buildRoom(layout.room)
      this.scene.add(this.shell.root)
    }
    const reset = this.opt.plan !== opt.plan
    this.opt = opt
    this.layout = layout
    if (reset || roomChanged) this.home()
    if (reset && !opt.plan)
      this.overlay.getContext('2d')!.clearRect(0, 0, this.overlay.width, this.overlay.height)
    this.canvas.style.cursor = opt.plan ? (opt.tool === 'select' ? 'default' : 'grab') : 'grab'
    for (const [id, g] of this.objects) {
      if (!layout.items.some((i) => i.id === id && i.type === g.userData.type)) {
        this.content.remove(g)
        this.objects.delete(id)
        this.mirrors.remove(id)
        g.traverse((o) => {
          if (o instanceof T.Mesh) o.material.dispose()
        })
      }
    }
    for (const i of layout.items) {
      const model = this.models.get(i.type)
      if (!model) continue
      if (!this.objects.has(i.id)) {
        const g = model.clone()
        g.userData = { id: i.id, type: i.type }
        g.name = catalog[i.type][0]
        g.traverse((o) => {
          if (o instanceof T.Mesh) {
            const mat = o.material
            o.material = mat.clone()
            o.material.onBeforeCompile = mat.onBeforeCompile
            o.userData.id = i.id
          }
        })
        this.objects.set(i.id, g)
        this.content.add(g)
      }
      this.apply(i)
    }
    const { length, width, height } = layout.room
    this.light.update(Math.hypot(length, width, height) * 0.57)
    this.request()
  }
  apply(i: Item) {
    const g = this.objects.get(i.id)
    if (!g) return
    const [w, d, h] = base(i.type)
    g.visible = !i.hidden
    g.position.set(i.x, i.y + 0.001, i.z)
    g.rotation.y = T.MathUtils.degToRad(i.angle)
    g.scale.set(((i.flip ? -1 : 1) * i.w) / w, i.h / h, i.d / d)
    g.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === mainMaterial[i.type])
        o.material.color.set(i.tint || o.material.userData.original)
    })
    this.mirrors.sync(g)
    this.renderer.shadowMap.needsUpdate = true
  }
  request = () => {
    if (this.raf || this.dead) return
    this.raf = requestAnimationFrame(this.render)
  }
  render = () => {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    const {
      w,
      h,
      layout: { room: r },
      opt: { plan },
    } = this
    this.shell.sides.forEach((side) => (side.visible = !plan))
    this.shell.plan.visible = plan
    this.shell.ceiling.visible = !plan
    this.shell.shadow.visible = plan
    if (!plan) {
      if (this.walk.keys.size) {
        this.walk.step(this.layout)
        if (this.walk.grab) this.carry()
        this.request()
      }
      this.walk.aim(w, h, this.layout)
      this.light.draw(this.walk.camera, !!this.walk.keys.size || !!this.lookTimer)
      this.handle = null
      const id = this.walk.grab?.item.id ?? this.aimed()?.item.id ?? null
      const held = !!this.ghost
      if (id !== this.targetId || held !== this.held) {
        this.targetId = id
        this.held = held
        this.events.target(id, held)
      }
      return
    }
    const c = this.planCamera
    const fit = Math.min((w - (w < 720 ? 56 : 96)) / (r.length + 0.228), (h - 185) / (r.width + 0.228))
    this.unit = Math.max(5, fit) * this.zoom
    const u = this.unit
    c.position.set(-this.px / u, 30, (7 - this.py) / u)
    c.rotation.set(-Math.PI / 2, 0, 0)
    c.left = -w / 2 / u
    c.right = -c.left
    c.top = h / 2 / u
    c.bottom = -c.top
    c.updateMatrixWorld()
    c.updateProjectionMatrix()
    this.light.draw(c)
    this.drawGuides()
  }
  screen(x: number, y: number, z: number) {
    const p = new V(x, y, z).project(this.camera)
    return new T.Vector2(((p.x + 1) * this.w) / 2, ((1 - p.y) * this.h) / 2)
  }
  drawGuides() {
    const ctx = this.overlay.getContext('2d')!
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, this.w, this.h)
    const { length: l, width: w } = this.layout.room
    const path = (p: T.Vector2, q: T.Vector2) => {
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
      ctx.stroke()
    }
    if (this.opt.grid) {
      ctx.lineWidth = 0.8
      ctx.strokeStyle = 'rgba(70,58,42,.26)'
      for (let i = ft; i < l - 0.001; i += ft)
        path(this.screen(i - l / 2, 0, -w / 2), this.screen(i - l / 2, 0, w / 2))
      for (let i = ft; i < w - 0.001; i += ft)
        path(this.screen(-l / 2, 0, i - w / 2), this.screen(l / 2, 0, i - w / 2))
    }
    if (this.opt.measure) {
      const x = l / 2,
        z = w / 2
      const origin = this.screen(0, 0, 0)
      const dimension = (p: T.Vector2, q: T.Vector2, s: string) => {
        if (p.distanceTo(q) < 72) return
        const along = q.clone().sub(p).normalize()
        if (along.x < 0) along.negate()
        const out = new T.Vector2(-along.y, along.x)
        if (out.dot(p.clone().sub(origin)) < 0) out.negate()
        const gap = this.w < 720 ? 23 : 32
        const shifted = (v: T.Vector2, t: number) => v.clone().addScaledVector(out, t)
        const mid = shifted(p.clone().lerp(q, 0.5), gap)
        const start = shifted(p, gap),
          end = shifted(q, gap)
        ctx.strokeStyle = '#999992'
        ctx.lineWidth = 0.95
        for (const v of [p, q]) path(shifted(v, 7), shifted(v, gap + 6))
        ctx.font = '550 12px "Inter Variable",sans-serif'
        const pad = ctx.measureText(s).width / 2 + 8
        const dir = q.clone().sub(p).normalize()
        path(start, mid.clone().addScaledVector(dir, -pad))
        path(mid.clone().addScaledVector(dir, pad), end)
        ctx.save()
        ctx.translate(mid.x, mid.y)
        ctx.rotate(Math.atan2(along.y, along.x))
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#54544f'
        ctx.fillText(s, 0, 0.4)
        ctx.restore()
      }
      const y = 0
      dimension(this.screen(-x, y, z), this.screen(x, y, z), imperial(l))
      dimension(this.screen(x, y, -z), this.screen(x, y, z), imperial(w))
    }
    this.handle = null
    const item = this.ghost || this.layout.items.find((i) => i.id === this.opt.selected)
    if (!item || item.hidden || this.opt.tool !== 'select') return
    const { x, y, z, angle } = item
    const a = (angle * Math.PI) / 180
    const pt = (u: number, v: number) =>
      this.screen(x + u * Math.cos(a) + v * Math.sin(a), y, z - u * Math.sin(a) + v * Math.cos(a))
    const hw = item.w / 2 + 0.034,
      hd = item.d / 2 + 0.034
    const corners = [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)]
    ctx.strokeStyle = item.locked ? '#726b61' : '#ed6527'
    ctx.lineWidth = 2
    ctx.fillStyle = '#fff'
    corners.forEach((p, i) => path(p, corners[(i + 1) % 4]))
    for (const p of corners) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    if (!item.locked) {
      const anchor = pt(0, hd),
        center = pt(0, 0)
      const p = anchor.clone().sub(center).setLength(28).add(anchor)
      this.handle = p
      path(anchor, p)
      ctx.beginPath()
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3.8, -1.5, 3.25)
      ctx.stroke()
    }
  }
  ray(x: number, y: number) {
    const rect = this.canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2(((x - rect.left) / this.w) * 2 - 1, 1 - ((y - rect.top) / this.h) * 2),
      this.camera,
    )
    return ray
  }
  at(x: number, y: number, elevation = 0) {
    const point = new V()
    const ray = this.ray(x, y).ray
    if (!ray.intersectPlane(new T.Plane(new V(0, 1, 0), -elevation), point)) ray.at(2, point)
    return { x: point.x, z: point.z }
  }
  pick(x: number, y: number) {
    const hit = this.ray(x, y).intersectObjects(
      this.content.children.filter((o) => o.visible),
      true,
    )[0]
    return this.layout.items.find((i) => i.id === hit?.object.userData.id)
  }
  overHandle(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect()
    return this.handle && this.handle.distanceTo(new T.Vector2(x - r.left, y - r.top)) < 14
  }
  aimed() {
    const ray = new T.Raycaster()
    // The physical mouse location never determines a walk-mode selection.
    ray.setFromCamera(new T.Vector2(0, 0), this.walk.camera)
    const hit = ray.intersectObjects(
      this.content.children.filter((o) => o.visible),
      true,
    )[0]
    const item = hit && this.layout.items.find((i) => i.id === hit.object.userData.id)
    if (item) return { item, point: hit.point }
  }
  async mouseLook() {
    if (this.opt.plan || this.locked) return
    this.canvas.focus({ preventScroll: true })
    try {
      await this.canvas.requestPointerLock()
    } catch {
      this.fallbackLook()
    }
  }
  // Embedded browsers may decline pointer lock. In that case still support
  // relative mouse movement within the canvas and let the user exit with Esc.
  fallbackLook = () => {
    if (this.dead || this.opt.plan || this.locked) return
    this.freeLook = true
    this.events.locked(true)
  }
  unlock() {
    if (this.freeLook) {
      this.freeLook = false
      this.lockChange()
    }
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }
  lockChange = () => {
    this.freeLook = false
    this.events.locked(this.locked)
    if (!this.locked) this.blur()
  }
  lockedMove = (e: MouseEvent) => {
    if (this.freeLook && e.target !== this.canvas) return
    if (this.locked && !this.opt.plan) this.rotateView(e.movementX, e.movementY)
  }
  blur = () => {
    this.pointers.clear()
    this.walk.stop()
    this.space = false
    this.stop()
  }
  walkKey(key: string, down: boolean) {
    if (this.opt.plan) return
    const fresh = !this.walk.keys.has(key)
    if (!down && !this.walk.keys.has(key)) return
    this.walk.press(key, down)
    if (down && fresh) {
      this.walk.step(this.layout)
      if (this.walk.grab) this.carry()
    }
    if (!this.walk.keys.size) this.walk.stop()
    this.request()
  }
  carry() {
    this.ghost = this.walk.carried(this.layout, this.opt.snap)
    this.apply(this.ghost)
    if (this.drag) this.drag.moved = true
  }
  rotateView(dx: number, dy: number) {
    if (!dx && !dy) return
    if (this.drag) this.drag.moved = true
    this.walk.look(dx, dy)
    clearTimeout(this.lookTimer)
    this.lookTimer = window.setTimeout(() => {
      this.lookTimer = 0
      this.request()
    }, 110)
    if (this.walk.grab) this.carry()
    this.request()
  }
  down = (e: PointerEvent) => {
    const { clientX: x, clientY: y } = e
    this.canvas.focus({ preventScroll: true })
    if (document.pointerLockElement !== this.canvas) this.canvas.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, new T.Vector2(x, y))
    if (this.pointers.size === 2) {
      this.pinch = this.distance() / this.zoom
      this.stop()
      return
    }
    const time = performance.now()
    if (!this.opt.plan) {
      const hit = e.button === 0 && !e.shiftKey ? this.aimed() : undefined
      const item = hit?.item
      if (hit && !hit.item.locked) this.walk.take(hit.item, hit.point)
      if (item) this.events.select(item.id)
      this.drag = {
        type: this.walk.grab ? 'carry' : 'look',
        x,
        y,
        start: { x: 0, z: 0 },
        item,
        moved: false,
        time,
        px: 0,
        py: 0,
      }
      this.canvas.style.cursor = 'grabbing'
      return
    }
    const tool = this.space || e.shiftKey || e.button !== 0 ? 'pan' : this.opt.tool
    const turn = tool === 'select' && this.overHandle(x, y)
    const item =
      tool !== 'select'
        ? undefined
        : turn
          ? this.layout.items.find((i) => i.id === this.opt.selected)
          : this.pick(x, y)
    this.drag = {
      type: item && !item.locked ? (turn ? 'turn' : 'move') : 'pan',
      x,
      y,
      start: this.at(x, y, item?.y),
      px: this.px,
      py: this.py,
      time,
      item,
      moved: false,
    }
    if (item) this.events.select(item.id)
    this.canvas.style.cursor = 'grabbing'
  }
  distance() {
    const [a, b] = Array.from(this.pointers.values())
    return a.distanceTo(b)
  }
  move = (e: PointerEvent) => {
    const { clientX: x, clientY: y } = e
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, new T.Vector2(x, y))
    if (!this.opt.plan) {
      if (!this.drag || this.locked) return
      const d = this.drag
      const dx = x - d.x,
        dy = y - d.y
      if (!d.moved && dx * dx + dy * dy < 9) return
      // Swipe to look on touchscreens. Hold briefly before dragging furniture.
      if (e.pointerType === 'touch' && !d.moved && performance.now() - d.time < 230) {
        this.walk.grab = null
        d.type = 'look'
      }
      d.x = x
      d.y = y
      this.rotateView(dx, dy)
      return
    }
    if (this.pointers.size === 2) {
      this.setZoom(this.distance() / this.pinch)
      return
    }
    const d = this.drag
    if (!d) {
      this.canvas.style.cursor =
        this.opt.tool !== 'select' || this.space
          ? 'grab'
          : this.overHandle(x, y)
            ? 'crosshair'
            : this.pick(x, y)
              ? 'move'
              : 'default'
      return
    }
    const dx = x - d.x,
      dy = y - d.y
    if (!d.moved && dx * dx + dy * dy < 9) return
    d.moved = true
    if (d.type === 'pan') {
      this.px = d.px + dx
      this.py = d.py + dy
    }
    if (d.item && (d.type === 'move' || d.type === 'turn')) {
      const p = this.at(x, y, d.item.y),
        i = d.item
      const next = { ...i }
      if (d.type === 'turn') {
        const step = this.opt.snap ? 15 : 1
        next.angle = Math.round((Math.atan2(p.x - i.x, p.z - i.z) * 180) / Math.PI / step) * step
      } else {
        next.x = i.x + p.x - d.start.x
        next.z = i.z + p.z - d.start.z
      }
      this.ghost = fit(next, this.layout.room, this.opt.snap && d.type === 'move')
      this.apply(this.ghost)
    }
    this.request()
  }
  up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
    const d = this.drag
    if (this.ghost) this.events.move(this.ghost)
    else if (d && !d.moved && !d.item && this.opt.tool === 'select') {
      this.events.select(null)
      if (!this.opt.plan && e.pointerType === 'mouse' && e.button === 0 && !this.locked) this.mouseLook()
    }
    this.ghost = null
    this.drag = null
    this.walk.grab = null
    this.canvas.style.cursor = this.opt.plan && this.opt.tool === 'select' ? 'default' : 'grab'
    this.request()
  }
  stop() {
    if (this.ghost && this.drag?.item) this.apply(this.drag.item)
    this.ghost = null
    this.drag = null
    this.walk.grab = null
    this.request()
  }
  cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
    this.stop()
  }
  wheel = (e: WheelEvent) => {
    e.preventDefault()
    if (!this.opt.plan) {
      const scale = e.deltaMode === 1 ? 15 : e.deltaMode === 2 ? this.h : 1
      this.rotateView(e.deltaX * scale * 0.74, e.deltaY * scale * 0.74)
      return
    }
    if (!this.drag) this.setZoom(this.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.009 : 0.0015)), e)
  }
  setZoom(v: number, e?: WheelEvent) {
    v = clamp(v, 0.45, 4.5)
    const rect = this.canvas.getBoundingClientRect()
    const x = e ? e.clientX - rect.left - this.w / 2 : 0,
      y = e ? e.clientY - rect.top - this.h / 2 : 0
    this.px = x - ((x - this.px) * v) / this.zoom
    this.py = y - ((y - this.py) * v) / this.zoom
    this.zoom = v
    this.events.zoom(Math.round(v * 100))
    this.request()
  }
  home() {
    this.px = this.py = 0
    this.stop()
    clearTimeout(this.lookTimer)
    this.lookTimer = 0
    this.walk.home(this.layout)
    if (this.opt.plan) this.unlock()
    this.setZoom(1)
  }
  picture() {
    this.render()
    const canvas = document.createElement('canvas')
    canvas.width = this.canvas.width
    canvas.height = this.canvas.height
    const c = canvas.getContext('2d')!
    c.fillStyle = '#f5f5f2'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.drawImage(this.canvas, 0, 0)
    canvas.toBlob((blob) => {
      if (blob) download(blob, this.layout.name + '.png')
    })
  }
  async exportModel() {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const output = new T.Scene()
    const room = this.shell.root.clone()
    for (const o of room.children.slice()) {
      if (
        o.name === 'Plan outlines' ||
        o.name === 'Walkthrough ceiling' ||
        (o instanceof T.Mesh && o.material instanceof T.ShaderMaterial)
      )
        room.remove(o)
      else o.visible = true
    }
    output.add(room, this.content.clone())
    const bytes = await new GLTFExporter().parseAsync(output, { binary: true, onlyVisible: true })
    download(new Blob([bytes as ArrayBuffer], { type: 'model/gltf-binary' }), this.layout.name + '.glb')
  }
  dispose() {
    this.dead = true
    clearTimeout(this.lookTimer)
    this.unlock()
    document.removeEventListener('pointerlockchange', this.lockChange)
    document.removeEventListener('pointerlockerror', this.fallbackLook)
    document.removeEventListener('mousemove', this.lockedMove)
    window.removeEventListener('blur', this.blur)
    this.observer.disconnect()
    cancelAnimationFrame(this.raf)
    const c = this.canvas
    c.removeEventListener('pointerdown', this.down)
    c.removeEventListener('pointermove', this.move)
    c.removeEventListener('pointerup', this.up)
    c.removeEventListener('pointercancel', this.cancel)
    c.removeEventListener('wheel', this.wheel)
    this.shell.dispose()
    this.mirrors.dispose()
    this.scene.environment?.dispose()
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.dispose()
        o.geometry.dispose()
      }
    })
    this.light.dispose()
    this.renderer.dispose()
  }
}
