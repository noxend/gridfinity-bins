import { draw, makeBox, makeCompound } from 'replicad'
import type { Drawing, Shape3D, Sketch } from 'replicad'
import { fuseGlued, loftLevels, OVERRUN, roundedRect } from './shape.ts'
import type { Level } from './shape.ts'
import { cutsOf, gapsOf, GRID_WALL, gridStart, isOpenBorder, RIM, ribsOf } from './plate-layout.ts'
import { springGaps, SPRING_REACH } from './plate-layout.ts'
import type { PlateLayout, Span } from './plate-layout.ts'
import { BASEPLATE_CLEARANCE, BASEPLATE_HEIGHT, BASEPLATE_LOWER } from './standard.ts'
import { BASEPLATE_RADIUS, BASEPLATE_STRAIGHT, BASEPLATE_UPPER } from './standard.ts'

/**
 * A baseplate for a space of any size: an open frame of whole cells, an even border round it. A
 * border wide enough is opened to a rim, a wall along the grid and a rib on each grid line; with
 * springs, the rim between two ribs on a straight edge is a beam held at one rib and leaning out
 * to a free end. One too large for the bed is cut on cell lines into pieces, held together by
 * clips pressed on over the seams. The plate is centred on the origin, its bottom at z 0.
 */

export const PLATE_HEIGHT = BASEPLATE_HEIGHT

/**
 * A clip sits mid-cell on every cell a seam runs through. Under it the rib is taken away down to
 * the plate's bottom but for a core CORE_HALF either side of the seam and CORE_TOP high, half on
 * each piece. The clip has the rib's outside from the bottom up, cut flat CLIP_TOP_CUT under the
 * ridge, and a groove the core's shape, CLIP_PLAY larger on every side, its mouth chamfered.
 */
const CLIP_LENGTH = 12
const CLIP_PLAY = 0.25
const CORE_HALF = 1.2
const CORE_TOP = 2.5
const CLIP_TOP_CUT = 0.4
const CLIP_MOUTH = 0.3
/** Wider than the rib at its foot, so the room under a clip takes all of the rib. */
const CLIP_ROOM = 3

/** A spring's beam, thicker than the rim, since only one end holds it. */
const SPRING_BEAM = 1.6
/** The slot between a beam's free end and the rib past it. */
const SPRING_SLOT = 1
/** Its outside leans out over this height at the bottom, under 45 degrees. */
const SPRING_LEAD = 1.4

/** One cell's socket, open at the bottom and on past the top. */
const socket = (pitch: number): Shape3D => {
  const straightBottom = BASEPLATE_CLEARANCE + BASEPLATE_LOWER
  const slopeBottom = straightBottom + BASEPLATE_STRAIGHT
  const top = slopeBottom + BASEPLATE_UPPER
  const lowest = BASEPLATE_UPPER + BASEPLATE_LOWER
  const levels: Level[] = [
    { z: -OVERRUN, inset: lowest },
    { z: BASEPLATE_CLEARANCE, inset: lowest },
    { z: straightBottom, inset: BASEPLATE_UPPER },
    { z: slopeBottom, inset: BASEPLATE_UPPER },
    { z: top + 1, inset: -1 },
  ]
  return loftLevels(pitch, pitch, levels, BASEPLATE_RADIUS)
}

/** A rectangle on the plate, from its low corner to its high one. */
type Area = { x0: number; y0: number; x1: number; y1: number }

const overlaps = (a: Area, b: Area): boolean => {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

const isCentreIn = (inner: Area, outer: Area): boolean => {
  const x = (inner.x0 + inner.x1) / 2
  const y = (inner.y0 + inner.y1) / 2
  return x > outer.x0 && x < outer.x1 && y > outer.y0 && y < outer.y1
}

const areaOf = (shape: Shape3D): Area => {
  const [[x0, y0], [x1, y1]] = shape.boundingBox.bounds
  return { x0, y0, x1, y1 }
}

/** The area through the plate's height and past it. */
const boxOf = (area: Area): Shape3D => {
  return makeBox([area.x0, area.y0, -1], [area.x1, area.y1, PLATE_HEIGHT + 1])
}

/** A shape and the area it covers, measured once. */
type Placed = { shape: Shape3D; area: Area }

/** The part cut by every hole that reaches it. */
const cutNear = (part: Shape3D, area: Area, holes: Placed[]): Shape3D => {
  const near = holes.filter((hole) => overlaps(hole.area, area))
  if (near.length === 0) {
    return part
  }

  const tools = near.map((hole) => hole.shape.clone())
  return part.cut(makeCompound(tools) as Shape3D)
}

/**
 * The plate as parts that only touch: a cell of the grid, the same for every cell, and the border.
 * Cells meet each other face to face exactly, and the border meets the cells along the grid's
 * outline, so the parts are glued together rather than cut out of one block, which is many times
 * faster on a large plate. Built once per layout.
 */
const kitOf = (layout: PlateLayout) => {
  const { pitch, nx, ny, width, depth } = layout
  const start = gridStart(layout)
  const half = pitch / 2
  const block = roundedRect(width, depth, layout.radius, 0).extrude(PLATE_HEIGHT) as Shape3D
  const hollow = socket(pitch)
  const cell = makeBox([-half, -half, 0], [half, half, PLATE_HEIGHT]).cut(hollow)
  const grid: Area = {
    x0: start.x,
    y0: start.y,
    x1: start.x + nx * pitch,
    y1: start.y + ny * pitch,
  }
  const openings = borderOpenings(layout).map((shape) => ({ shape, area: areaOf(shape) }))
  const beams = springsOf(layout).map((shape) => ({ shape, area: areaOf(shape) }))
  const square = { x: width / 2 - layout.radius, y: depth / 2 - layout.radius }
  const centres: { x: number; y: number }[] = []

  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      centres.push({ x: start.x + (ix + 0.5) * pitch, y: start.y + (iy + 0.5) * pitch })
    }
  }

  const cellAreaOf = ({ x, y }: { x: number; y: number }): Area => {
    return { x0: x - half, y0: y - half, x1: x + half, y1: y + half }
  }

  /** The cells whose centre lies in `area`, each cut by the holes that reach it. */
  const cellsIn = (area: Area, holes: Placed[]): Shape3D[] => {
    const inside = centres.filter(({ x, y }) => {
      return x > area.x0 && x < area.x1 && y > area.y0 && y < area.y1
    })

    return inside.map((centre) => {
      let shape = cell.clone().translate([centre.x, centre.y, 0])
      const isCorner = Math.abs(centre.x) + half > square.x && Math.abs(centre.y) + half > square.y
      if (isCorner) {
        shape = shape.intersect(block.clone())
      }

      return cutNear(shape, cellAreaOf(centre), holes)
    })
  }

  /** The border within `area`, cut by the holes that reach it, with its springs; null if none. */
  const borderIn = (area: Area, holes: Placed[]): Shape3D | null => {
    const hasSide = layout.border.x > 1e-6 && (area.x0 < grid.x0 || area.x1 > grid.x1)
    const hasEnd = layout.border.y > 1e-6 && (area.y0 < grid.y0 || area.y1 > grid.y1)
    if (!hasSide && !hasEnd) {
      return null
    }

    const plain = block.clone().intersect(boxOf(area)).cut(boxOf(grid))
    const border = cutNear(cutNear(plain, area, openings), area, holes)
    const own = beams.filter((beam) => isCentreIn(beam.area, area))
    if (own.length === 0) {
      return border
    }

    const shapes = own.map((beam) => beam.shape.clone())
    return border.fuse(makeCompound(shapes) as Shape3D)
  }

  return { cellsIn, borderIn }
}

const glued = (cells: Shape3D[], others: Shape3D[]): Shape3D => {
  const grid = fuseGlued(cells, 'full')
  if (others.length === 0) {
    return grid
  }

  return fuseGlued([grid, ...others], 'shift')
}

/** The whole plate, uncut. */
export const baseplate = (layout: PlateLayout): Shape3D => {
  const kit = kitOf(layout)
  const area: Area = {
    x0: -layout.width / 2 - 1,
    y0: -layout.depth / 2 - 1,
    x1: layout.width / 2 + 1,
    y1: layout.depth / 2 + 1,
  }
  const border = kit.borderIn(area, [])
  return glued(kit.cellsIn(area, []), border === null ? [] : [border])
}

/** The open border's ribs along x (front and back) and along y (the sides), and its springs. */
const sidesOf = (layout: PlateLayout) => {
  const start = gridStart(layout)
  const sprung = springGaps(layout)
  const isIn = (gap: Span, list: Span[]) => {
    return list.some((each) => each[0] === gap[0] && each[1] === gap[1])
  }

  const front = {
    isOpen: isOpenBorder(layout.border.y),
    ribs: ribsOf(start.x, layout.nx, layout.pitch),
    isSprung: (gap: Span) => isIn(gap, sprung.front),
  }
  const side = {
    isOpen: isOpenBorder(layout.border.x),
    ribs: ribsOf(start.y, layout.ny, layout.pitch),
    isSprung: (gap: Span) => isIn(gap, sprung.side),
  }
  return { front, side, sprung }
}

/**
 * What the border loses: all of it but the rim, the wall along the grid and the ribs, and the rim
 * where a spring takes its place. The openings are boxes between the ribs, which never overlap, so
 * they can be cut together. A box that reaches into a corner is trimmed to the rim's round there.
 */
const borderOpenings = (layout: PlateLayout): Shape3D[] => {
  const { width, depth } = layout
  const { front, side } = sidesOf(layout)
  if (!front.isOpen && !side.isOpen) {
    return []
  }

  const start = gridStart(layout)
  const end = { x: start.x + layout.nx * layout.pitch, y: start.y + layout.ny * layout.pitch }
  const rim = { x: width / 2 - RIM, y: depth / 2 - RIM }
  const outside = { x: width / 2 + 1, y: depth / 2 + 1 }
  const square = { x: width / 2 - layout.radius, y: depth / 2 - layout.radius }
  const corner = Math.max(layout.radius - RIM, 0.1)
  const inside = roundedRect(2 * rim.x, 2 * rim.y, corner, -1)
  const inner = inside.extrude(PLATE_HEIGHT + 2) as Shape3D
  const boxes: Shape3D[] = []
  const open = (x0: number, y0: number, x1: number, y1: number) => {
    const box = makeBox([x0, y0, -1], [x1, y1, PLATE_HEIGHT + 1])
    const isCornerX = x0 < -square.x || x1 > square.x
    const isCornerY = y0 < -square.y || y1 > square.y
    if (isCornerX && isCornerY) {
      // On a corner round enough, the rim's round leaves nothing of the box.
      const trimmed = box.intersect(inner.clone())
      if (trimmed.solids.length > 0) {
        boxes.push(trimmed)
      }

      return
    }

    boxes.push(box)
  }

  if (front.isOpen) {
    for (const gap of gapsOf(front.ribs)) {
      const reach = front.isSprung(gap) ? outside.y : rim.y
      open(gap[0], -reach, gap[1], start.y - GRID_WALL)
      open(gap[0], end.y + GRID_WALL, gap[1], reach)
    }
  }

  // With the sides open too, the front and back openings run out into the corners, never sprung.
  if (front.isOpen && side.isOpen) {
    const last = front.ribs[front.ribs.length - 1]
    for (const [x0, x1] of [
      [-rim.x, front.ribs[0][0]],
      [last[1], rim.x],
    ]) {
      open(x0, -rim.y, x1, start.y - GRID_WALL)
      open(x0, end.y + GRID_WALL, x1, rim.y)
    }
  }

  if (side.isOpen) {
    for (const gap of gapsOf(side.ribs)) {
      const reach = side.isSprung(gap) ? outside.x : rim.x
      open(-reach, gap[0], start.x - GRID_WALL, gap[1])
      open(end.x + GRID_WALL, gap[0], reach, gap[1])
    }
  }

  return boxes
}

/**
 * A beam's section across a gap from u -span / 2: held at that end with its outer face at v 0, it
 * leans straight out to `reach` at its free end, rounded, SPRING_SLOT short of the gap's far end.
 */
const beamSection = (span: number, reach: number): Drawing => {
  const half = span / 2
  const cap = SPRING_BEAM / 2
  const tip = half - SPRING_SLOT - cap
  return draw([-half, -SPRING_BEAM])
    .lineTo([-half, 0])
    .lineTo([tip, reach])
    .threePointsArcTo([tip, reach - SPRING_BEAM], [tip + cap, reach - cap])
    .close()
}

/** A spring along x leaning out to +y, held at its -x end, its lead at the bottom. */
const springOf = (span: number): Shape3D => {
  const foot = beamSection(span, 0.01).sketchOnPlane('XY', 0) as Sketch
  const full = () => {
    return beamSection(span, SPRING_REACH).sketchOnPlane('XY', SPRING_LEAD) as Sketch
  }
  const lead = foot.loftWith(full(), { ruled: true }) as Shape3D
  const rest = full().extrude(PLATE_HEIGHT - SPRING_LEAD) as Shape3D
  return lead.fuse(rest)
}

/** The springs, one in each sprung gap, in place. */
const springsOf = (layout: PlateLayout): Shape3D[] => {
  const sprung = springGaps(layout)
  const springs: Shape3D[] = []
  const halfWidth = layout.width / 2
  const halfDepth = layout.depth / 2
  for (const gap of sprung.front) {
    const middle = (gap[0] + gap[1]) / 2
    const spring = springOf(gap[1] - gap[0])
    springs.push(spring.clone().translate([middle, halfDepth, 0]))
    springs.push(spring.rotate(180, [0, 0, 0], [0, 0, 1]).translate([middle, -halfDepth, 0]))
  }

  for (const gap of sprung.side) {
    const middle = (gap[0] + gap[1]) / 2
    const spring = springOf(gap[1] - gap[0])
    const right = spring.clone().rotate(-90, [0, 0, 0], [0, 0, 1])
    springs.push(right.translate([halfWidth, middle, 0]))
    springs.push(spring.rotate(90, [0, 0, 0], [0, 0, 1]).translate([-halfWidth, middle, 0]))
  }

  return springs
}

type Point = [number, number]

const polygon = (points: Point[]): Drawing => {
  const [first, ...rest] = points
  let pen = draw(first)
  for (const point of rest) {
    pen = pen.lineTo(point)
  }

  return pen.close()
}

/** Where a clip goes: across a seam at `at`, mid-cell at `along` on it. */
export type ClipSpot = {
  across: 'x' | 'y'
  at: number
  along: number
  /** The piece left of or in front of the seam. */
  column: number
  row: number
}

/** A clip on every cell each seam runs through. */
export const clipSpots = (layout: PlateLayout): ClipSpot[] => {
  const { pitch } = layout
  const start = gridStart(layout)
  const xCuts = cutsOf(layout.columns, start.x, pitch)
  const yCuts = cutsOf(layout.rows, start.y, pitch)
  const pieceAt = (cuts: number[], value: number) => {
    return cuts.filter((cut) => cut < value).length
  }

  const spots: ClipSpot[] = []
  xCuts.forEach((at, column) => {
    for (let cell = 0; cell < layout.ny; cell++) {
      const along = start.y + (cell + 0.5) * pitch
      spots.push({ across: 'x', at, along, column, row: pieceAt(yCuts, along) })
    }
  })
  yCuts.forEach((at, row) => {
    for (let cell = 0; cell < layout.nx; cell++) {
      const along = start.x + (cell + 0.5) * pitch
      spots.push({ across: 'y', at, along, column: pieceAt(xCuts, along), row })
    }
  })
  return spots
}

/** A shape made across a seam on x 0, centred on y 0, moved to its spot. */
const toSpot = (shape: Shape3D, spot: ClipSpot): Shape3D => {
  if (spot.across === 'x') {
    return shape.translate([spot.at, spot.along, 0])
  }

  return shape.rotate(90, [0, 0, 0], [0, 0, 1]).translate([spot.along, spot.at, 0])
}

/** What the pieces lose under a clip: the rib through the plate's height, but for the core. */
const clipRoomOf = (spot: ClipSpot): Shape3D => {
  const window = CLIP_LENGTH + 2 * CLIP_PLAY
  const top = PLATE_HEIGHT + 1
  const room = makeBox([-CLIP_ROOM, -window / 2, -1], [CLIP_ROOM, window / 2, top])
  const core = makeBox([-CORE_HALF, -window / 2 - 1, -1], [CORE_HALF, window / 2 + 1, CORE_TOP])
  return toSpot(room.cut(core), spot)
}

/**
 * The clip as it prints, standing on an end: its section on the bed, across the seam along x and
 * up along y, its length up.
 */
export const plateClip = (): Shape3D => {
  const foot = BASEPLATE_UPPER + BASEPLATE_LOWER
  const straight = BASEPLATE_CLEARANCE + BASEPLATE_LOWER
  const shoulder = straight + BASEPLATE_STRAIGHT
  const mouth = CORE_HALF + CLIP_PLAY
  const groove = CORE_TOP + CLIP_PLAY
  const right: Point[] = [
    [mouth + CLIP_MOUTH, 0],
    [foot, 0],
    [foot, BASEPLATE_CLEARANCE],
    [BASEPLATE_UPPER, straight],
    [BASEPLATE_UPPER, shoulder],
    [CLIP_TOP_CUT, PLATE_HEIGHT - CLIP_TOP_CUT],
  ]
  const left = right.toReversed().map(([u, v]): Point => [-u, v])
  const inside: Point[] = [
    [-mouth, CLIP_MOUTH],
    [-mouth, groove],
    [mouth, groove],
    [mouth, CLIP_MOUTH],
  ]
  const section = polygon([...right, ...left, ...inside])
  return section.sketchOnPlane('XY', 0).extrude(CLIP_LENGTH) as Shape3D
}

/** The clip pressed on at its spot. */
export const clipInPlace = (spot: ClipSpot): Shape3D => {
  const lying = plateClip().rotate(90, [0, 0, 0], [1, 0, 0])
  return toSpot(lying.translate([0, CLIP_LENGTH / 2, 0]), spot)
}

export type PlatePiece = {
  /** Its column as a letter from the left, its row as a number from the front: A1, B1, A2. */
  name: string
  column: number
  row: number
  /** In place in the whole plate. */
  shape: Shape3D
}

const bounds = (sizes: number[], start: number, pitch: number, extent: number) => {
  const cuts = cutsOf(sizes, start, pitch)
  const edges = [-extent / 2 - SPRING_REACH - 1, ...cuts, extent / 2 + SPRING_REACH + 1]
  return sizes.map((_, index) => [edges[index], edges[index + 1]] as const)
}

/**
 * The plate cut into its pieces. Each piece is the plate within its own span, less the room under
 * the clips on its seams.
 */
export const platePieces = (layout: PlateLayout): PlatePiece[] => {
  const kit = kitOf(layout)
  const start = gridStart(layout)
  const spans = {
    x: bounds(layout.columns, start.x, layout.pitch, layout.width),
    y: bounds(layout.rows, start.y, layout.pitch, layout.depth),
  }
  const areaAt = (column: number, row: number): Area => {
    const [x0, x1] = spans.x[column]
    const [y0, y1] = spans.y[row]
    return { x0, y0, x1, y1 }
  }

  const rooms = clipSpots(layout).map((spot) => {
    const shape = clipRoomOf(spot)
    return { shape, area: areaOf(shape) }
  })

  const pieces: PlatePiece[] = []
  spans.y.forEach((_, row) => {
    spans.x.forEach((_, column) => {
      const area = areaAt(column, row)
      const border = kit.borderIn(area, [])
      const shape = glued(kit.cellsIn(area, rooms), border === null ? [] : [border])
      const name = `${String.fromCharCode(65 + column)}${row + 1}`
      pieces.push({ name, column, row, shape })
    })
  })

  return pieces
}
