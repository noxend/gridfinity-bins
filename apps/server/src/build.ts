import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Piscina } from 'piscina'
import { bin, divider, frame, GRID, lid, loadKernel } from '@gridfinity-bins/model'
import { clipInPlace, clipSpots, plateClip } from '@gridfinity-bins/model'
import { plateLayout, platePieces, radiusLimitOf } from '@gridfinity-bins/model'
import { cellsOnBed, isPitch, PITCH_RANGE } from '@gridfinity-bins/model/design'
import { PLATE_AREA, PLATE_RADIUS, SPRING_CLEAR } from '@gridfinity-bins/model/plate-layout'
import { PLATE_SIDE, PLATE_STEP } from '@gridfinity-bins/model/plate-layout'
import type { BinSize, PlateLayout } from '@gridfinity-bins/model'
import type { Shape3D } from 'replicad'
import { BED, PART_GAP, projectFile } from './project-file/index.ts'
import type { Mesh, Part as ProjectPart, Plate } from './project-file/index.ts'
import { stlOf } from './project-file/stl.ts'

export type BinConfig = {
  kind: 'bin'
  nx: number
  ny: number
  units: number
  /** The grid's pitch, in mm. */
  pitch: number
  /** A label shelf along the back wall. */
  label: boolean
  /** A scoop along the front wall. */
  scoop: boolean
  /** Our snap lid. */
  lid: boolean
  /** A grid of sockets glued on the lid, so a smaller bin stands on it. */
  frame: boolean
  /** A divider in each pair of slots, at every line between cells. */
  dividers: boolean
}

/** A baseplate filling a space, cut into pieces for the bed. */
export type PlateConfig = {
  kind: 'baseplate'
  /** The space's width and depth, in mm. */
  width: number
  depth: number
  /** The plate's outer corner radius, in mm. */
  radius: number
  pitch: number
  /** Springs along the open borders; the width and depth are then the space's inside. */
  springs: boolean
}

export type Config = BinConfig | PlateConfig

/** One kind of part in a build, as the page shows it: its STL is `<stem>.stl`. */
export type Part = { stem: string; name: string; count: number }

export type PlateSummary = { name: string; parts: string[] }

export type Build = {
  id: string
  config: Config
  parts: Part[]
  plates: PlateSummary[]
  filename: string
  /** When it was built, in milliseconds since the epoch. */
  built: number
}

const UNITS = { low: 2, high: 8 }
const MESH = { tolerance: 0.01, angularTolerance: 0.1 }
const ID = /^(\d+)x(\d+)x(\d+)(?:-p(\d+(?:\.5)?))?(-label)?(-scoop)?(-lid)?(-frame)?(-dividers)?$/
const HALF = '(\\d+(?:\\.5)?)'
const PLATE_ID = new RegExp(`^plate-${HALF}x${HALF}(?:-p${HALF})?(?:-r${HALF})?(-springs)?$`)

const cellsOn = (pitch: number) => {
  return { low: 1, high: cellsOnBed(BED, pitch) }
}

const whole = (value: unknown, name: string, range: { low: number; high: number }): number => {
  const fits = Number.isInteger(value) && Number(value) >= range.low && Number(value) <= range.high
  if (!fits) {
    throw new RangeError(`${name}: a whole number from ${range.low} to ${range.high}`)
  }
  return Number(value)
}

/** The pitch in its range and on its step; GRID when left out. */
const pitchFrom = (value: unknown): number => {
  if (value === undefined) {
    return GRID
  }
  if (typeof value !== 'number' || !isPitch(value)) {
    const { low, high, step } = PITCH_RANGE
    throw new RangeError(`pitch: from ${low} to ${high} in steps of ${step}`)
  }
  return value
}

const yesNo = (value: unknown, name: string): boolean => {
  if (typeof value !== 'boolean') {
    throw new RangeError(`${name}: true or false`)
  }
  return value
}

const onStep = (value: unknown, name: string, range: { low: number; high: number }): number => {
  const isNumber = typeof value === 'number' && Number.isInteger(value / PLATE_STEP)
  if (!isNumber || value < range.low || value > range.high) {
    const span = `from ${range.low} to ${range.high}`
    throw new RangeError(`${name}: ${span} in steps of ${PLATE_STEP}`)
  }
  return value
}

const layoutOf = (config: PlateConfig): PlateLayout => {
  return plateLayout(config, BED)
}

const checkedPlate = (fields: Record<string, unknown>): PlateConfig => {
  const pitch = pitchFrom(fields.pitch)
  const springs = fields.springs === undefined ? false : yesNo(fields.springs, 'springs')
  const side = { low: pitch + (springs ? 2 * SPRING_CLEAR : 0), high: PLATE_SIDE }
  const width = onStep(fields.width, 'width', side)
  const depth = onStep(fields.depth, 'depth', side)
  if (width * depth > PLATE_AREA) {
    const deepest = Math.floor(PLATE_AREA / width / PLATE_STEP) * PLATE_STEP
    throw new RangeError(`depth: at most ${deepest} with a width of ${width}`)
  }
  const radiusField = fields.radius === undefined ? PLATE_RADIUS : fields.radius
  const space = { width, depth, pitch, radius: 0, springs }
  const high = radiusLimitOf(plateLayout(space, BED))
  const radius = onStep(radiusField, 'radius', { low: 0, high })
  return { kind: 'baseplate', width, depth, radius, pitch, springs }
}

const checkedBin = (fields: Record<string, unknown>): BinConfig => {
  const pitch = pitchFrom(fields.pitch)
  const config: BinConfig = {
    kind: 'bin',
    nx: whole(fields.nx, 'nx', cellsOn(pitch)),
    ny: whole(fields.ny, 'ny', cellsOn(pitch)),
    units: whole(fields.units, 'units', UNITS),
    pitch,
    label: yesNo(fields.label, 'label'),
    scoop: yesNo(fields.scoop, 'scoop'),
    lid: yesNo(fields.lid, 'lid'),
    frame: yesNo(fields.frame, 'frame'),
    dividers: yesNo(fields.dividers, 'dividers'),
  }
  if (config.frame && !config.lid) {
    throw new RangeError('frame: it is glued on the lid')
  }
  if (config.frame && config.nx === 1 && config.ny === 1) {
    throw new RangeError('frame: a lid of one cell has no ridges')
  }
  if (config.dividers && config.nx === 1 && config.ny === 1) {
    throw new RangeError('dividers: a bin of one cell has no slots')
  }
  return config
}

/**
 * The configuration with every field in range, or a RangeError naming the first that is not. A
 * body with no kind is a bin, as the page sent before baseplates.
 */
export const checked = (value: unknown): Config => {
  const isObject = typeof value === 'object' && value !== null
  const fields: Record<string, unknown> = isObject ? { ...value } : {}
  if (fields.kind === undefined || fields.kind === 'bin') {
    return checkedBin(fields)
  }
  if (fields.kind === 'baseplate') {
    return checkedPlate(fields)
  }
  throw new RangeError('kind: bin or baseplate')
}

const sizeOf = (config: Config): string => {
  if (config.kind === 'baseplate') {
    return `${config.width}x${config.depth}`
  }
  return `${config.nx}x${config.ny}x${config.units}`
}

/** The size as parts and plates are named, with the pitch when it is not GRID and any springs. */
const nameOf = (config: Config): string => {
  const pitch = config.pitch === GRID ? '' : ` p${config.pitch}`
  const springs = config.kind === 'baseplate' && config.springs ? ' springs' : ''
  return `${sizeOf(config)}${pitch}${springs}`
}

const FLAGS = ['label', 'scoop', 'lid', 'frame', 'dividers'] as const

const idOf = (config: Config): string => {
  const pitch = config.pitch === GRID ? '' : `-p${config.pitch}`
  if (config.kind === 'baseplate') {
    const radius = config.radius === PLATE_RADIUS ? '' : `-r${config.radius}`
    const springs = config.springs ? '-springs' : ''
    return `plate-${sizeOf(config)}${pitch}${radius}${springs}`
  }
  const flags = FLAGS.filter((flag) => config[flag]).map((flag) => `-${flag}`)
  return `${sizeOf(config)}${pitch}${flags.join('')}`
}

const filesUnder = (folder: string): string[] => {
  const entries = readdirSync(folder, { withFileTypes: true, recursive: true })
  const files = entries.filter((entry) => entry.isFile())
  return files.map((entry) => join(entry.parentPath, entry.name)).sort()
}

/**
 * A hash of the code that shapes the parts and writes the project, so a change to either builds
 * every configuration again instead of serving files from the old code.
 */
const codeVersion = (): string => {
  const model = dirname(fileURLToPath(import.meta.resolve('@gridfinity-bins/model')))
  const projectCode = fileURLToPath(new URL('./project-file', import.meta.url))
  const buildCode = fileURLToPath(import.meta.url)
  const files = [...filesUnder(model), ...filesUnder(projectCode), buildCode]
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(file.slice(file.lastIndexOf('/src/')))
    hash.update(readFileSync(file))
  }
  return hash.digest('hex').slice(0, 12)
}

/** Written beside the target and renamed over it, so a crash never leaves half a file. */
const writeWhole = (path: string, data: string | Uint8Array) => {
  const temporary = `${path}.partial`
  writeFileSync(temporary, data)
  renameSync(temporary, path)
}

type Kind = Part & { shape: Shape3D }

/** A kind of part meshed once, for its STL and for the project alike. */
type Meshed = Part & { mesh: Mesh }

const meshed = (kind: Kind): Meshed => {
  const { shape, ...part } = kind
  return { ...part, mesh: shape.mesh(MESH) }
}

/** A divider laid flat for printing: its length along y, its height along x. */
const flatDivider = (size: BinSize, along: 'x' | 'y'): Shape3D => {
  const shape = divider(size, along)
  if (along === 'y') {
    return shape.rotate(90, [0, 0, 0], [0, 1, 0])
  }
  return shape.rotate(90, [0, 0, 0], [1, 0, 0]).rotate(90, [0, 0, 0], [0, 0, 1])
}

/**
 * Every kind of part the configuration takes, as printed: the lid upside down on its top, the
 * frame on its web.
 */
const binParts = (config: BinConfig): Kind[] => {
  const size: BinSize = {
    nx: config.nx,
    ny: config.ny,
    units: config.units,
    pitch: config.pitch,
  }
  const options = {
    label: config.label,
    scoop: config.scoop,
    dividers: config.dividers,
  }
  const kinds: Kind[] = [
    { stem: 'bin', name: `Bin ${nameOf(config)}`, count: 1, shape: bin(size, options) },
  ]
  if (config.lid) {
    const shape = lid(size, options).rotate(180, [0, 0, 0], [1, 0, 0])
    kinds.push({ stem: 'lid', name: `Lid ${config.nx}x${config.ny}`, count: 1, shape })
  }
  const grid = config.frame ? frame(size) : null
  if (grid !== null) {
    const name = `Grid frame ${config.nx}x${config.ny}`
    kinds.push({ stem: 'frame', name, count: 1, shape: grid })
  }
  if (config.dividers && config.nx > 1) {
    const shape = flatDivider(size, 'y')
    kinds.push({ stem: 'divider-y', name: 'Divider front to back', count: config.nx - 1, shape })
  }
  if (config.dividers && config.ny > 1) {
    const shape = flatDivider(size, 'x')
    kinds.push({ stem: 'divider-x', name: 'Divider side to side', count: config.ny - 1, shape })
  }
  return kinds
}

/**
 * The bin, the lid and the frame on a plate each, and the dividers in rows as many as fit on a
 * plate.
 */
const binPlates = (size: string, kinds: Meshed[]): Plate[] => {
  const plates: Plate[] = []
  const dividers: ProjectPart[] = []
  let dividerWidth = 0
  for (const kind of kinds) {
    const part = { name: kind.name, mesh: kind.mesh }
    if (!kind.stem.startsWith('divider')) {
      const name = kind.stem === 'bin' ? size : `${size} ${kind.stem}`
      plates.push({ name, parts: [part] })
      continue
    }
    dividerWidth = widthOf(kind.mesh)
    for (let index = 0; index < kind.count; index++) {
      dividers.push(part)
    }
  }
  const perPlate = Math.max(1, Math.floor((BED + PART_GAP) / (dividerWidth + PART_GAP)))
  for (let first = 0; first < dividers.length; first += perPlate) {
    const parts = dividers.slice(first, first + perPlate)
    plates.push({ name: `${size} dividers`, parts })
  }
  return plates
}

/** The gap between the pieces in the assembled view, so the seams show. */
const SEAM_GAP = 0.4

/** How far the mesh reaches along x (axis 0) or y (axis 1). */
const extentOf = (mesh: Mesh, axis: 0 | 1): number => {
  let low = Infinity
  let high = -Infinity
  for (let at = axis; at < mesh.vertices.length; at += 3) {
    low = Math.min(low, mesh.vertices[at])
    high = Math.max(high, mesh.vertices[at])
  }

  return high - low
}

const widthOf = (mesh: Mesh): number => {
  return extentOf(mesh, 0)
}

/** A piece, or a clip, whose column or row is half way between the pieces either side of it. */
type MeshedPiece = { column: number; row: number; mesh: Mesh }

/** The pieces' meshes in place, moved apart by `gap` at every seam, so the seams show. */
const assembled = (pieces: MeshedPiece[], gap: number): Mesh => {
  const columns = Math.max(...pieces.map((piece) => piece.column)) + 1
  const rows = Math.max(...pieces.map((piece) => piece.row)) + 1
  const vertices: number[] = []
  const triangles: number[] = []

  for (const piece of pieces) {
    const x = (piece.column - (columns - 1) / 2) * gap
    const y = (piece.row - (rows - 1) / 2) * gap
    const first = vertices.length / 3
    const { mesh } = piece
    for (let at = 0; at < mesh.vertices.length; at += 3) {
      vertices.push(mesh.vertices[at] + x, mesh.vertices[at + 1] + y, mesh.vertices[at + 2])
    }

    for (const index of mesh.triangles) {
      triangles.push(first + index)
    }
  }

  return { vertices, triangles }
}

/** The clips standing on an end, as many plates as they take, in rows on each. */
const clipPlates = (size: string, mesh: Mesh, count: number): Plate[] => {
  const across = (extent: number) => {
    return Math.max(1, Math.floor((BED + PART_GAP) / (extent + PART_GAP)))
  }
  const perPlate = across(extentOf(mesh, 0)) * across(extentOf(mesh, 1))
  const plates: Plate[] = []
  for (let first = 0; first < count; first += perPlate) {
    const parts = Array.from({ length: Math.min(perPlate, count - first) }, () => {
      return { name: 'Clip', mesh }
    })
    plates.push({ name: `${size} clips`, parts })
  }

  return plates
}

/**
 * The pieces, a plate each, the clips that hold them together, and the pieces put together with
 * their clips for the page to show first. A plate that needs no cut is one piece.
 */
const plateBuild = (config: PlateConfig, size: string) => {
  const layout = layoutOf(config)
  const pieces = platePieces(layout).map(({ name, column, row, shape }) => {
    return { name, column, row, mesh: shape.mesh(MESH) }
  })
  const spots = clipSpots(layout)
  const kinds: Meshed[] = []
  const plates: Plate[] = []
  if (pieces.length > 1) {
    const clips = spots.map((spot) => {
      const column = spot.across === 'x' ? spot.column + 0.5 : spot.column
      const row = spot.across === 'y' ? spot.row + 0.5 : spot.row
      return { column, row, mesh: clipInPlace(spot).mesh(MESH) }
    })
    const mesh = assembled([...pieces, ...clips], SEAM_GAP)
    kinds.push({ stem: 'assembled', name: `Baseplate ${size}`, count: 1, mesh })
  }
  for (const piece of pieces) {
    const name = `Piece ${piece.name}`
    const stem = `piece-${piece.name.toLowerCase()}`
    kinds.push({ stem, name, count: 1, mesh: piece.mesh })
    plates.push({ name: `${size} ${piece.name}`, parts: [{ name, mesh: piece.mesh }] })
  }
  if (spots.length > 0) {
    const mesh = plateClip().mesh(MESH)
    kinds.push({ stem: 'clip', name: 'Clip', count: spots.length, mesh })
    plates.push(...clipPlates(size, mesh, spots.length))
  }
  return { kinds, plates }
}

const buildOf = (config: Config, size: string) => {
  if (config.kind === 'baseplate') {
    return plateBuild(config, size)
  }
  const kinds = binParts(config).map(meshed)
  return { kinds, plates: binPlates(size, kinds) }
}

/** Where a build's files go, and what to build there. */
export type Job = { config: Config; folder: string }

/** Shapes the parts and writes their STLs, the project and, last, `build.json`. */
export const makeBuild = async ({ config, folder }: Job): Promise<Build> => {
  await loadKernel()
  const id = idOf(config)
  const size = nameOf(config)
  mkdirSync(folder, { recursive: true })
  const { kinds, plates } = buildOf(config, size)
  for (const kind of kinds) {
    writeWhole(join(folder, `${kind.stem}.stl`), stlOf(kind.mesh))
  }
  const project = projectFile(plates)
  const result: Build = {
    id,
    config,
    parts: kinds.map(({ stem, name, count }) => ({ stem, name, count })),
    plates: plates.map((plate) => {
      return { name: plate.name, parts: plate.parts.map((part) => part.name) }
    }),
    filename: `Gridfinity ${id}.3mf`,
    built: Date.now(),
  }
  writeWhole(join(folder, result.filename), project)
  writeWhole(join(folder, 'build.json'), JSON.stringify(result))
  return result
}

/** How many builds may wait while one runs. */
const QUEUE = 4

/** How much disk the builds of the current code may take; past it the oldest builds go. */
const LIMIT = 2 * 1024 ** 3

/** The name of a code version's folder, as codeVersion makes it. */
const VERSION = /^[0-9a-f]{12}$/

const bytesOf = (folder: string): number => {
  const sizes = filesUnder(folder).map((file) => statSync(file).size)
  return sizes.reduce((sum, size) => sum + size, 0)
}

/** A folder of builds as this server writes them: nothing in it but build folders. */
const holdsOnlyBuilds = (folder: string): boolean => {
  const names = readdirSync(folder)
  return names.every((name) => ID.test(name) || PLATE_ID.test(name))
}

/** The builds of other code versions are never served again. */
const removeOldVersions = (data: string, current: string) => {
  if (!existsSync(data)) {
    return
  }

  const entries = readdirSync(data, { withFileTypes: true })
  const old = entries.filter((entry) => {
    const isVersion = entry.isDirectory() && VERSION.test(entry.name) && entry.name !== current
    return isVersion && holdsOnlyBuilds(join(data, entry.name))
  })
  for (const entry of old) {
    rmSync(join(data, entry.name), { recursive: true, force: true })
  }

  if (old.length > 0) {
    console.log(`removed the builds of old code versions: ${old.length} folders`)
  }
}

export const BUSY = 'The server is busy with other builds. Try again in a minute.'

/** Thrown when the queue is full; the API answers it with 503. */
export class BusyError extends Error {
  constructor() {
    super(BUSY)
    this.name = 'BusyError'
  }
}

/** How long the pool waits for another build before it ends, with its thread. */
const IDLE = 60_000

/**
 * One worker thread, made for the first build after a quiet spell: a build is a few seconds to a
 * minute of synchronous work, and on the main thread it would hold up every other request. One
 * that dies is replaced, so the builds queued behind it still run. OpenCascade's WASM memory
 * grows to what the largest build so far needed and never shrinks, so the pool ends once no build
 * has run for IDLE, and that gives the memory back.
 */
let pool: Piscina<Job, Build> | null = null
let inFlight = 0
let idleTimer: NodeJS.Timeout | null = null

const endPool = () => {
  const old = pool

  // Cleared first: a pool being destroyed refuses builds, so the next one makes a new pool.
  pool = null
  idleTimer = null
  old?.destroy().catch((error) => console.error(error))
}

const runOnWorker = async (job: Job): Promise<Build> => {
  if (idleTimer !== null) {
    clearTimeout(idleTimer)
    idleTimer = null
  }

  pool ??= new Piscina({
    filename: new URL('./build-worker.ts', import.meta.url).href,
    minThreads: 1,
    maxThreads: 1,
  })
  inFlight += 1

  try {
    return await pool.run(job)
  } finally {
    inFlight -= 1

    if (inFlight === 0) {
      idleTimer = setTimeout(endPool, IDLE).unref()
    }
  }
}

export type Builds = {
  /** Builds the configuration, or reads it back when this code built it before. */
  build(config: Config): Promise<Build>
  /** The configuration's build, when the current code built it. */
  built(config: Config): Build | null
  find(id: string): Build | null
  /** The folder of a build's files. */
  folder(id: string): string
}

/**
 * Builds kept under `data/<code version>/<id>/`. `build.json` is written last, so it marks a
 * build that finished. A configuration already building is waited for, not built twice; any other
 * is refused with BusyError while `queue` builds wait. The folders of other code versions are
 * removed at the start, and the oldest builds once the builds take more than `limit` bytes.
 */
export const createBuilds = (data: string, queue = QUEUE, limit = LIMIT): Builds => {
  const version = codeVersion()
  const root = join(data, version)
  const running = new Map<string, Promise<Build>>()

  // The server starts even when the cleanup fails.
  try {
    removeOldVersions(data, version)
  } catch (error) {
    console.error(error)
  }

  const folder = (id: string): string => {
    return join(root, id)
  }

  const find = (id: string): Build | null => {
    // An id names a folder under the root: only the shapes idOf writes pass.
    if (!ID.test(id) && !PLATE_ID.test(id)) {
      return null
    }
    const record = join(folder(id), 'build.json')
    if (!existsSync(record)) {
      return null
    }
    return JSON.parse(readFileSync(record, 'utf8')) as Build
  }

  const built = (config: Config): Build | null => {
    return find(idOf(config))
  }

  const build = (config: Config): Promise<Build> => {
    const id = idOf(config)
    const done = find(id)
    if (done !== null) {
      return Promise.resolve(done)
    }
    const waiting = running.get(id)
    if (waiting !== undefined) {
      return waiting
    }
    // One build runs and the rest of `running` waits for the worker.
    if (running.size > queue) {
      return Promise.reject(new BusyError())
    }
    const job: Job = { config, folder: folder(id) }
    const pending = runOnWorker(job)
      .then((done) => {
        // The build is answered even when the cleanup fails.
        try {
          keepUnderLimit(done.id)
        } catch (error) {
          console.error(error)
        }

        return done
      })
      .finally(() => running.delete(id))
    running.set(id, pending)
    return pending
  }

  // Newest first.
  const history = (): Build[] => {
    if (!existsSync(root)) {
      return []
    }
    const builds = readdirSync(root).map(find)
    const done = builds.filter((each): each is Build => each !== null)
    return done.sort((a, b) => b.built - a.built)
  }

  // build.json goes first, so a removal cut short leaves an unfinished build, not a finished one
  // with files missing.
  const remove = (id: string) => {
    unlinkSync(join(folder(id), 'build.json'))
    rmSync(folder(id), { recursive: true, force: true })
  }

  // Stats every build's files on each new build, on the main thread: the limit bounds the count,
  // and the worst case, 6000 of the smallest bins, takes 0.4 s. A running total in memory lifts it.
  const keepUnderLimit = (newest: string) => {
    const builds = history()
    const sizes = builds.map((each) => bytesOf(folder(each.id)))
    let total = sizes.reduce((sum, size) => sum + size, 0)
    let removed = 0

    for (let index = builds.length - 1; index >= 0 && total > limit; index--) {
      if (builds[index].id === newest) {
        continue
      }

      remove(builds[index].id)
      total -= sizes[index]
      removed += 1
    }

    if (removed > 0) {
      console.log(`removed the ${removed} oldest builds to stay under ${limit} bytes`)
    }
  }

  return { build, built, find, folder }
}
