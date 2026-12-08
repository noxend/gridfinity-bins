import { makeBox, makeCompound, makeCylinder } from 'replicad'
import type { Shape3D } from 'replicad'
import { fuseAll, loftLevels, OVERRUN, roundedRect } from './shape.ts'
import type { Level } from './shape.ts'
import { cutsOf, gridStart, TAB_REACH } from './plate-layout.ts'
import type { PlateLayout } from './plate-layout.ts'
import { BASEPLATE_CLEARANCE, BASEPLATE_HEIGHT, BASEPLATE_LOWER } from './standard.ts'
import { BASEPLATE_RADIUS, BASEPLATE_STRAIGHT, BASEPLATE_UPPER } from './standard.ts'

/**
 * A baseplate for a space of any size: an open frame of whole cells, an even border round it. A
 * border wide enough is opened to a rim, a wall along the grid and a rib on each grid line. One
 * too large for the bed is cut on cell lines into pieces joined by jigsaw tabs. A tab is a flat
 * outline stood straight up through the plate and trimmed by it, so no face of a tab or of its
 * pocket points down. The plate is centred on the origin, its bottom at z 0.
 */

export const PLATE_HEIGHT = BASEPLATE_HEIGHT

/** The open border: a rim round the plate, a wall along the grid, a rib on each grid line. */
const RIM = 1.2
const GRID_WALL = 1.2
const BORDER_RIB = 2
/** A border opening narrower than this stays solid. */
const MIN_OPENING = 3
/** The rib on a seam through an open border, widened to hold a tab and its pocket. */
const SEAM_BAR = 9

/** The tab: a neck from the seam, then a round head reaching TAB_REACH past the seam. */
const NECK_WIDTH = 1.6
const HEAD_RADIUS = 1.2
const HEAD_AT = TAB_REACH - HEAD_RADIUS
/** The pocket is the tab this much larger all round, as the printed 120 x 120 coupon fitted. */
const PLAY = 0.14
/** The half rib at the grid's edge, at its foot, from the grid line in. */
const HALF_RIB = BASEPLATE_UPPER + BASEPLATE_LOWER
/**
 * The thinnest wall a tab at the grid's edge may leave either side of its pocket: one line of the
 * 0.4 mm nozzle. Thinner walls were never printed; a print that shows one holds can lower it.
 */
const MIN_POCKET_WALL = 0.45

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

/** Whether a border this wide is opened, or narrow enough to stay solid. */
const isOpen = (border: number): boolean => {
  return border - GRID_WALL - RIM >= MIN_OPENING
}

const isOn = (line: number, cuts: number[]): boolean => {
  return cuts.some((cut) => Math.abs(cut - line) < 1e-6)
}

/** The whole plate, uncut. */
export const baseplate = (layout: PlateLayout): Shape3D => {
  const block = roundedRect(layout.width, layout.depth, layout.radius, 0).extrude(PLATE_HEIGHT)
  const start = gridStart(layout)
  const sockets: Shape3D[] = []
  for (let ix = 0; ix < layout.nx; ix++) {
    for (let iy = 0; iy < layout.ny; iy++) {
      const x = start.x + (ix + 0.5) * layout.pitch
      const y = start.y + (iy + 0.5) * layout.pitch
      sockets.push(socket(layout.pitch).translate([x, y, 0]))
    }
  }

  // The border is opened in the plain block, before the sockets make it heavy to cut.
  let plate = block as Shape3D
  const openings = borderOpenings(layout)
  if (openings !== null) {
    plate = plate.cut(openings)
  }

  // One cut by all the sockets together, as the lid's frame does.
  return plate.cut(makeCompound(sockets) as Shape3D)
}

/** A rib as the span it takes across its grid line. */
type Rib = [number, number]

/** The ribs on the grid lines from `from`, each the width of a bar where a seam runs. */
const ribsOf = (from: number, cells: number, pitch: number, cuts: number[]): Rib[] => {
  return Array.from({ length: cells + 1 }, (_, index) => {
    const at = from + index * pitch
    const half = (isOn(at, cuts) ? SEAM_BAR : BORDER_RIB) / 2
    return [at - half, at + half]
  })
}

/** The spans between ribs, and past the outer ribs out to `ends` when there are any. */
const gapsOf = (ribs: Rib[], ends: [number, number] | null): [number, number][] => {
  const gaps: [number, number][] = []
  for (let index = 0; index + 1 < ribs.length; index++) {
    gaps.push([ribs[index][1], ribs[index + 1][0]])
  }

  if (ends !== null) {
    gaps.unshift([ends[0], ribs[0][0]])
    gaps.push([ribs[ribs.length - 1][1], ends[1]])
  }

  return gaps
}

/**
 * What the border loses: all of it but the rim, the wall along the grid and the ribs, the rib on
 * a seam widened to a bar. The openings are boxes between the ribs, which never overlap, so they
 * need no fusing; the front and back ones run out into the corners when the sides are open too.
 * A box that reaches into a corner is trimmed to the rim's round there.
 */
const borderOpenings = (layout: PlateLayout): Shape3D | null => {
  const { border, width, depth, pitch } = layout
  const isSideOpen = isOpen(border.x)
  const isFrontOpen = isOpen(border.y)
  if (!isSideOpen && !isFrontOpen) {
    return null
  }

  const start = gridStart(layout)
  const end = { x: start.x + layout.nx * pitch, y: start.y + layout.ny * pitch }
  const rim = { x: width / 2 - RIM, y: depth / 2 - RIM }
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
      boxes.push(box.intersect(inner.clone()))
      return
    }

    boxes.push(box)
  }

  if (isFrontOpen) {
    const xCuts = cutsOf(layout.columns, start.x, pitch)
    const ribs = ribsOf(start.x, layout.nx, pitch, xCuts)
    const ends: [number, number] | null = isSideOpen ? [-rim.x, rim.x] : null
    for (const [x0, x1] of gapsOf(ribs, ends)) {
      open(x0, -rim.y, x1, start.y - GRID_WALL)
      open(x0, end.y + GRID_WALL, x1, rim.y)
    }
  }

  if (isSideOpen) {
    const yCuts = cutsOf(layout.rows, start.y, pitch)
    const ribs = ribsOf(start.y, layout.ny, pitch, yCuts)
    for (const [y0, y1] of gapsOf(ribs, null)) {
      open(-rim.x, y0, start.x - GRID_WALL, y1)
      open(end.x + GRID_WALL, y0, rim.x, y1)
    }
  }

  return makeCompound(boxes) as Shape3D
}

/** A tab across a seam: at `at` across it, centred at `along` on it. */
type Joint = { across: 'x' | 'y'; at: number; along: number }

/**
 * The tab of a joint grown by `grow` all round, through the plate's height and past it. Across x
 * it points to +x, across y to +y, so the piece on the left or in front carries it.
 */
const tabOf = (joint: Joint, grow: number): Shape3D => {
  const half = NECK_WIDTH / 2 + grow
  const bottom = -1
  const height = PLATE_HEIGHT + 2
  const neck = makeBox([-1, -half, bottom], [HEAD_AT, half, bottom + height])
  const head = makeCylinder(HEAD_RADIUS + grow, height, [HEAD_AT, 0, bottom])
  const tab = neck.fuse(head)
  if (joint.across === 'x') {
    return tab.translate([joint.at, joint.along, 0])
  }

  return tab.rotate(90, [0, 0, 0], [0, 0, 1]).translate([joint.along, joint.at, 0])
}

/**
 * How far in from the grid's edge a tab there is centred: in the middle of the band of solid
 * border outside the grid line and half rib inside it.
 */
const edgeShiftOf = (border: number): number => {
  return (HALF_RIB - border) / 2
}

/** Whether that band leaves the pocket a wall of at least MIN_POCKET_WALL either side. */
const holdsEdgeTab = (border: number): boolean => {
  const pocket = 2 * (HEAD_RADIUS + PLAY)
  return (border + HALF_RIB - pocket) / 2 >= MIN_POCKET_WALL
}

/**
 * Where the tabs sit along the seams that run along `axis`, for each stretch between two pieces: at
 * each grid line within the stretch, and at an end of the seam either in the middle of an open
 * border, on the seam bar, or at the grid's edge. A grid-edge tab that would leave its pocket too
 * thin a wall is left out, unless its stretch would then have none. That is a plate one cell deep
 * with a border under 0.73: the pocket's outer wall is thinner than a line, down to 0.085 with no
 * border, so the pocket shows on the outside, and the pieces still lock.
 */
const alongSeam = (layout: PlateLayout, axis: 'x' | 'y'): number[] => {
  const { pitch } = layout
  const start = gridStart(layout)[axis]
  const cells = axis === 'x' ? layout.nx : layout.ny
  const extent = axis === 'x' ? layout.width : layout.depth
  const border = layout.border[axis]
  const cuts = cutsOf(axis === 'x' ? layout.columns : layout.rows, start, pitch)
  const stops = [start, ...cuts, start + cells * pitch]
  const shift = edgeShiftOf(border)
  const middle = (start - GRID_WALL + (-extent / 2 + RIM)) / 2
  const keepsEdge = isOpen(border) || holdsEdgeTab(border)
  const alongs: number[] = []
  for (let index = 0; index + 1 < stops.length; index++) {
    const low = stops[index]
    const high = stops[index + 1]
    const lines: number[] = []
    const stretch = Math.round((high - low) / pitch)
    for (let step = 1; step < stretch; step++) {
      lines.push(low + step * pitch)
    }

    const ends: number[] = []
    if (index === 0) {
      ends.push(isOpen(border) ? middle : low + shift)
    }

    if (index === stops.length - 2) {
      ends.push(isOpen(border) ? -middle : high - shift)
    }

    alongs.push(...lines)
    if (keepsEdge || lines.length === 0) {
      alongs.push(...ends)
    }
  }

  return alongs
}

const jointsOf = (layout: PlateLayout): Joint[] => {
  const start = gridStart(layout)
  const xCuts = cutsOf(layout.columns, start.x, layout.pitch)
  const yCuts = cutsOf(layout.rows, start.y, layout.pitch)
  const joints: Joint[] = []
  const alongY = alongSeam(layout, 'y')
  for (const at of xCuts) {
    for (const along of alongY) {
      joints.push({ across: 'x', at, along })
    }
  }

  const alongX = alongSeam(layout, 'x')
  for (const at of yCuts) {
    for (const along of alongX) {
      joints.push({ across: 'y', at, along })
    }
  }

  return joints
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
  const edges = [-extent / 2 - 1, ...cuts, extent / 2 + 1]
  return sizes.map((_, index) => [edges[index], edges[index + 1]] as const)
}

const indexAt = (spans: (readonly [number, number])[], value: number): number => {
  return spans.findIndex(([low, high]) => value > low && value < high)
}

/**
 * The plate cut into its pieces. Each piece is the plate within its own span and its tabs'
 * outlines, less the pockets for its neighbours' tabs.
 */
export const platePieces = (layout: PlateLayout): PlatePiece[] => {
  const whole = baseplate(layout)
  const start = gridStart(layout)
  const spans = {
    x: bounds(layout.columns, start.x, layout.pitch, layout.width),
    y: bounds(layout.rows, start.y, layout.pitch, layout.depth),
  }
  const tabs = new Map<string, Shape3D[]>()
  const pockets = new Map<string, Shape3D[]>()
  const add = (map: Map<string, Shape3D[]>, column: number, row: number, shape: Shape3D) => {
    const key = `${column},${row}`
    map.set(key, [...(map.get(key) ?? []), shape])
  }

  for (const joint of jointsOf(layout)) {
    // The male piece is the one just before the seam.
    const before = joint.at - 0.5
    if (joint.across === 'x') {
      const column = indexAt(spans.x, before)
      const row = indexAt(spans.y, joint.along)
      add(tabs, column, row, tabOf(joint, 0))
      add(pockets, column + 1, row, tabOf(joint, PLAY))
    } else {
      const column = indexAt(spans.x, joint.along)
      const row = indexAt(spans.y, before)
      add(tabs, column, row, tabOf(joint, 0))
      add(pockets, column, row + 1, tabOf(joint, PLAY))
    }
  }

  const pieces: PlatePiece[] = []
  spans.y.forEach(([y0, y1], row) => {
    spans.x.forEach(([x0, x1], column) => {
      const key = `${column},${row}`
      const box = makeBox([x0, y0, -1], [x1, y1, PLATE_HEIGHT + 1])
      const region = fuseAll(box, tabs.get(key) ?? [])
      let shape = whole.clone().intersect(region)
      const [first, ...rest] = pockets.get(key) ?? []
      if (first !== undefined) {
        shape = shape.cut(fuseAll(first, rest))
      }

      const name = `${String.fromCharCode(65 + column)}${row + 1}`
      pieces.push({ name, column, row, shape })
    })
  })

  return pieces
}

/** Pieces in place, moved apart by `gap` at every seam, so the seams show. */
export const assembled = (pieces: PlatePiece[], gap: number): Shape3D => {
  const columns = Math.max(...pieces.map((piece) => piece.column)) + 1
  const rows = Math.max(...pieces.map((piece) => piece.row)) + 1
  const moved = pieces.map((piece) => {
    const x = (piece.column - (columns - 1) / 2) * gap
    const y = (piece.row - (rows - 1) / 2) * gap
    return piece.shape.clone().translate([x, y, 0])
  })

  return makeCompound(moved) as Shape3D
}
