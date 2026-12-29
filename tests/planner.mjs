import { chromium } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'

const channel = process.env.CHROMIUM || existsSync(chromium.executablePath()) ? undefined : 'chrome'
const browser = await chromium.launch({
  channel,
  executablePath: process.env.CHROMIUM,
  args: ['--enable-unsafe-swiftshader'],
})
let server
try {
  if (!process.env.PLANNER_URL) {
    server = await preview({ preview: { host: '127.0.0.1', port: 4183 } })
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  page.setDefaultTimeout(14000)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err)
    console.error(err)
  })
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && !m.text().includes('GPU stall'))
      console.log(m.type(), m.text().slice(0, 400))
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = async (name) => button(name).click()
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('roomform.salon.v1')))
  const assertCount = async (n) =>
    page.waitForFunction(
      (n) => JSON.parse(localStorage.getItem('roomform.salon.v1')).items.length === n,
      n,
    )
  const shot = async (name) => {
    await page.waitForTimeout(250)
    await page.screenshot({ path: join(tmpdir(), 'roomform-' + name + '.png') })
  }
  const save = async (name) => {
    await click('Export')
    const [dl] = await Promise.all([page.waitForEvent('download'), click(name)])
    return readFile(await dl.path())
  }
  await page.goto(process.env.PLANNER_URL || server.resolvedUrls.local[0])
  await page.locator('.loading').waitFor({ state: 'hidden' })
  await assertCount(15)
  await shot('home')
  assert.equal(await page.locator('.card').count(), 13)
  console.log('Room and library loaded')
  assert.equal(await button('First person').getAttribute('aria-pressed'), 'true')
  const canvas = page.locator('canvas').first()
  const { x, y, width, height } = await canvas.boundingBox()
  const center = { x: x + width / 2, y: y + height / 2 + 7 }
  const beforeWalk = await state()
  async function viewHash() {
    return canvas.evaluate(async (c) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const sample = document.createElement('canvas')
      sample.width = 80
      sample.height = 60
      sample.getContext('2d').drawImage(c, 0, 0, 80, 60)
      return sample.toDataURL()
    })
  }
  const doorView = await viewHash()
  // Simulate a trackpad gesture with the mouse far away from the reticle.
  await page.mouse.move(x + 195, y + 265)
  await page.mouse.wheel(106, 41)
  await page.locator('.aim-label').filter({ hasText: 'Styling chair' }).waitFor()
  await page.mouse.down()
  await page.mouse.move(x + 170, y + 324, { steps: 2 })
  await page.locator('.aim-label').filter({ hasText: 'Release to place' }).waitFor()
  await page.mouse.up()
  await button('Undo').waitFor()
  const afterDrag = await state()
  const changed = afterDrag.items.filter(
    (i, k) => Math.hypot(i.x - beforeWalk.items[k].x, i.z - beforeWalk.items[k].z) > 0.02,
  )
  assert.equal(changed.length, 1)
  assert.equal(changed[0].type, 'styling-chair')
  for (const key of ['w', 's', 'a', 'd', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft']) {
    await click('Back to door')
    const from = await viewHash()
    await page.keyboard.down(key)
    await page.waitForTimeout(120)
    await page.keyboard.up(key)
    assert.notEqual(await viewHash(), from, key + ' should move the camera')
  }
  assert.deepEqual(await state(), afterDrag, 'walking with selected furniture must not edit it')
  await click('Undo')
  assert.deepEqual(await state(), beforeWalk)
  await page.keyboard.press('Escape')
  await click('Back to door')
  await page.locator('#search').fill('')
  await page.locator('#search').pressSequentially('wasd')
  assert.equal(await viewHash(), doorView, 'search must not move the viewer')
  await click('Clear search')
  await page.mouse.click(center.x, center.y - 7)
  await page.locator('canvas.looking').waitFor()
  await page.mouse.move(center.x + 79, center.y + 23, { steps: 2 })
  await page.locator('.aim-label').filter({ hasText: 'Styling chair' }).waitFor()
  await page.mouse.down()
  await page.mouse.move(center.x + 48, center.y + 56, { steps: 2 })
  await page.mouse.up()
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem('roomform.salon.v1')).items.some(
      (i) => i.type === 'styling-chair' && Math.abs(i.x + 1.48) > 0.01,
    ),
  )
  await page.keyboard.press('Escape')
  // Headless automation can deliver Escape without the OS pointer-lock default.
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock()
  })
  await page.locator('canvas.looking').waitFor({ state: 'detached' })
  await click('Undo')
  await page.keyboard.press('Escape')
  await click('Back to door')
  assert.deepEqual(await state(), beforeWalk)
  console.log('Trackpad, mouse look, centered grab, WASD, arrow keys, search and undo passed')
  await click('Top view')
  await shot('plan')
  await click('Snap to grid')
  await click('Floor grid')
  await click('Floor grid')
  await click('Snap to grid')
  await click('Seating')
  assert.equal(await page.locator('.card').count(), 3)
  await page.locator('#search').fill('round')
  assert.equal(await page.locator('.card').count(), 1)
  await click('Add Round stool')
  await assertCount(16)
  await shot('item')
  const added = (await state()).items.at(-1)
  console.log('Added at', added.x, added.z)
  const scale = Math.min((width - 96) / (17 * 0.3048 + 0.228), (height - 185) / (10.5 * 0.3048 + 0.228))
  await page.mouse.move(center.x + scale * added.x, center.y + scale * added.z)
  await page.mouse.down()
  await page.mouse.move(center.x + scale * (added.x + 0.38), center.y + scale * (added.z + 0.39), {
    steps: 4,
  })
  await page.mouse.up()
  await page.waitForFunction(
    (x) => Math.abs(JSON.parse(localStorage.getItem('roomform.salon.v1')).items.at(-1).x - x) > 0.28,
    added.x,
  )
  await click('Rotate right 45°')
  assert.equal((await state()).items.at(-1).angle, 315)
  await page.getByLabel('Height', { exact: true }).fill('20')
  await page.keyboard.press('Enter')
  assert.ok(Math.abs((await state()).items.at(-1).h - 0.508) < 0.001)
  await click('Flip horizontally')
  assert.ok((await state()).items.at(-1).flip)
  await click('Duplicate')
  await assertCount(17)
  await click('Lock item')
  assert.ok(await button('Delete item').isDisabled())
  await click('Unlock item')
  await click('Delete item')
  await assertCount(16)
  await click('Undo')
  await assertCount(17)
  await click('Redo')
  await assertCount(16)
  console.log('Move, rotate, resize, duplicate, lock, delete, undo and redo passed')
  await click('All')
  await click('Clear search')
  await button('Add Styling chair').dragTo(canvas, {
    targetPosition: { x: width * 0.55, y: height * 0.6 },
  })
  await assertCount(17)
  await click('Room settings')
  await page.getByLabel('Length', { exact: true }).fill('18')
  await page.locator('summary').click()
  await page.getByLabel('Right door', { exact: true }).fill('6')
  await click('Apply changes')
  assert.ok(Math.abs((await state()).room.door / 0.3048 - 6) < 0.001)
  assert.ok(Math.abs((await state()).room.length / 0.3048 - 18) < 0.001)
  await click('Zoom in')
  await shot('closeup')
  await click('Fit view')
  await click('First person')
  await shot('moved-door')
  await page.reload()
  await page.locator('.loading').waitFor({ state: 'hidden' })
  await assertCount(17)
  const snapshot = await save('View as PNG')
  assert.ok(snapshot.byteLength > 50000 && snapshot[1] === 80)
  const json = await save('Layout as JSON')
  assert.equal(JSON.parse(json).items.length, 17)
  const glb = await save('Room as GLB')
  assert.equal(glb.toString('utf8', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(8), glb.length)
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert.ok(
    doc.nodes.some((n) => n.name === 'Styling chair') && doc.nodes.some((n) => n.name === 'East wall'),
  )
  await writeFile(join(tmpdir(), 'roomform-export.glb'), glb)
  console.log('Room size, drag and drop, reload, PNG, GLB and JSON exports passed')
  await click('Project menu')
  await click('Clear furniture')
  await page.locator('dialog button.primary').click()
  await assertCount(0)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: json })
  await assertCount(17)
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile-walk')
  await click('Library')
  await shot('mobile')
  await click('Add Wave mirror')
  await assertCount(18)
  await click('Edit')
  await shot('mobile-item')
  assert.equal(errors.length, 0)
  console.log('JSON import and mobile controls passed. Previews in', tmpdir())
} finally {
  await browser.close()
  await server?.close()
}
