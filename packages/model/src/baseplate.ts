import { draw, makeBox, makeCompound, makeCylinder } from 'replicad'
import type { Shape3D, Sketch } from 'replicad'
import { fuseGlued, loftLevels, OVERRUN, roundedRect } from './shape.ts'
import type { Level } from './shape.ts'
import { cutsOf, gridStart, TAB_REACH } from './plate-layout.ts'
import type { PlateLayout } from './plate-layout.ts'
import { BASEPLATE_CLEARANCE, BASEPLATE_HEIGHT, BASEPLATE_LOWER } from './standard.ts'
import { BASEPLATE_RADIUS, BASEPLATE_STRAIGHT, BASEPLATE_UPPER } from './standard.ts'

/**
 * A baseplate for a space of any size: an open frame of whole cells, an even border round it. A
 * border wide enough is opened to a rim, a wall along the grid and a rib on each grid line. One
 * too large for the bed is cut on cell lines into pieces joined by jigsaw tabs. A tab is a flat
 * outline stood straight up, a trapezoid cut flat below the plate's top or, where a band at the
 * grid's edge is too narrow for it, a round one trimmed by the plate. Its pocket goes through the
 * plate, so no face of either points down. The plate is centred on the origin, its bottom at z 0.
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

/** The tab: a trapezoid this wide at its seam and at its far end, its sides at 30 degrees. */
const TAB_ROOT = 1.6
const TAB_END = 3.2
const TAB_SLOPE = Math.tan(Math.PI / 6)
const TRAPEZOID_REACH = (TAB_END - TAB_ROOT) / 2 / TAB_SLOPE
/** Off the tab's two outer corners, which the pocket's corners print rounded. */
const TAB_CORNER_CUT = 0.3
/** The pocket is the tab this much larger on every side, chosen from coupons at 0.18 and 0.22. */
const PLAY = 0.22
/** The pocket's half width at its far end, its widest. */
const POCKET_HALF =
  TAB_ROOT / 2 + PLAY * Math.hypot(1, TAB_SLOPE) + TAB_SLOPE * (TRAPEZOID_REACH + PLAY)
/**
 * The round tab, for a grid-edge joint whose band is too narrow for the trapezoid's pocket: a
 * neck from the seam, then a round head reaching TAB_REACH past the seam. Its pocket is
 * ROUND_PLAY larger all round; more would break through the plate's outside with no border.
 */
const NECK_WIDTH = 1.6
const HEAD_RADIUS = 1.2
const HEAD_AT = TAB_REACH - HEAD_RADIUS
const ROUND_PLAY = 0.14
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

/** A rectangle on the plate, from its low corner to its high one. */
type Area = { x0: number; y0: number; x1: number; y1: number }

const overlaps = (a: Area, b: Area): boolean => {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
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

  /** The border within `area`, cut by the holes that reach it; null where it has none. */
  const borderIn = (area: Area, holes: Placed[]): Shape3D | null => {
    const hasSide = layout.border.x > 1e-6 && (area.x0 < grid.x0 || area.x1 > grid.x1)
    const hasEnd = layout.border.y > 1e-6 && (area.y0 < grid.y0 || area.y1 > grid.y1)
    if (!hasSide && !hasEnd) {
      return null
    }

    const plain = block.clone().intersect(boxOf(area)).cut(boxOf(grid))
    const border = cutNear(plain, area, openings)
    return cutNear(border, areaOf(border), holes)
  }

  /** The plate within a small outline, such as a tab's, built from the plain block. */
  const plateWithin = (outline: Shape3D): Shape3D => {
    const area = areaOf(outline)
    const plate = block.clone().intersect(outline)
    const holes = [
      ...openings.filter((opening) => overlaps(opening.area, area)),
      ...centres
        .filter((centre) => overlaps(cellAreaOf(centre), area))
        .map((centre) => {
          const shape = hollow.clone().translate([centre.x, centre.y, 0])
          return { shape, area: cellAreaOf(centre) }
        }),
    ]

    return cutNear(plate, area, holes)
  }

  return { cellsIn, borderIn, plateWithin }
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
 * can be cut together; with the sides open too, the front and back ones run out into the corners.
 * A box that reaches into a corner is trimmed to the rim's round there.
 */
const borderOpenings = (layout: PlateLayout): Shape3D[] => {
  const { border, width, depth, pitch } = layout
  const isSideOpen = isOpen(border.x)
  const isFrontOpen = isOpen(border.y)
  if (!isSideOpen && !isFrontOpen) {
    return []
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
      // On a corner round enough, the rim's round leaves nothing of the box.
      const trimmed = box.intersect(inner.clone())
      if (trimmed.solids.length > 0) {
        boxes.push(trimmed)
      }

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

  return boxes
}

/** Where a tab sits along a seam, and whether it is the round one. */
type Stop = { along: number; round: boolean }

/** A tab across a seam: at `at` across it, centred at `along` on it. */
type Joint = Stop & { across: 'x' | 'y'; at: number }

type Point = [number, number]

/**
 * An outline given across the seam (u, from the seam towards the female piece) and along it (v),
 * stood up through the plate's height and past it. Across x it points to +x, across y to +y, so
 * the piece on the left or in front carries the tab.
 */
const upright = (joint: Joint, points: Point[]): Shape3D => {
  const placed = points.map(([u, v]): Point => {
    if (joint.across === 'x') {
      return [joint.at + u, joint.along + v]
    }

    return [joint.along + v, joint.at + u]
  })

  const [first, ...rest] = placed
  let pen = draw(first)
  for (const point of rest) {
    pen = pen.lineTo(point)
  }

  const sketch = pen.close().sketchOnPlane('XY', -1) as Sketch

  return sketch.extrude(PLATE_HEIGHT + 2) as Shape3D
}

/** The tab's half width at `u` past its seam. */
const tabHalf = (u: number): number => {
  return TAB_ROOT / 2 + TAB_SLOPE * u
}

/** The round tab grown by `grow` all round, placed as `upright` places an outline. */
const roundTabOf = (joint: Joint, grow: number): Shape3D => {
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

const tabOf = (joint: Joint): Shape3D => {
  if (joint.round) {
    return roundTabOf(joint, 0)
  }

  const back = -1
  const cutAt = TRAPEZOID_REACH - TAB_CORNER_CUT
  const end = tabHalf(TRAPEZOID_REACH) - TAB_CORNER_CUT

  return upright(joint, [
    [back, -tabHalf(back)],
    [cutAt, -tabHalf(cutAt)],
    [TRAPEZOID_REACH, -end],
    [TRAPEZOID_REACH, end],
    [cutAt, tabHalf(cutAt)],
    [back, tabHalf(back)],
  ])
}

/** The tab with every side moved out by its play, the trapezoid's corners sharp. */
const pocketOf = (joint: Joint): Shape3D => {
  if (joint.round) {
    return roundTabOf(joint, ROUND_PLAY)
  }

  const half = (u: number) => {
    return tabHalf(u) + PLAY * Math.hypot(1, TAB_SLOPE)
  }
  const back = -1 - PLAY
  const front = TRAPEZOID_REACH + PLAY

  return upright(joint, [
    [back, -half(back)],
    [front, -half(front)],
    [front, half(front)],
    [back, half(back)],
  ])
}

/**
 * The plate within a tab's outline, cut flat at the lowest point of its top, so the tab keeps no
 * sliver of the socket slope it reaches into. The top is every face that is neither upright nor
 * the bottom: the plate has no face pointing down but its bottom. Upright is told by the
 * normal's tilt, not by the sign of the area seen from above, which the mesh's 32-bit vertices
 * leave as noise on an upright face.
 */
const flatTop = (tab: Shape3D): Shape3D => {
  const { vertices, triangles } = tab.mesh({ tolerance: 0.01, angularTolerance: 0.1 })
  let lowest = PLATE_HEIGHT
  for (let index = 0; index < triangles.length; index += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => {
      const start = triangles[index + corner] * 3
      return [vertices[start], vertices[start + 1], vertices[start + 2]]
    })
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const tilt = Math.abs(normal[2]) / Math.hypot(...normal)
    const isBottom = Math.max(a[2], b[2], c[2]) < 1e-6
    if (tilt > 0.01 && !isBottom) {
      lowest = Math.min(lowest, a[2], b[2], c[2])
    }
  }

  const [low, high] = tab.boundingBox.bounds
  const below = makeBox([low[0] - 1, low[1] - 1, -1], [high[0] + 1, high[1] + 1, lowest])
  return tab.intersect(below)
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
  return (border + HALF_RIB - 2 * POCKET_HALF) / 2 >= MIN_POCKET_WALL
}

/**
 * Where the tabs sit along the seams that run along `axis`, for each stretch between two pieces: at
 * each grid line within the stretch, and at an end of the seam either in the middle of an open
 * border, on the seam bar, or at the grid's edge. A grid-edge tab that would leave its pocket too
 * thin a wall, under a closed border narrower than 2.01, is left out, unless its stretch would
 * then have none, as on a stretch one cell long. Its tab there is the round one, its pocket
 * narrower: the outer wall is thinner than a line, down to 0.085 with no border, so the pocket
 * shows on the outside, and the pieces still lock.
 */
const alongSeam = (layout: PlateLayout, axis: 'x' | 'y'): Stop[] => {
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
  const alongs: Stop[] = []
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

    for (const along of lines) {
      alongs.push({ along, round: false })
    }

    if (keepsEdge || lines.length === 0) {
      for (const along of ends) {
        alongs.push({ along, round: !keepsEdge })
      }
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
    for (const stop of alongY) {
      joints.push({ ...stop, across: 'x', at })
    }
  }

  const alongX = alongSeam(layout, 'x')
  for (const at of yCuts) {
    for (const stop of alongX) {
      joints.push({ ...stop, across: 'y', at })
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
 * The plate cut into its pieces. Each piece is the plate within its own span, with its tabs, less
 * the pockets for its neighbours' tabs. A tab is the plate within the tab's outline on the far side
 * of the seam, cut flat below where the neighbour's socket slope begins.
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

  const tabs = new Map<string, Shape3D[]>()
  const pockets = new Map<string, Placed[]>()
  const add = <T>(map: Map<string, T[]>, column: number, row: number, item: T) => {
    const key = `${column},${row}`
    map.set(key, [...(map.get(key) ?? []), item])
  }

  for (const joint of jointsOf(layout)) {
    // The male piece is the one just before the seam.
    const before = joint.at - 0.5
    const isX = joint.across === 'x'
    const column = indexAt(spans.x, isX ? before : joint.along)
    const row = indexAt(spans.y, isX ? joint.along : before)
    const female = isX ? { column: column + 1, row } : { column, row: row + 1 }
    const outline = tabOf(joint).intersect(boxOf(areaAt(female.column, female.row)))
    // The round tab sits in a band that slopes to nothing at the top: cut flat, nothing of it
    // is left, so it keeps the plate's shape.
    const tab = kit.plateWithin(outline)
    add(tabs, column, row, joint.round ? tab : flatTop(tab))
    const pocket = pocketOf(joint)
    add(pockets, female.column, female.row, { shape: pocket, area: areaOf(pocket) })
  }

  const pieces: PlatePiece[] = []
  spans.y.forEach((_, row) => {
    spans.x.forEach((_, column) => {
      const key = `${column},${row}`
      const area = areaAt(column, row)
      const holes = pockets.get(key) ?? []
      const border = kit.borderIn(area, holes)
      const others = [...(border === null ? [] : [border]), ...(tabs.get(key) ?? [])]
      const shape = glued(kit.cellsIn(area, holes), others)
      const name = `${String.fromCharCode(65 + column)}${row + 1}`
      pieces.push({ name, column, row, shape })
    })
  })

  return pieces
}
