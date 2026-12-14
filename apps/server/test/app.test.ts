import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { strFromU8, unzipSync } from 'fflate'
import { createApp } from '../src/app.ts'
import { BUSY, createBuilds, type Build } from '../src/build.ts'

const data = mkdtempSync(join(tmpdir(), 'gridfinity-bins-'))
const plain = { label: false, scoop: false, lid: false, frame: false, dividers: false }

const appOn = (folder: string) => {
  return createApp(createBuilds(folder))
}

const postBuild = (app: ReturnType<typeof appOn>, body: unknown) => {
  return app.request('/api/build', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

after(() => {
  rmSync(data, { recursive: true, force: true })
})

describe('POST /api/build', () => {
  const bad = [
    { body: { nx: 0, ny: 1, units: 3 }, field: 'nx' },
    { body: { nx: 1, ny: 7, units: 3 }, field: 'ny' },
    { body: { nx: 1, ny: 1, units: 9 }, field: 'units' },
    { body: { nx: 1000, ny: 1000, units: 3 }, field: 'nx' },
    { body: { nx: 1, ny: 1, units: 1 }, field: 'units' },
    { body: { nx: '2', ny: 1, units: 3 }, field: 'nx' },
    { body: { nx: 1.5, ny: 1, units: 3 }, field: 'nx' },
    { body: [], field: 'nx' },
    { body: { nx: 1, ny: 1, units: 3 }, field: 'label' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, label: 'yes' }, field: 'label' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, scoop: 1 }, field: 'scoop' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, dividers: true }, field: 'dividers' },
    { body: { nx: 2, ny: 1, units: 3, ...plain, frame: true }, field: 'frame' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, lid: true, frame: true }, field: 'frame' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, pitch: 41.5 }, field: 'pitch' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, pitch: 60.5 }, field: 'pitch' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, pitch: 50.25 }, field: 'pitch' },
    { body: { nx: 1, ny: 1, units: 3, ...plain, pitch: '50' }, field: 'pitch' },
    // Five cells of 60 make 299.5, past the 256 bed.
    { body: { nx: 5, ny: 1, units: 3, ...plain, pitch: 60 }, field: 'nx' },
    { body: { kind: 'drawer', width: 300, depth: 100 }, field: 'kind' },
    { body: { kind: 'baseplate', width: 41.5, depth: 100 }, field: 'width' },
    { body: { kind: 'baseplate', width: 1000.5, depth: 100 }, field: 'width' },
    { body: { kind: 'baseplate', width: 300.25, depth: 100 }, field: 'width' },
    { body: { kind: 'baseplate', width: '300', depth: 100 }, field: 'width' },
    { body: { kind: 'baseplate', width: 300, depth: 59.5, pitch: 60 }, field: 'depth' },
    { body: { kind: 'baseplate', width: 1000, depth: 563 }, field: 'depth' },
    { body: { kind: 'baseplate', width: 300, depth: 100, pitch: 41.5 }, field: 'pitch' },
    { body: { kind: 'baseplate', width: 300, depth: 100, radius: '4' }, field: 'radius' },
    { body: { kind: 'baseplate', width: 300, depth: 100, radius: -0.5 }, field: 'radius' },
    // A border of 3 leaves a wall round the corner socket up to a radius of 14.24.
    { body: { kind: 'baseplate', width: 300, depth: 100, radius: 14.5 }, field: 'radius' },
    // A border of 9 clears the socket up to 34.7, but the corner must leave a straight edge.
    { body: { kind: 'baseplate', width: 60, depth: 60, radius: 30 }, field: 'radius' },
    // No border: the outer corner can be no rounder than the socket's own 4.
    { body: { kind: 'baseplate', width: 294, depth: 84, radius: 4.5 }, field: 'radius' },
    { body: { kind: 'baseplate', width: 300, depth: 100, springs: 'yes' }, field: 'springs' },
    // With springs the plate is 0.5 in from each wall, so one cell of 42 needs a space of 43.
    { body: { kind: 'baseplate', width: 42.5, depth: 100, springs: true }, field: 'width' },
  ]
  for (const { body, field } of bad) {
    it(`refuses ${JSON.stringify(body)} naming ${field}`, async () => {
      const response = await postBuild(appOn(data), body)
      assert.equal(response.status, 400)
      const answer = await response.json()
      assert.match(answer.error, new RegExp(`^${field}:`))
    })
  }

  it('refuses a body over 1 KB before reading it', async () => {
    const padding = 'x'.repeat(2048)
    const response = await postBuild(appOn(data), { nx: 1, ny: 1, units: 3, ...plain, padding })
    assert.equal(response.status, 413)
    assert.deepEqual(await response.json(), { error: 'body: at most 1 KB' })
  })
})

describe('a 1x1x3 build', () => {
  let build: Build

  before(async () => {
    const response = await postBuild(appOn(data), { nx: 1, ny: 1, units: 3, ...plain })
    assert.equal(response.status, 200)
    build = await response.json()
  })

  it('names its part and its plate', () => {
    assert.equal(build.id, '1x1x3')
    assert.deepEqual(build.parts, [{ stem: 'bin', name: 'Bin 1x1x3', count: 1 }])
    assert.deepEqual(build.plates, [{ name: '1x1x3', parts: ['Bin 1x1x3'] }])
  })

  it('serves the project as a 3MF download', async () => {
    const response = await appOn(data).request(`/api/builds/${build.id}/file`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), 'model/3mf')
    const disposition = response.headers.get('Content-Disposition')
    assert.equal(disposition, 'attachment; filename="Gridfinity 1x1x3.3mf"')
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
    const config = strFromU8(files['Metadata/model_settings.config'])
    assert.match(config, /key="plater_name" value="1x1x3"/)
  })

  // A binary STL is an 80 byte header, a triangle count, and 50 bytes per triangle.
  it('serves the part as a binary STL', async () => {
    const response = await appOn(data).request(`/api/builds/${build.id}/stl/bin`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), 'model/stl')
    const bytes = new DataView(await response.arrayBuffer())
    const triangles = bytes.getUint32(80, true)
    assert.ok(triangles > 1000, `${triangles} triangles`)
    assert.equal(bytes.byteLength, 84 + 50 * triangles)
  })

  it('comes back from disk at once, after a restart too', async () => {
    const started = performance.now()
    const response = await postBuild(appOn(data), { nx: 1, ny: 1, units: 3, ...plain })
    const elapsed = performance.now() - started
    const again: Build = await response.json()
    assert.equal(again.built, build.built, 'built once')
    assert.ok(elapsed < 100, `${elapsed.toFixed(0)} ms`)
  })

  it('refuses ids and parts that are not built', async () => {
    const app = appOn(data)
    const paths = [
      '/api/builds/2x2x3/file',
      `/api/builds/${build.id}/stl/build`,
      `/api/builds/${build.id}/stl/..%2Fbuild.json`,
    ]
    for (const path of paths) {
      const response = await app.request(path)
      assert.equal(response.status, 404, path)
    }
  })

  // A build one folder above the builds, where the id '../outside' points.
  it('serves nothing from outside the folder of builds', async () => {
    const outside = join(data, 'outside')
    mkdirSync(outside)

    const record = { ...build, id: '../outside', filename: 'secret.3mf' }
    record.parts = [{ stem: 'secret', name: 'Secret', count: 1 }]
    writeFileSync(join(outside, 'build.json'), JSON.stringify(record))
    writeFileSync(join(outside, 'secret.3mf'), 'secret')
    writeFileSync(join(outside, 'secret.stl'), 'secret')

    const app = appOn(data)
    for (const path of ['/api/builds/..%2Foutside/file', '/api/builds/..%2Foutside/stl/secret']) {
      const response = await app.request(path)
      assert.equal(response.status, 404, path)
    }
  })
})

describe('a 1x1x3 build with a label shelf and a scoop', () => {
  it('is built and kept apart from the plain one', async () => {
    const app = appOn(data)
    const options = { ...plain, label: true, scoop: true }
    const response = await postBuild(app, { nx: 1, ny: 1, units: 3, ...options })
    const build: Build = await response.json()
    assert.equal(build.id, '1x1x3-label-scoop')
    assert.deepEqual(build.plates, [{ name: '1x1x3', parts: ['Bin 1x1x3'] }])
    const file = await app.request(`/api/builds/${build.id}/file`)
    assert.equal(file.status, 200)
    const plainFile = await app.request('/api/builds/1x1x3/file')
    const sizes = [
      (await file.arrayBuffer()).byteLength,
      (await plainFile.arrayBuffer()).byteLength,
    ]
    assert.notEqual(sizes[0], sizes[1], 'the shelf and scoop change the project')
  })
})

describe('a 3x2x3 build with the lid, its frame and dividers', () => {
  it('puts the bin, the lid, the frame and the dividers on plates of their own', async () => {
    const app = appOn(data)
    const options = { ...plain, lid: true, frame: true, dividers: true }
    const response = await postBuild(app, { nx: 3, ny: 2, units: 3, ...options })
    assert.equal(response.status, 200)
    const build: Build = await response.json()
    assert.equal(build.id, '3x2x3-lid-frame-dividers')
    assert.deepEqual(build.parts, [
      { stem: 'bin', name: 'Bin 3x2x3', count: 1 },
      { stem: 'lid', name: 'Lid 3x2', count: 1 },
      { stem: 'frame', name: 'Grid frame 3x2', count: 1 },
      { stem: 'divider-y', name: 'Divider front to back', count: 2 },
      { stem: 'divider-x', name: 'Divider side to side', count: 1 },
    ])
    assert.deepEqual(build.plates, [
      { name: '3x2x3', parts: ['Bin 3x2x3'] },
      { name: '3x2x3 lid', parts: ['Lid 3x2'] },
      { name: '3x2x3 frame', parts: ['Grid frame 3x2'] },
      {
        name: '3x2x3 dividers',
        parts: ['Divider front to back', 'Divider front to back', 'Divider side to side'],
      },
    ])
    for (const part of build.parts) {
      const stl = await app.request(`/api/builds/${build.id}/stl/${part.stem}`)
      assert.equal(stl.status, 200, part.stem)
    }
    const file = await app.request(`/api/builds/${build.id}/file`)
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    const objects = Object.keys(files).filter((name) => name.startsWith('3D/Objects/'))
    assert.equal(objects.length, 6)
  })
})

describe('a 2x1x2 build on a grid of 50.5', () => {
  it('is built to that grid and named by it', async () => {
    const app = appOn(data)
    const response = await postBuild(app, { nx: 2, ny: 1, units: 2, ...plain, pitch: 50.5 })
    assert.equal(response.status, 200)
    const build: Build = await response.json()
    assert.equal(build.id, '2x1x2-p50.5')
    assert.equal(build.filename, 'Gridfinity 2x1x2-p50.5.3mf')
    assert.deepEqual(build.plates, [{ name: '2x1x2 p50.5', parts: ['Bin 2x1x2 p50.5'] }])
    const stl = await app.request(`/api/builds/${build.id}/stl/bin`)
    const bytes = new DataView(await stl.arrayBuffer())
    const xs: number[] = []
    for (let triangle = 0; triangle < bytes.getUint32(80, true); triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        xs.push(bytes.getFloat32(84 + 50 * triangle + 12 + 12 * corner, true))
      }
    }
    const width = Math.max(...xs) - Math.min(...xs)
    assert.ok(Math.abs(width - (2 * 50.5 - 0.5)) < 0.01, `${width} wide`)
  })
})

// 300 x 100 on a 42 mm grid is 7 x 2 cells, too wide for the bed: pieces of 4 and 3 cells, held
// by a clip on each of the two cells the seam runs through.
describe('a baseplate in two pieces', () => {
  let build: Build
  const app = appOn(data)

  before(async () => {
    const response = await postBuild(app, { kind: 'baseplate', width: 300, depth: 100 })
    assert.equal(response.status, 200)
    build = await response.json()
  })

  it('is named by its space, with the standard grid and corner left out', () => {
    assert.equal(build.id, 'plate-300x100')
    assert.equal(build.filename, 'Gridfinity plate-300x100.3mf')
    const config = {
      kind: 'baseplate',
      width: 300,
      depth: 100,
      radius: 4,
      pitch: 42,
      springs: false,
    }
    assert.deepEqual(build.config, config)
  })

  it('shows the plate put together, then each piece and the clips', async () => {
    assert.deepEqual(build.parts, [
      { stem: 'assembled', name: 'Baseplate 300x100', count: 1 },
      { stem: 'piece-a1', name: 'Piece A1', count: 1 },
      { stem: 'piece-b1', name: 'Piece B1', count: 1 },
      { stem: 'clip', name: 'Clip', count: 2 },
    ])
    for (const part of build.parts) {
      const stl = await app.request(`/api/builds/${build.id}/stl/${part.stem}`)
      assert.equal(stl.status, 200, part.stem)
    }
  })

  it('prints each piece on its own plate, and the clips on one more', async () => {
    assert.deepEqual(build.plates, [
      { name: '300x100 A1', parts: ['Piece A1'] },
      { name: '300x100 B1', parts: ['Piece B1'] },
      { name: '300x100 clips', parts: ['Clip', 'Clip'] },
    ])
    const file = await app.request(`/api/builds/${build.id}/file`)
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    const objects = Object.keys(files).filter((name) => name.startsWith('3D/Objects/'))
    assert.equal(objects.length, 4)
  })
})

// 130 x 90 on a 60 mm grid is 2 x 1 cells with a border of 5 and 15: one piece fits the bed.
describe('a baseplate in one piece', () => {
  it('has no assembled view, and names its grid and corner', async () => {
    const app = appOn(data)
    const body = { kind: 'baseplate', width: 130, depth: 90, pitch: 60, radius: 2 }
    const response = await postBuild(app, body)
    assert.equal(response.status, 200)
    const build: Build = await response.json()
    assert.equal(build.id, 'plate-130x90-p60-r2')
    assert.deepEqual(build.parts, [{ stem: 'piece-a1', name: 'Piece A1', count: 1 }])
    assert.deepEqual(build.plates, [{ name: '130x90 p60 A1', parts: ['Piece A1'] }])
  })
})

// 100 x 58 with springs: the plate is 99 x 57, 2 x 1 cells with an open border of 7.5 all round,
// and its springs lean out 1.25 past it, 0.75 past the space's walls.
describe('a baseplate with springs', () => {
  it('is named with its springs and reaches past the space it was given', async () => {
    const app = appOn(data)
    const body = { kind: 'baseplate', width: 100, depth: 58, springs: true }
    const response = await postBuild(app, body)
    assert.equal(response.status, 200)
    const build: Build = await response.json()
    assert.equal(build.id, 'plate-100x58-springs')
    assert.deepEqual(build.plates, [{ name: '100x58 springs A1', parts: ['Piece A1'] }])
    const stl = await app.request(`/api/builds/${build.id}/stl/piece-a1`)
    const bytes = new DataView(await stl.arrayBuffer())
    const xs: number[] = []
    const ys: number[] = []
    for (let triangle = 0; triangle < bytes.getUint32(80, true); triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        const at = 84 + 50 * triangle + 12 + 12 * corner
        xs.push(bytes.getFloat32(at, true))
        ys.push(bytes.getFloat32(at + 4, true))
      }
    }
    const width = Math.max(...xs) - Math.min(...xs)
    const depth = Math.max(...ys) - Math.min(...ys)
    assert.ok(Math.abs(width - 101.5) < 0.01, `${width} wide`)
    assert.ok(Math.abs(depth - 59.5) < 0.01, `${depth} deep`)
  })
})

describe('POST /api/lookup', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gridfinity-bins-lookup-'))

  const lookUp = (app: ReturnType<typeof appOn>, body: unknown) => {
    return app.request('/api/lookup', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    })
  }

  after(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  it('answers a configuration built before, and null for one never built', async () => {
    const app = appOn(folder)
    const made: Build = await (await postBuild(app, { nx: 1, ny: 1, units: 3, ...plain })).json()

    const found = await lookUp(app, { nx: 1, ny: 1, units: 3, ...plain })
    assert.equal(found.status, 200)
    assert.deepEqual(await found.json(), made)

    const missing = await lookUp(app, { nx: 1, ny: 2, units: 3, ...plain })
    assert.equal(missing.status, 200)
    assert.equal(await missing.json(), null)
    assert.equal(existsSync(join(folder, readdirSync(folder)[0], '1x2x3')), false)
  })

  it('refuses a configuration out of range, as a build does', async () => {
    const response = await lookUp(appOn(folder), { nx: 0, ny: 1, units: 3, ...plain })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /^nx:/)
  })
})

// Builds run on a worker thread, so the server answers other requests while one runs, and a
// full queue is refused instead of growing.
describe('while a build runs', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gridfinity-bins-busy-'))
  const big = { nx: 3, ny: 3, units: 6, label: true, scoop: true, lid: true, frame: true }

  after(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  // The build takes seconds; a lookup is asked for once the build is under way.
  it('answers another request before the build is done', async () => {
    const app = appOn(folder)
    let isBuilt = false
    const started = Date.now()
    const posted = postBuild(app, { ...big, dividers: false })
    const building = Promise.resolve(posted).then((response) => {
      isBuilt = true
      return response
    })
    await sleep(300)
    const lookup = await app.request('/api/lookup', {
      method: 'POST',
      body: JSON.stringify({ nx: 1, ny: 1, units: 2, ...plain }),
      headers: { 'Content-Type': 'application/json' },
    })
    const waited = Date.now() - started
    assert.equal(lookup.status, 200)
    assert.ok(waited < 2000, `the lookup came back ${waited} ms after the build started`)
    assert.equal(isBuilt, false, 'the build was done before the lookup came back')
    assert.equal((await building).status, 200)
  })

  it('refuses another configuration with 503 when the queue is full', async () => {
    const app = createApp(createBuilds(folder, 0))
    const first = postBuild(app, { ...big, dividers: true })
    const second = await postBuild(app, { nx: 2, ny: 2, units: 3, ...plain })
    assert.equal(second.status, 503)
    assert.equal(second.headers.get('Retry-After'), '60')
    assert.deepEqual(await second.json(), { error: BUSY })
    assert.equal((await first).status, 200)
  })
})

describe('what the builds keep on disk', () => {
  const folders: string[] = []

  const newFolder = () => {
    const folder = mkdtempSync(join(tmpdir(), 'gridfinity-bins-disk-'))
    folders.push(folder)
    return folder
  }

  const bytesOf = (folder: string) => {
    const entries = readdirSync(folder, { withFileTypes: true, recursive: true })
    const files = entries.filter((entry) => entry.isFile())
    const sizes = files.map((entry) => statSync(join(entry.parentPath, entry.name)).size)
    return sizes.reduce((sum, size) => sum + size, 0)
  }

  // The finished builds under a code version's folder, newest first.
  const idsIn = (version: string) => {
    const records = readdirSync(version).map((id) => join(version, id, 'build.json'))
    const builds: Build[] = records
      .filter((record) => existsSync(record))
      .map((record) => JSON.parse(readFileSync(record, 'utf8')))

    return builds.sort((a, b) => b.built - a.built).map((each) => each.id)
  }

  after(() => {
    for (const folder of folders) {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('removes the folders of old code versions at the start, and nothing else', async () => {
    const folder = newFolder()
    await postBuild(appOn(folder), { nx: 1, ny: 1, units: 2, ...plain })
    const [current] = readdirSync(folder)
    cpSync(join(folder, current), join(folder, '0123456789ab'), { recursive: true })
    mkdirSync(join(folder, 'notes'))
    // Named like a code version, but not one this server wrote.
    mkdirSync(join(folder, 'abcdefabcdef'))
    writeFileSync(join(folder, 'abcdefabcdef', 'plan.txt'), 'kept')

    appOn(folder)

    assert.deepEqual(readdirSync(folder).sort(), [current, 'abcdefabcdef', 'notes'].sort())
    assert.deepEqual(idsIn(join(folder, current)), ['1x1x2'])
  })

  it('removes the oldest builds once they take more than the limit', async () => {
    const folder = newFolder()
    const first = appOn(folder)
    await postBuild(first, { nx: 1, ny: 2, units: 2, ...plain })
    await postBuild(first, { nx: 2, ny: 2, units: 2, ...plain })
    const [current] = readdirSync(folder)
    const limit = bytesOf(join(folder, current))

    // One cell takes less than two, so removing the oldest is enough.
    const app = createApp(createBuilds(folder, undefined, limit))
    await postBuild(app, { nx: 1, ny: 1, units: 2, ...plain })

    assert.deepEqual(idsIn(join(folder, current)), ['1x1x2', '2x2x2'])
    assert.equal((await app.request('/api/builds/1x2x2/file')).status, 404)
    assert.ok(bytesOf(join(folder, current)) <= limit)
  })

  it('keeps the newest build when it alone takes more than the limit', async () => {
    const folder = newFolder()
    const app = createApp(createBuilds(folder, undefined, 1))
    await postBuild(app, { nx: 1, ny: 1, units: 2, ...plain })
    await postBuild(app, { nx: 1, ny: 2, units: 2, ...plain })
    const [current] = readdirSync(folder)

    assert.deepEqual(idsIn(join(folder, current)), ['1x2x2'])
    assert.equal((await app.request('/api/builds/1x2x2/file')).status, 200)
  })
})
