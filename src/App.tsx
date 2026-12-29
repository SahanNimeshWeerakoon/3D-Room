import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Armchair,
  Box,
  Camera,
  Check,
  ChevronDown,
  CircleHelp,
  CloudCheck,
  Download,
  FileJson,
  FolderOpen,
  Grid3X3,
  Hand,
  Image,
  Magnet,
  Maximize,
  Minimize,
  Minus,
  MousePointer2,
  Pencil,
  Plus,
  Redo2,
  Footprints,
  DoorOpen,
  Mouse,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Lock,
  RotateCcw,
  Ruler,
  Scan,
  SlidersHorizontal,
  SquareDashed,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  catalog,
  createItem,
  download,
  fit,
  inch,
  initial,
  kinds,
  newId,
  parseLayout,
  place,
  restore,
  storageKey,
  type Layout,
  type Kind,
  type Item,
  type Point,
} from './layout'
import { Viewport, type Options, type Tool } from './viewport'
import { Icon, MenuButton, Panel, RoomForm } from './Panel'

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="modal-content">
        <div className="line">
          <h2>{title}</h2>
          <Icon label="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const initialOptions: Options = {
  selected: null,
  plan: false,
  measure: true,
  grid: false,
  snap: false,
  tool: 'select',
}
const movement: Record<string, string> = {
  w: 'ArrowUp',
  s: 'ArrowDown',
  a: 'ArrowLeft',
  d: 'ArrowRight',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
}
const help = [
  ['Walk / strafe', 'W A S D or arrow keys'],
  ['Look around', 'Mouse look or two-finger scroll'],
  ['Release mouse', 'Esc'],
  ['Move furniture', 'Aim at it, hold and drag'],
  ['Push / pull', 'Drag up / down'],
  ['Return to door', 'F in first person'],
  ['Add furniture', 'Click or drag from Library'],
  ['Move in Top view', 'Drag or use arrow keys'],
  ['Rotate item', 'R or the Top view handle'],
  ['Duplicate', 'Ctrl / ⌘ + D'],
  ['Delete', 'Delete or Backspace'],
  ['Pan in Top view', 'Space + drag'],
  ['Zoom in Top view', 'Scroll or pinch'],
  ['Fit plan', 'F in Top view'],
  ['Undo / redo', 'Ctrl / ⌘ + Z / Shift + Z'],
  ['Deselect or close', 'Esc'],
]
type Dialog = 'room' | 'help' | 'rename' | 'reset' | 'clear' | null

export default function App() {
  const [layout, setLayout] = useState(restore)
  const [opt, options] = useState(initialOptions)
  const [ready, setReady] = useState(false)
  const [failed, fail] = useState(false)
  const [menu, setMenu] = useState<'project' | 'export' | null>(null)
  const [modal, open] = useState<Dialog>(null)
  const [focus, setFocus] = useState(false)
  const [mobilePanel, setMobilePanel] = useState(false)
  const [saved, setSaved] = useState(true)
  const [notice, notify] = useState('')
  const [zoom, showZoom] = useState(100)
  const [locked, setLocked] = useState(false)
  const [aim, setAim] = useState<{ id: string | null; held: boolean }>({ id: null, held: false })
  const aimed = layout.items.find((i) => i.id === aim.id)
  const [isDrop, setDrop] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null),
    overlay = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const viewport = useRef<Viewport | null>(null)
  const past = useRef<Layout[]>([]),
    future = useRef<Layout[]>([])
  const current = useRef(layout)
  const active = layout.items.find((i) => i.id === opt.selected)
  const mobile = () => window.matchMedia('(max-width: 760px)').matches
  function commit(next: Layout) {
    past.current = [...past.current.slice(-79), current.current]
    future.current = []
    current.current = next
    setLayout(next)
  }
  function undo(redo = false) {
    const [from, to] = redo ? [future, past] : [past, future]
    const next = from.current.pop()
    if (!next) return
    to.current.push(current.current)
    current.current = next
    setLayout(next)
    if (!next.items.some((i) => i.id === opt.selected)) select(null)
  }
  function select(id: string | null) {
    options((o) => ({ ...o, selected: id, ...(id ? { tool: 'select' } : {}) }))
    if (mobile()) setMobilePanel(false)
  }
  function inspect(id: string | null) {
    select(id)
    if (mobile()) setMobilePanel(true)
  }
  function addModel(i: Item, p?: Point) {
    const next = place(layout, i, p, opt.snap)
    commit({ ...layout, items: [...layout.items, next] })
    select(i.id)
  }
  function add(k: Kind, p?: Point) {
    addModel(createItem(k), p)
  }
  function change(i: Item, changes: Partial<Item>) {
    const l = current.current
    commit({ ...l, items: l.items.map((o) => (i.id === o.id ? fit({ ...o, ...changes }, l.room) : o)) })
  }
  function remove(i: Item) {
    if (i.locked) return
    commit({ ...layout, items: layout.items.filter((o) => o.id !== i.id) })
    select(null)
  }
  function duplicate(i: Item) {
    addModel({ ...i, hidden: false, locked: false, id: newId() })
  }
  function tool(tool: Tool) {
    options({ ...opt, tool })
  }
  function toggle(key: 'snap' | 'measure' | 'grid') {
    options({ ...opt, [key]: !opt[key] })
    if (key === 'snap') notify(opt.snap ? 'Snapping off' : 'Snap to 3 in and 15°')
  }
  function view(plan: boolean) {
    options({ ...opt, plan, tool: 'select' })
  }
  function leave() {
    open(null)
    setMenu(null)
  }

  useLayoutEffect(() => {
    function failed(error: unknown) {
      console.error(error)
      fail(true)
    }
    try {
      viewport.current = new Viewport(canvas.current!, overlay.current!, layout, opt, {
        select,
        zoom: showZoom,
        move: (i) => change(i, i),
        ready: () => setReady(true),
        locked: setLocked,
        target: (id, held) => setAim({ id, held }),
        notify,
        fail: failed,
      })
    } catch (error) {
      failed(error)
    }
    return () => viewport.current?.dispose()
  }, [])
  useLayoutEffect(() => {
    viewport.current?.sync(layout, opt)
  }, [layout, opt])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [layout])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 2300)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    if (modal || menu || mobilePanel) {
      viewport.current?.blur()
      viewport.current?.unlock()
    }
  }, [modal, menu, mobilePanel])
  useEffect(() => {
    function keyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      if (e.key === 'Escape' && viewport.current?.locked) {
        viewport.current.unlock()
        return
      }
      if (e.key === 'Escape') {
        if (modal) {
          leave()
          return
        }
        if (menu) {
          setMenu(null)
          return
        }
        if (target.tagName === 'INPUT') {
          target.blur()
          return
        }
        viewport.current?.stop()
        if (mobilePanel) setMobilePanel(false)
        else if (active) select(null)
        else if (focus) setFocus(false)
        else tool('select')
        return
      }
      if (modal || menu || mobilePanel || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
        return
      const key = e.key.toLowerCase()
      const cmd = e.ctrlKey || e.metaKey
      if (cmd && key === 'z') {
        e.preventDefault()
        undo(e.shiftKey)
        return
      }
      if (cmd && key === 'y') {
        e.preventDefault()
        undo(true)
        return
      }
      if (cmd && key === 'd' && active) {
        e.preventDefault()
        duplicate(active)
        return
      }
      if (cmd || e.altKey) return
      if (!opt.plan && Object.hasOwn(movement, key)) {
        e.preventDefault()
        if (!e.repeat) viewport.current?.walkKey(movement[key], true)
        return
      }
      if (key === '?' || key === 'h') {
        open('help')
        return
      }
      if (key === 'f') {
        viewport.current?.home()
        return
      }
      if (key === '/') {
        viewport.current?.unlock()
        e.preventDefault()
        inspect(null)
        requestAnimationFrame(() => document.getElementById('search')?.focus())
        return
      }
      if (opt.plan && key === ' ' && viewport.current && target.tagName !== 'BUTTON') {
        e.preventDefault()
        viewport.current.space = true
      }
      if (!active || active.locked || viewport.current?.drag) return
      if (['delete', 'backspace'].includes(key)) {
        e.preventDefault()
        remove(active)
      }
      if (key === 'r') change(active, { angle: active.angle + (e.shiftKey ? 15 : -15) })
      if (opt.plan && key.startsWith('arrow')) {
        e.preventDefault()
        const unit = inch * (e.shiftKey ? 6 : opt.snap ? 3 : 1)
        change(active, {
          x: active.x + (key === 'arrowleft' ? -unit : key === 'arrowright' ? unit : 0),
          z: active.z + (key === 'arrowup' ? -unit : key === 'arrowdown' ? unit : 0),
        })
      }
    }
    function release(e: KeyboardEvent) {
      if (e.key === ' ' && viewport.current) viewport.current.space = false
      const key = movement[e.key.toLowerCase()]
      if (key) viewport.current?.walkKey(key, false)
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', release)
    return () => {
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', release)
    }
  })

  const project = (action: Dialog) => {
    setMenu(null)
    open(action)
  }
  function exportFile(type: 'png' | 'glb' | 'json') {
    setMenu(null)
    if (type === 'json')
      download(
        new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' }),
        layout.name + '.json',
      )
    else if (type === 'png') viewport.current?.picture()
    else viewport.current?.exportModel().catch(() => notify('Could not export the room'))
  }
  async function load(f?: File) {
    if (!f) return
    try {
      commit(parseLayout(await f.text()))
      select(null)
      viewport.current?.home()
      notify('Layout opened')
    } catch {
      notify('Choose a valid Roomform JSON layout')
    }
  }
  return (
    <div className={'app' + (focus ? ' focus' : '') + (mobilePanel ? ' panel-open' : '')}>
      <header>
        <div className="brand">
          <img src="./mark.svg" alt="" />
          Roomform
        </div>
        <div className="separator" />
        <div className="project">
          <button
            className="name"
            aria-label="Project menu"
            aria-expanded={menu === 'project'}
            onClick={() => setMenu(menu === 'project' ? null : 'project')}
          >
            <span>{layout.name}</span>
            <ChevronDown />
          </button>
          {menu === 'project' && (
            <div className="popover">
              <MenuButton icon={<Pencil />} action={() => project('rename')}>
                Rename project
              </MenuButton>
              <MenuButton
                icon={<FolderOpen />}
                action={() => {
                  leave()
                  file.current?.click()
                }}
              >
                Open layout
              </MenuButton>
              <MenuButton icon={<RotateCcw />} action={() => project('reset')}>
                Reset to original
              </MenuButton>
              <MenuButton icon={<Trash2 />} action={() => project('clear')}>
                Clear furniture
              </MenuButton>
            </div>
          )}
          <input
            ref={file}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(e) => {
              load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
        <span
          className="saved"
          title={
            saved
              ? 'Saved in this browser'
              : 'Storage unavailable. Export a layout to keep your changes.'
          }
        >
          <CloudCheck />
          {saved ? 'Saved' : 'Unsaved'}
        </span>
        <div className="spacer" />
        <div className="history">
          <Icon label="Undo" disabled={!past.current.length} onClick={() => undo()}>
            <Undo2 />
          </Icon>
          <Icon label="Redo" disabled={!future.current.length} onClick={() => undo(true)}>
            <Redo2 />
          </Icon>
        </div>
        <div className="separator" />
        <button className="btn settings" aria-label="Room settings" onClick={() => open('room')}>
          <SlidersHorizontal />
          <span>Room settings</span>
        </button>
        <div className="export">
          <button
            className="btn primary"
            aria-label="Export"
            disabled={!ready}
            onClick={() => setMenu(menu === 'export' ? null : 'export')}
          >
            <Download />
            <span>Export</span>
            <ChevronDown />
          </button>
          {menu === 'export' && (
            <div className="popover">
              <MenuButton icon={<Image />} action={() => exportFile('png')}>
                View as PNG
              </MenuButton>
              <MenuButton icon={<FileJson />} action={() => exportFile('json')}>
                Layout as JSON
              </MenuButton>
              <MenuButton icon={<Box />} action={() => exportFile('glb')}>
                Room as GLB
              </MenuButton>
            </div>
          )}
        </div>
      </header>
      {menu && <div className="scrim" onClick={leave} />}
      <div className="editor">
        {mobilePanel && <div className="backdrop" onClick={() => setMobilePanel(false)} />}
        <Panel
          items={layout.items}
          add={add}
          active={active}
          room={layout.room}
          actions={{ select: inspect, remove, change, duplicate }}
          close={() => setMobilePanel(false)}
        />
        <main className={'workspace' + (opt.plan ? '' : ' walk') + (isDrop ? ' drop' : '')}>
          <canvas
            ref={canvas}
            className={locked ? 'looking' : undefined}
            tabIndex={0}
            aria-label={
              opt.plan
                ? 'Salon floor plan'
                : 'First-person salon. Walk with WASD or arrow keys. Aim at furniture and drag to move it.'
            }
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('text/roomform')) {
                e.preventDefault()
                setDrop(true)
              }
            }}
            onDragLeave={() => setDrop(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrop(false)
              const type = e.dataTransfer.getData('text/roomform') as Kind
              if (kinds.includes(type)) add(type, viewport.current?.at(e.clientX, e.clientY))
            }}
          />
          <canvas className="overlay" ref={overlay} />
          {!ready && (
            <div className="loading">
              {failed ? (
                <>
                  <p>Unable to load the room. Check WebGL and reload.</p>
                  <button className="btn" onClick={() => location.reload()}>
                    Reload
                  </button>
                </>
              ) : (
                <>
                  <span className="spinner" />
                  Loading salon
                </>
              )}
            </div>
          )}
          {!opt.plan && ready && (
            <div
              aria-hidden="true"
              className={'reticle' + (aimed ? ' aiming' : '') + (aim.held ? ' carrying' : '')}
            >
              {aimed && (
                <div className="aim-label">
                  {aimed.locked && <Lock />}
                  {catalog[aimed.type][0]}
                  {!aimed.locked && <span>{aim.held ? 'Release to place' : 'Hold to move'}</span>}
                </div>
              )}
            </div>
          )}
          <div className="top-left floating views">
            <button aria-pressed={!opt.plan} onClick={() => view(false)}>
              <Footprints />
              First person
            </button>
            <button aria-pressed={opt.plan} onClick={() => view(true)}>
              <SquareDashed />
              Top view
            </button>
          </div>
          <div className="top-right tools">
            <div className="floating">
              {opt.plan ? (
                <Icon
                  label="Show dimensions"
                  active={opt.measure}
                  aria-pressed={opt.measure}
                  onClick={() => toggle('measure')}
                >
                  <Ruler />
                </Icon>
              ) : (
                <Icon
                  label="Snap to grid"
                  aria-pressed={opt.snap}
                  active={opt.snap}
                  onClick={() => toggle('snap')}
                >
                  <Magnet />
                </Icon>
              )}
              <Icon label="Snapshot" onClick={() => exportFile('png')}>
                <Camera />
              </Icon>
            </div>
            <div className="floating">
              <Icon label={focus ? 'Exit full view' : 'Full view'} onClick={() => setFocus(!focus)}>
                {focus ? <Minimize /> : <Maximize />}
              </Icon>
            </div>
          </div>
          <div className="bottom-left">
            <button className="help" aria-label="Controls and shortcuts" onClick={() => open('help')}>
              <CircleHelp />
              <span>Controls</span>
            </button>
            <button className="mobile-btn btn primary" onClick={() => setMobilePanel(true)}>
              {active ? <SlidersHorizontal /> : <Armchair />}
              {active ? 'Edit' : 'Library'}
            </button>
          </div>
          {opt.plan ? (
            <>
              <div className="bottom-center floating toolbox">
                <Icon
                  label="Select and move"
                  active={opt.tool === 'select'}
                  onClick={() => tool('select')}
                >
                  <MousePointer2 fill={opt.tool === 'select' ? 'currentColor' : 'none'} />
                </Icon>
                <Icon label="Pan" active={opt.tool === 'pan'} onClick={() => tool('pan')}>
                  <Hand />
                </Icon>
                <div className="separator" />
                <Icon
                  label="Snap to grid"
                  active={opt.snap}
                  aria-pressed={opt.snap}
                  onClick={() => toggle('snap')}
                >
                  <Magnet />
                </Icon>
                <Icon
                  label="Floor grid"
                  active={opt.grid}
                  aria-pressed={opt.grid}
                  onClick={() => toggle('grid')}
                >
                  <Grid3X3 />
                </Icon>
              </div>
              <div className="bottom-right floating zoom">
                <Icon label="Zoom out" onClick={() => viewport.current?.setZoom(zoom / 120)}>
                  <Minus />
                </Icon>
                <button
                  className="percent"
                  title="Reset zoom"
                  onClick={() => viewport.current?.setZoom(1)}
                >
                  {zoom}%
                </button>
                <Icon label="Zoom in" onClick={() => viewport.current?.setZoom(zoom * 0.012)}>
                  <Plus />
                </Icon>
                <div className="separator" />
                <Icon label="Fit view" onClick={() => viewport.current?.home()}>
                  <Scan />
                </Icon>
              </div>
            </>
          ) : (
            <>
              <div className="bottom-center floating walkbar">
                <div className="walk-keys" title="Use WASD or the arrow keys to move">
                  {(
                    [
                      ['ArrowUp', ArrowUp, 'Forward'],
                      ['ArrowLeft', ArrowLeft, 'Left'],
                      ['ArrowDown', ArrowDown, 'Backward'],
                      ['ArrowRight', ArrowRight, 'Right'],
                    ] as const
                  ).map(([key, Arrow, name]) => (
                    <button
                      key={key}
                      className={key}
                      aria-label={'Walk ' + name.toLowerCase()}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId)
                        viewport.current?.walkKey(key, true)
                      }}
                      onPointerUp={() => viewport.current?.walkKey(key, false)}
                      onLostPointerCapture={() => viewport.current?.walkKey(key, false)}
                      onClick={(e) => {
                        if (e.detail === 0) {
                          viewport.current?.walkKey(key, true)
                          viewport.current?.walkKey(key, false)
                        }
                      }}
                    >
                      <Arrow />
                    </button>
                  ))}
                </div>
                <span className="walk-caption">WASD to move</span>
                <div className="separator" />
                <button
                  className="look-button"
                  title="Click for mouse look, or use two fingers on the trackpad"
                  onClick={() => (locked ? viewport.current?.unlock() : viewport.current?.mouseLook())}
                >
                  {locked ? (
                    <>
                      <kbd>Esc</kbd>Release mouse
                    </>
                  ) : (
                    <>
                      <Mouse />
                      Mouse look
                    </>
                  )}
                </button>
              </div>
              <button
                className="bottom-right floating door"
                onClick={() => viewport.current?.home()}
                title="Back to door (F)"
                aria-label="Back to door"
              >
                <DoorOpen />
                <span>Back to door</span>
              </button>
            </>
          )}
          {notice && (
            <div role="status" className="toast">
              {notice}
            </div>
          )}
        </main>
      </div>
      {modal === 'room' && (
        <Modal title="Room settings" close={leave}>
          <RoomForm
            initial={layout.room}
            close={leave}
            save={(room) => {
              commit({ ...layout, room, items: layout.items.map((i) => fit(i, room)) })
              viewport.current?.home()
              leave()
            }}
          />
        </Modal>
      )}
      {modal === 'help' && (
        <Modal title="Controls & shortcuts" close={leave}>
          <div className="key-list">
            {help.map(([label, value]) => (
              <div className="line" key={label}>
                <b>{label}</b>
                <span>{value}</span>
              </div>
            ))}
          </div>
          <p className="note">
            This layout saves in your browser. Export a JSON file to keep a version or open it on another
            device from the project menu.
          </p>
        </Modal>
      )}
      {modal === 'rename' && (
        <Modal title="Rename project" close={leave}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (name) {
                commit({ ...layout, name })
                leave()
              }
            }}
          >
            <input
              autoFocus
              className="rename"
              name="name"
              aria-label="Project name"
              maxLength={52}
              required
              defaultValue={layout.name}
              onFocus={(e) => e.target.select()}
            />
            <div className="buttons">
              <button type="button" onClick={leave}>
                Cancel
              </button>
              <button className="primary">
                <Check />
                Save
              </button>
            </div>
          </form>
        </Modal>
      )}
      {(modal === 'reset' || modal === 'clear') && (
        <Modal title={modal === 'clear' ? 'Clear furniture?' : 'Reset to original?'} close={leave}>
          <p>
            {modal === 'clear'
              ? 'Remove all the items in this room, including locked items?'
              : 'Restore the original room, finishes, and furniture positions?'}
          </p>
          <div className="buttons">
            <button onClick={leave}>Cancel</button>
            <button
              className="primary"
              onClick={() => {
                commit(
                  modal === 'clear' ? { ...layout, items: [] } : { ...initial(), name: layout.name },
                )
                options(initialOptions)
                viewport.current?.home()
                leave()
              }}
            >
              {modal === 'clear' ? 'Clear furniture' : 'Reset layout'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
