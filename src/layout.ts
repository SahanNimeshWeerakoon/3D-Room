import dimensions from './dimensions.json'
import placement from '../blender/placement.json'

export const catalog = {
  'styling-chair': ['Styling chair', 'Seating', 'salon barber hair armchair gold'],
  'vanity-station': ['Vanity station', 'Stations', 'desk white mirror shelf dressing table'],
  'treatment-bed': ['Treatment bed', 'Stations', 'massage facial table couch'],
  'wave-mirror': ['Wave mirror', 'Decor', 'standing wavy floor gold'],
  'mesh-trolley': ['Mesh trolley', 'Storage', 'black cart wheeled'],
  'glass-trolley': ['Glass trolley', 'Storage', 'white cart wheeled'],
  stool: ['Round stool', 'Seating', 'taupe seat'],
  'side-cabinet': ['Side cabinet', 'Storage', 'drawer white cupboard'],
  'ring-light': ['Ring light', 'Equipment', 'led stand lighting'],
  ottoman: ['Ottoman', 'Seating', 'black footstool tufted pouf'],
  'dryer-stand': ['Dryer stand', 'Equipment', 'chrome holder hairdryer'],
  plant: ['Potted plant', 'Decor', 'green foliage'],
  'botanical-rug': ['Botanical rug', 'Decor', 'mat floor'],
} as const
export type Kind = keyof typeof catalog
export const kinds = Object.keys(catalog) as Kind[]
export const inch = 0.0254,
  ft = 0.3048
export const base = (type: Kind) => dimensions[type]
export type Item = {
  id: string
  type: Kind
  x: number
  z: number
  y: number
  angle: number
  flip: boolean
  w: number
  d: number
  h: number
  locked: boolean
  hidden: boolean
  tint: string
}
export type Room = {
  length: number
  width: number
  height: number
  wall: string
  floor: string
  backWindow: number
  frontWindow: number
  door: number
}
export type Layout = { name: string; room: Room; items: Item[] }
export type Point = { x: number; z: number }
export const storageKey = 'roomform.salon.v1'
export const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi)
// Positions are opening centerlines measured from the left or back inside corner.
export function openings(r: Room) {
  const backWidth = Math.min(2.11, r.length * 0.44),
    frontWidth = Math.min(1.48, r.length * 0.36)
  const within = (length: number, width: number, position: number) =>
    clamp(position, width / 2 + 0.07, length - width / 2 - 0.07)
  return {
    backWidth,
    frontWidth,
    backWindow: within(r.length, backWidth, r.backWindow),
    frontWindow: within(r.length, frontWidth, r.frontWindow),
    door: within(r.width, 0.926, r.door),
  }
}
export function imperial(m: number) {
  const i = Math.round(m / inch)
  return Math.floor(i / 12) + '′ ' + (i % 12) + '″'
}
export function footprint({ angle, w, d }: Item) {
  const a = (angle * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a))
  return [(c * w + s * d) / 2, (s * w + c * d) / 2]
}
export function fit(item: Item, room: Room, snap = false) {
  const [dx, dz] = footprint(item)
  const scale = Math.min(1, room.length / (2 * dx), room.width / (2 * dz))
  const adjust = (v: number, limit: number) => {
    const bound = Math.max(limit, 0)
    return clamp(snap ? Math.round(v / (inch * 3)) * inch * 3 : v, -bound, bound)
  }
  return {
    ...item,
    angle: ((item.angle % 360) + 360) % 360,
    w: item.w * scale,
    d: item.d * scale,
    h: Math.min(item.h, room.height),
    x: adjust(item.x, room.length / 2 - dx * scale),
    z: adjust(item.z, room.width / 2 - dz * scale),
    y: clamp(item.y, 0, Math.max(0, room.height - item.h)),
  }
}
export const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export function createItem(type: Kind, x = 0, z = 0, angle = 0, scale = 1): Item {
  const [w, d, h] = base(type)
  return {
    type,
    x,
    z,
    y: 0,
    angle,
    flip: false,
    id: newId(),
    w: w * scale,
    d: d * scale,
    h: h * scale,
    locked: false,
    hidden: false,
    tint: '',
  }
}
export function initial(): Layout {
  const room = {
    length: 17 * ft,
    width: 10.5 * ft,
    height: 10 * ft,
    wall: '#f4eee5',
    floor: '#e3d9cb',
    backWindow: 2.008,
    frontWindow: 1.529,
    door: 2.475,
  }
  const items = placement.map((p) =>
    fit(
      {
        ...createItem(p.type as Kind, p.x, p.z, p.angle, p.scale),
        flip: p.flip ?? false,
      },
      room,
    ),
  )
  return { name: 'My Salon', room, items }
}
export function place(layout: Layout, item: Item, point?: Point, snap = false) {
  if (point) return fit({ ...item, ...point }, layout.room, snap)
  const fitted = fit(item, layout.room)
  const [dx, dz] = footprint(fitted)
  // Try nearby open footprints first, without forbidding overlap (e.g. items over a rug).
  for (let ring = 0; ring <= 90; ring++) {
    const count = ring ? ring * 8 : 1
    for (let k = 0; k < count; k++) {
      const t = (k / count) * Math.PI * 2
      const next = fit(
        { ...fitted, x: item.x + Math.cos(t) * ring * 0.1, z: item.z + Math.sin(t) * ring * 0.1 },
        layout.room,
        snap,
      )
      if (
        !layout.items.some((o) => {
          if (o.hidden || o.type === 'botanical-rug' || o.y >= item.y + item.h || o.y + o.h <= item.y)
            return false
          const [x, z] = footprint(o)
          return Math.abs(o.x - next.x) < x + dx + 0.025 && Math.abs(o.z - next.z) < z + dz + 0.025
        })
      )
        return next
    }
  }
  return fit({ ...fitted, x: item.x + 0.18, z: item.z + 0.18 }, layout.room, snap)
}
export function parseLayout(json: string): Layout {
  const data = JSON.parse(json) as Layout,
    r = data.room
  const color = (c: string) => /^#[\da-f]{6}$/i.test(c)
  if (
    !r ||
    ![r.length, r.width, r.height].every(
      (v, i) => Number.isFinite(v) && v >= ft * (i === 2 ? 7 : 6) && v <= ft * (i === 2 ? 18 : 40),
    ) ||
    !color(r.floor) ||
    !color(r.wall) ||
    typeof data.name !== 'string' ||
    !Array.isArray(data.items)
  )
    throw Error('Invalid room')
  if (![r.backWindow, r.frontWindow, r.door].every(Number.isFinite)) throw Error('Invalid openings')
  const ids = new Set<string>()
  const items = data.items.map((i) => {
    if (
      typeof i.flip !== 'boolean' ||
      !kinds.includes(i.type) ||
      typeof i.id !== 'string' ||
      ids.has(i.id) ||
      ![i.x, i.y, i.z, i.angle, i.w, i.h, i.d].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5) ||
      Math.min(i.w, i.h, i.d) < 0.001 ||
      typeof i.hidden !== 'boolean' ||
      typeof i.locked !== 'boolean' ||
      !(i.tint === '' || color(i.tint))
    )
      throw Error('Invalid item')
    ids.add(i.id)
    return fit(i, r)
  })
  return { room: r, items, name: data.name.slice(0, 52) }
}
export function restore() {
  try {
    const json = localStorage.getItem(storageKey)
    if (json) return parseLayout(json)
  } catch {
    /* start a fresh project */
  }
  return initial()
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
