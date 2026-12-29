import { useRef, useState, type ReactNode, type ComponentProps } from 'react'
import {
  ArrowLeft,
  Armchair,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Layers,
  Lock,
  LockOpen,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  base,
  catalog,
  clamp,
  ft,
  inch,
  kinds,
  openings,
  type Item,
  type Kind,
  type Room,
} from './layout'

export function Icon({
  label,
  children,
  active = false,
  ...props
}: ComponentProps<'button'> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      className={'icon' + (active ? ' active' : '')}
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  )
}
export function NumberField({
  label,
  value,
  unit = 'in',
  onValue,
  min = 0,
  max = 999,
  step = 0.1,
  disabled = false,
}: {
  label: string
  value: number
  unit?: string
  onValue: (v: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}) {
  const display = (v: number) => String(Number(v.toFixed(2)))
  const [text, setText] = useState<string | null>(null)
  return (
    <label className="number-field">
      {label}
      <span>
        <input
          type="number"
          aria-label={label}
          disabled={disabled}
          value={text ?? display(value)}
          min={min}
          max={max}
          step={step}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text !== null && text.trim() && Number.isFinite(+text)) onValue(clamp(+text, min, max))
            setText(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              setText(null)
            }
          }}
        />
        {unit}
      </span>
    </label>
  )
}

const palette = ['#f5efe2', '#e1cdb4', '#b38966', '#968175', '#b6bba4', '#cb9c8b', '#636666', '#29282a']
export function Swatches({
  value,
  choices = palette,
  change,
  reset = false,
  label,
}: {
  value: string
  choices?: string[]
  change: (v: string) => void
  reset?: boolean
  label: string
}) {
  return (
    <div className="swatches">
      {reset && (
        <button
          aria-label="Original finish"
          title="Original finish"
          className={'original ' + (!value ? 'chosen' : '')}
          onClick={() => change('')}
        />
      )}
      {choices.map((c) => (
        <button
          key={c}
          title={c}
          aria-label={label + ' ' + c}
          style={{ backgroundColor: c }}
          className={value === c ? 'chosen' : ''}
          onClick={() => change(c)}
        />
      ))}
      <label title="Choose a color" className="custom">
        <input
          type="color"
          value={value || '#f5efe2'}
          aria-label={'Custom ' + label}
          onChange={(e) => change(e.target.value)}
        />
      </label>
    </div>
  )
}
export function RoomForm({
  initial,
  save,
  close,
}: {
  initial: Room
  save: (v: Room) => void
  close: () => void
}) {
  const [room, set] = useState(initial)
  const { backWindow, frontWindow, door } = openings(room)
  return (
    <>
      <h3>Dimensions</h3>
      <div className="field-grid">
        {(['length', 'width', 'height'] as const).map((key) => (
          <NumberField
            key={key}
            label={key[0].toUpperCase() + key.slice(1)}
            unit="ft"
            step={0.25}
            value={room[key] / ft}
            min={key === 'height' ? 7 : 6}
            max={key === 'height' ? 18 : 40}
            onValue={(v) => set((r) => ({ ...r, [key]: v * ft }))}
          />
        ))}
      </div>
      <details>
        <summary>Door &amp; window positions</summary>
        <div className="field-grid">
          <NumberField
            label="Back window"
            unit="ft"
            value={backWindow / ft}
            onValue={(v) => set((r) => ({ ...r, backWindow: v * ft }))}
          />
          <NumberField
            label="Front window"
            unit="ft"
            value={frontWindow / ft}
            onValue={(v) => set((r) => ({ ...r, frontWindow: v * ft }))}
          />
          <NumberField
            label="Right door"
            unit="ft"
            value={door / ft}
            onValue={(v) => set((r) => ({ ...r, door: v * ft }))}
          />
        </div>
        <p className="note">
          In Top view, measure to each window center from the left wall and to the door center from the
          back wall.
        </p>
      </details>
      <h3>Wall color</h3>
      <Swatches
        value={room.wall}
        choices={[
          '#f4eee5',
          '#ffffff',
          '#ded5c8',
          '#cec3ad',
          '#d8dece',
          '#e6ccc0',
          '#abb8bc',
          '#655b53',
        ]}
        label="Wall color"
        change={(v) => set({ ...room, wall: v })}
      />
      <h3>Floor tile</h3>
      <Swatches
        value={room.floor}
        choices={[
          '#e3d9cb',
          '#f3f1e9',
          '#d0bfa8',
          '#a98971',
          '#baa696',
          '#babbb8',
          '#80817d',
          '#3c3937',
        ]}
        label="Floor tile"
        change={(v) => set({ ...room, floor: v })}
      />
      <p className="note">
        Use decimal feet. Furniture stays within the walls. Oversized items scale down to fit.
      </p>
      <div className="buttons">
        <button onClick={close}>Cancel</button>
        <button className="primary" onClick={() => save({ ...room, backWindow, frontWindow, door })}>
          Apply changes
        </button>
      </div>
    </>
  )
}
type Actions = {
  change: (i: Item, update: Partial<Item>) => void
  select: (id: string | null) => void
  duplicate: (i: Item) => void
  remove: (i: Item) => void
}
function Details({ item: i, actions, room }: { item: Item; actions: Actions; room: Room }) {
  const { change, duplicate, remove, select } = actions
  const locked = i.locked
  const [w, d, h] = base(i.type)
  return (
    <div className="details">
      <div className="line title">
        <Icon label="Back to library" onClick={() => select(null)}>
          <ArrowLeft />
        </Icon>
        <h2>{catalog[i.type][0]}</h2>
        <Icon
          label={locked ? 'Unlock item' : 'Lock item'}
          onClick={() => change(i, { locked: !locked })}
        >
          {locked ? <Lock /> : <LockOpen />}
        </Icon>
      </div>
      <div className="scroll">
        <div className="product">
          <img src={'./previews/' + i.type + '.png'} alt={catalog[i.type][0]} />
          <a
            className="icon"
            aria-label="Download model"
            title="Download model"
            download
            href={'./' + i.type + '.glb'}
          >
            <Download />
          </a>
        </div>
        <div className="actions">
          <Icon
            label="Rotate left 45°"
            disabled={locked}
            onClick={() => change(i, { angle: i.angle + 45 })}
          >
            <RotateCcw />
          </Icon>
          <Icon
            label="Rotate right 45°"
            disabled={locked}
            onClick={() => change(i, { angle: i.angle - 45 })}
          >
            <RotateCw />
          </Icon>
          <Icon
            label="Flip horizontally"
            active={i.flip}
            aria-pressed={i.flip}
            disabled={locked}
            onClick={() => change(i, { flip: !i.flip })}
          >
            <FlipHorizontal2 />
          </Icon>
          <Icon label="Duplicate" onClick={() => duplicate(i)}>
            <Copy />
          </Icon>
          <Icon
            label={i.hidden ? 'Show item' : 'Hide item'}
            onClick={() => change(i, { hidden: !i.hidden })}
          >
            {i.hidden ? <EyeOff /> : <Eye />}
          </Icon>
          <Icon label="Delete item" disabled={locked} onClick={() => remove(i)}>
            <Trash2 />
          </Icon>
        </div>
        {locked && <p className="note">Unlock this item to make changes.</p>}
        <fieldset disabled={locked}>
          <div className="line section">
            <h3>Dimensions</h3>
            <button className="text" onClick={() => change(i, { w, d, h })}>
              Reset
            </button>
          </div>
          <div className="field-grid">
            <NumberField
              label="Width"
              value={i.w / inch}
              min={0.1}
              onValue={(v) => change(i, { w: v * inch })}
            />
            <NumberField
              label="Depth"
              value={i.d / inch}
              min={0.1}
              onValue={(v) => change(i, { d: v * inch })}
            />
            <NumberField
              label="Height"
              value={i.h / inch}
              min={0.1}
              onValue={(v) => change(i, { h: v * inch })}
            />
          </div>
          <h3>Position</h3>
          <div className="field-grid two">
            <NumberField
              label="From left"
              value={(i.x + room.length / 2) / inch}
              onValue={(v) => change(i, { x: v * inch - room.length / 2 })}
            />
            <NumberField
              label="From back"
              value={(i.z + room.width / 2) / inch}
              onValue={(v) => change(i, { z: v * inch - room.width / 2 })}
            />
            <NumberField
              label="Elevation"
              value={i.y / inch}
              onValue={(v) => change(i, { y: v * inch })}
            />
            <NumberField
              label="Rotation"
              value={i.angle}
              unit="°"
              min={-360}
              max={360}
              step={1}
              onValue={(angle) => change(i, { angle })}
            />
          </div>
          <h3>Finish</h3>
          <Swatches value={i.tint} change={(tint) => change(i, { tint })} reset label="Finish" />
        </fieldset>
        <p className="note">
          Sizes are estimated from your photos. Position is measured to the center of the item.
        </p>
      </div>
    </div>
  )
}

export function MenuButton({
  icon,
  children,
  action,
}: {
  icon: ReactNode
  children: ReactNode
  action: () => void
}) {
  return (
    <button onClick={action}>
      {icon}
      {children}
    </button>
  )
}
export function Panel({
  items,
  active,
  actions,
  add,
  room,
  close,
}: {
  items: Item[]
  active?: Item
  actions: Actions
  add: (k: Kind) => void
  room: Room
  close: () => void
}) {
  const [tab, setTab] = useState<'library' | 'room'>('library')
  const [filter, setFilter] = useState('All')
  const [more, setMore] = useState(false)
  const [search, setSearch] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const tabs = ['All', 'Seating', 'Storage']
  const extra = ['Stations', 'Equipment', 'Decor']
  function choose(label: string) {
    setFilter(label)
    setMore(false)
    scroll.current?.scrollTo(0, 0)
  }
  function matches(type: Kind) {
    const info = catalog[type]
    return (
      (tab === 'room' || filter === 'All' || info[1] === filter) &&
      info.join(' ').toLowerCase().includes(search.trim().toLowerCase())
    )
  }
  const found = tab === 'library' ? kinds.filter(matches) : items.filter((i) => matches(i.type))
  return (
    <aside>
      <div className="mobile-grip">
        <button onClick={close} aria-label="Close panel">
          <X />
        </button>
      </div>
      {active ? (
        <Details key={active.id} item={active} actions={actions} room={room} />
      ) : (
        <>
          <div className="tabrow">
            <button
              aria-pressed={tab === 'library'}
              onClick={() => {
                setTab('library')
                setSearch('')
              }}
            >
              <Armchair />
              Library
            </button>
            <button
              aria-pressed={tab === 'room'}
              onClick={() => {
                setTab('room')
                setSearch('')
              }}
            >
              <Layers />
              In room <small>{items.length}</small>
            </button>
          </div>
          <div className="filters">
            <div className="search">
              <Search />
              <input
                type="text"
                id="search"
                aria-label="Search items"
                placeholder="Search items"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <Icon label="Clear search" onClick={() => setSearch('')}>
                  <X />
                </Icon>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            {tab === 'library' && (
              <div className="chips">
                {tabs.map((f) => (
                  <button key={f} aria-pressed={filter === f} onClick={() => choose(f)}>
                    {f}
                  </button>
                ))}
                <div className="extra">
                  <button
                    aria-expanded={more}
                    aria-pressed={extra.includes(filter)}
                    onClick={() => setMore(!more)}
                  >
                    {extra.includes(filter) ? filter : 'More'} <ChevronDown />
                  </button>
                  {more && (
                    <>
                      <div className="scrim" onClick={() => setMore(false)} />
                      <div className="popover">
                        {extra.map((f) => (
                          <button key={f} onClick={() => choose(f)}>
                            {f}
                            {filter === f && <Check />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="scroll" ref={scroll}>
            {found.length === 0 && (
              <div className="nothing">
                <Search />{' '}
                {items.length || tab === 'library' ? 'No matching items' : 'Your room is empty'}
                <button
                  className="text"
                  onClick={() => {
                    setSearch('')
                    choose('All')
                    setTab('library')
                  }}
                >
                  View all items
                </button>
              </div>
            )}
            {tab === 'library' ? (
              <div className="cards">
                {(found as Kind[]).map((type) => (
                  <button
                    className="card"
                    key={type}
                    aria-label={'Add ' + catalog[type][0]}
                    onClick={() => add(type)}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/roomform', type)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                  >
                    <span className="product">
                      <img draggable={false} src={'./previews/' + type + '.png'} alt="" />
                      <span className="plus">
                        <Plus />
                      </span>
                    </span>
                    {catalog[type][0]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="list">
                {(found as Item[]).map((i) => (
                  <div className={'line row' + (i.hidden ? ' hidden' : '')} key={i.id}>
                    <button onClick={() => actions.select(i.id)}>
                      <img src={'./previews/' + i.type + '.png'} alt="" />
                      {catalog[i.type][0]}
                    </button>
                    <Icon
                      label={i.locked ? 'Unlock' : 'Lock'}
                      onClick={() => actions.change(i, { locked: !i.locked })}
                    >
                      {i.locked ? <Lock /> : <LockOpen />}
                    </Icon>
                    <Icon
                      label={i.hidden ? 'Show' : 'Hide'}
                      onClick={() => actions.change(i, { hidden: !i.hidden })}
                    >
                      {i.hidden ? <EyeOff /> : <Eye />}
                    </Icon>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  )
}
