import * as T from 'three'
import { openings, type Room } from './layout'

function material(color: string, roughness = 0.66, metalness = 0) {
  return new T.MeshStandardMaterial({ color, roughness, metalness })
}
const unit = new T.BoxGeometry(1, 1, 1)
function block(
  parent: T.Group,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const mesh = new T.Mesh(unit, mat)
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// Recesses, a sliding metal frame and two-tone translucent roller blinds.
function windowWall(
  group: T.Group,
  span: number,
  height: number,
  x: number,
  w: number,
  paint: T.Material,
  skirt: T.Material,
) {
  const frame = material('#393732', 0.54, 0.32)
  const rail = material('#bcaa96')
  const fabric = material('#ddc6a9')
  const sheer = material('#ffefdd')
  const daylight = new T.MeshBasicMaterial({ color: '#fffdf2' })
  const glass = new T.MeshBasicMaterial({ color: '#f4fafb' })
  glass.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 glassUV;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nglassUV=uv;')
    s.fragmentShader =
      'varying vec2 glassUV;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec2 uv=glassUV;
      float mist=.4*sin(uv.x*14.)+.26*sin(uv.x*23.)+.14*sin(uv.x*41.)+.1*sin(uv.x*79.);
      float trees=1.-smoothstep(.0,.32,uv.y-mist*.15);
      outgoingLight=mix(vec3(1.4,1.68,1.8),vec3(.53,.68,.48),trees*.83);
      outgoingLight+=.085*sin((uv.x+.28*uv.y)*22.);
      #include <opaque_fragment>`,
      )
  }
  const head = Math.min(height - 0.16, 2.42),
    sill = 0.95
  for (const [a, b] of [
    [-span / 2, x - w / 2],
    [x + w / 2, span / 2],
  ]) {
    block(group, paint, (a + b) / 2, height / 2, -0.057, b - a, height, 0.114)
  }
  block(group, paint, x, sill / 2, -0.057, w, sill, 0.114)
  block(group, paint, x, (height + head) / 2, -0.057, w, height - head, 0.114)
  block(group, skirt, 0, 0.05, 0.006, span, 0.1, 0.012)
  block(group, glass, x, (head + sill) / 2, -0.099, w, head - sill, 0.012)
  for (const a of [x - w / 2 + 0.019, x, x + w / 2 - 0.019])
    block(group, frame, a, (head + sill) / 2, -0.064, 0.04, head - sill, 0.058)
  for (const h of [head - 0.02, sill + 0.02]) block(group, frame, x, h, -0.064, w, 0.041, 0.058)
  block(group, material('#fbf9f1'), x, sill - 0.011, -0.027, w + 0.055, 0.032, 0.166)
  const drop = (head - sill) * 0.46
  block(group, daylight, x, head - drop / 2, 0.011, w + 0.055, drop, 0.009)
  block(group, rail, x, head + 0.044, 0.052, w + 0.136, 0.071, 0.097)
  for (let i = 0; i < 7; i++) {
    const y = head - (drop * (i + 0.48)) / 7
    block(group, sheer, x, y, 0.04, w + 0.09, drop / 7, 0.012)
    block(group, fabric, x, y + 0.016, 0.05, w + 0.09, drop / 10, 0.015)
  }
  block(group, rail, x, head - drop, 0.049, w + 0.09, 0.022, 0.027)
  for (const offset of [0.039, 0.046])
    block(group, rail, x + w / 2 + offset, head - 0.491, 0.066, 0.004, 1.01, 0.004)
}

export function buildRoom(r: Room) {
  const { length: l, width: w, height: h } = r
  const { backWidth, frontWidth, backWindow, frontWindow, door } = openings(r)
  const north = backWindow - l / 2,
    south = l / 2 - frontWindow
  const root = new T.Group()
  const sides = [0, 1, 2, 3].map((i) => {
    const g = new T.Group()
    g.name = ['North', 'West', 'South', 'East'][i] + ' wall'
    g.rotation.y = (Math.PI / 2) * i
    g.position.set((-Math.sin(g.rotation.y) * l) / 2, 0, (-Math.cos(g.rotation.y) * w) / 2)
    root.add(g)
    return g
  })
  const floor = material(r.floor, 0.5),
    paint = material(r.wall, 0.78)
  const skirt = material('#cdc0b0'),
    rim = material('#b0a596')
  // Soft bounce near the ceiling and window light across the tile.
  for (const mat of [floor, paint]) {
    mat.onBeforeCompile = (s) => {
      s.uniforms.windowCenter = { value: north }
      s.uniforms.halfSize = { value: new T.Vector3(l / 2, h, w / 2) }
      s.vertexShader =
        'varying vec3 world;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nworld=(modelMatrix*vec4(position,1.)).xyz;',
        )
      s.fragmentShader =
        'uniform float windowCenter; uniform vec3 halfSize; varying vec3 world;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        float d=world.z+halfSize.z;
        float k=world.x-windowCenter-.46*d;
        float span=min(1.055,halfSize.x*.44);
        float pool=(1.-smoothstep(span-.06,span+.04,abs(k)))*smoothstep(.03,.095,abs(k))*
          smoothstep(1.02,1.16,d)*(1.-smoothstep(2.69,2.9,d));
        if (world.y<.001) {
          vec2 uv=(world.xz/(halfSize.xz*2.)+.5)*floor(halfSize.xz*2./.6096+.5);
          vec2 edge=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.0001));
          float line=1.-smoothstep(.05,1.05,min(edge.x,edge.y));
          outgoingLight *= .89+.11*smoothstep(0.,1.6,d)-.175*line;
          outgoingLight += vec3(1.,.91,.73)*.43*pool;
        } else {
  
          float along=max(abs(halfSize.x-abs(world.x)),abs(halfSize.z-abs(world.z)));
          outgoingLight *= .84+.21*world.y/halfSize.y-.09*exp(-along*4.)-.13*exp(-world.y*5.);
          if(world.y>=halfSize.y-.001) outgoingLight+=.17;
        }
        #include <opaque_fragment>`,
        )
    }
  }
  block(root, rim, 0, -0.091, 0, l + 0.228, 0.134, w + 0.228)
  const nx = Math.round(l / 0.6096),
    nz = Math.round(w / 0.6096)
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      block(
        root,
        floor,
        l * ((i + 0.5) / nx - 0.5),
        -0.014,
        w * ((j + 0.5) / nz - 0.5),
        l / nx,
        0.028,
        w / nz,
      )
    }
  windowWall(sides[0], l + 0.228, h, north, backWidth, paint, skirt)
  windowWall(sides[2], l + 0.228, h, south, frontWidth, paint, skirt)
  block(sides[1], paint, 0, h / 2, -0.057, w, h, 0.114)
  block(sides[1], skirt, 0, 0.05, 0.006, w, 0.1, 0.012)
  const doorCenter = door - w / 2
  const dark = material('#443e39')
  const brass = material('#d0aa65', 0.26, 0.8)
  const east = sides[3],
    head = Math.min(h - 0.04, 2.15)
  for (const [a, b] of [
    [-w / 2, doorCenter - 0.463],
    [doorCenter + 0.463, w / 2],
  ]) {
    block(east, paint, (a + b) / 2, h / 2, -0.057, b - a, h, 0.114)
    block(east, skirt, (a + b) / 2, 0.05, 0.006, b - a, 0.1, 0.012)
  }
  block(east, paint, doorCenter, (head + h) / 2, -0.057, 0.926, h - head, 0.114)
  block(east, dark, doorCenter, head / 2, -0.066, 0.926, head, 0.04)
  for (const x of [doorCenter - 0.46, doorCenter + 0.46])
    block(east, dark, x, head / 2, -0.024, 0.05, head, 0.087)
  block(east, dark, doorCenter, head, -0.024, 0.97, 0.05, 0.087)
  block(east, brass, doorCenter - 0.36, 0.977, 0.014, 0.044, 0.135, 0.138)
  block(east, brass, doorCenter - 0.296, 1, 0.086, 0.15, 0.02, 0.019)
  const plan = new T.Group()
  plan.name = 'Plan outlines'
  for (const [i, side] of sides.entries()) {
    const border = new T.Group()
    border.position.copy(side.position)
    border.rotation.copy(side.rotation)
    plan.add(border)
    const span = i % 2 ? w : l + 0.228
    const lines =
      i === 3
        ? [
            [-w / 2, doorCenter - 0.463],
            [doorCenter + 0.463, w / 2],
          ]
        : [[-span / 2, span / 2]]
    for (const [a, b] of lines) block(border, dark, (a + b) / 2, 0, -0.057, b - a, 0.02, 0.114)
    if (i === 0 || i === 2)
      block(
        border,
        material('#fcf2dc'),
        i === 0 ? north : south,
        0.015,
        -0.057,
        i === 0 ? backWidth : frontWidth,
        0.013,
        0.068,
      )
  }
  root.add(plan)
  const ceiling = new T.Group()
  ceiling.name = 'Walkthrough ceiling'
  const plaster = material('#faf7f1')
  plaster.emissive.set('#9f978e')
  block(ceiling, plaster, 0, h + 0.04, 0, l + 0.22, 0.08, w + 0.22)
  const trim = material('#ddd8d1')
  const led = new T.MeshBasicMaterial({ color: '#fffefa' })
  const bezel = new T.CylinderGeometry(0.085, 0.085, 0.012, 32)
  const bulb = new T.CylinderGeometry(0.068, 0.068, 0.006, 32)
  for (const x of [-l * 0.3, 0, l * 0.3])
    for (const z of [-w * 0.24, w * 0.24]) {
      const ring = new T.Mesh(bezel, trim)
      const light = new T.Mesh(bulb, led)
      ring.position.set(x, h - 0.006, z)
      light.position.set(x, h - 0.012, z)
      ceiling.add(ring, light)
    }
  root.add(ceiling)
  // A diffuse contact shadow beneath the slab, with transparency outside it.
  const shadow = new T.Mesh(
    new T.PlaneGeometry(l + 2, w + 2),
    new T.ShaderMaterial({
      uniforms: { size: { value: new T.Vector2(l, w) } },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;uniform vec2 size;
      void main(){float d=length(max(abs(p-vec2(-.06,-.06))-size*.5-.06,0.));
        gl_FragColor=vec4(.19,.13,.07,.22*exp(-d*5.8)+.17*exp(-d*20.));}`,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -0.16
  root.add(shadow)
  function dispose() {
    root.traverse((o) => {
      if (o instanceof T.Mesh) o.material.dispose()
    })
    shadow.geometry.dispose()
    bezel.dispose()
    bulb.dispose()
  }
  return { root, sides, shadow, plan, ceiling, dispose }
}
