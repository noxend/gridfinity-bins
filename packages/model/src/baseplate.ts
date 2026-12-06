import { makeBox, makeCompound } from 'replicad'
import type { Shape3D } from 'replicad'
import { loftLevels, OVERRUN, roundedRect } from './shape.ts'
import type { Level } from './shape.ts'
import { capPlaces, cutsOf, gridStart, plateLayout } from './plate-layout.ts'
import type { CapSide, PlateLayout } from './plate-layout.ts'
import { BASEPLATE_CLEARANCE, BASEPLATE_HEIGHT, BASEPLATE_LOWER } from './standard.ts'
import { BASEPLATE_RADIUS, BASEPLATE_STRAIGHT, BASEPLATE_UPPER } from './standard.ts'

/**
 * A baseplate for a space of any size: an open frame of whole cells, an even border round it.
 * One too large for the bed is cut on cell lines into pieces. Round every grid intersection on a
 * seam the ribs are thinned to a narrow core, and a cap pressed on over the cores from above
 * joins the pieces and brings the ribs back to their full shape. The plate is centred on the
 * origin, its bottom at z 0.
 */

export const PLATE_HEIGHT = BASEPLATE_HEIGHT

/** The square round an intersection, either way from it, where the ribs are thinned. */
const CAP_REACH = 12
/** The core left of each rib under a cap, centred on its grid line. */
const CORE_WIDTH = 2
const CORE_HEIGHT = 2.6
/** The cap's slot is the core this much larger all round, and the cap this much shorter. */
const CAP_PLAY = 0.15
/** The thinnest border left standing between a cap's square and the plate's edge. */
const MIN_WALL = 1.2

/** How far a square reaches from its intersection towards each side. */
type Reach = { left: number; right: number; front: number; back: number }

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

/**
 * How far a square at the grid's edge reaches out over a border this wide: CAP_REACH, or past
 * the plate's edge where CAP_REACH would leave a strip of border thinner than MIN_WALL.
 */
const outwardOf = (border: number): number => {
  const strip = border - CAP_REACH
  if (strip >= 0 && strip < MIN_WALL) {
    return border + 1
  }
  return CAP_REACH
}

/** The square's reach at a place: CAP_REACH, and out over the border at the grid's edge. */
const reachOf = (side: CapSide, border: { x: number; y: number }): Reach => {
  const reach = { left: CAP_REACH, right: CAP_REACH, front: CAP_REACH, back: CAP_REACH }
  if (side === 'inner') {
    return reach
  }
  const across = side === 'front' || side === 'back' ? border.y : border.x
  return { ...reach, [side]: outwardOf(across) }
}

const area = (x: number, y: number, reach: Reach): Shape3D => {
  const low: [number, number, number] = [x - reach.left, y - reach.front, -1]
  const high: [number, number, number] = [x + reach.right, y + reach.back, PLATE_HEIGHT + 1]
  return makeBox(low, high)
}

/** A cross of bars along both grid lines through x, y, out past the square's edge. */
const bars = (x: number, y: number, width: number, height: number): Shape3D => {
  const long = CAP_REACH * 2
  const along = makeBox([x - long, y - width / 2, -1], [x + long, y + width / 2, height])
  const across = makeBox([x - width / 2, y - long, -1], [x + width / 2, y + long, height])
  return along.fuse(across)
}

/** What the plate loses round x, y: the square, but for the cores. */
const thinning = (x: number, y: number, reach: Reach): Shape3D => {
  return area(x, y, reach).cut(bars(x, y, CORE_WIDTH, CORE_HEIGHT))
}

/**
 * The plate within the square round x, y, less the play all round the cores and at the ends
 * that meet the frame.
 */
const capAt = (plate: Shape3D, x: number, y: number, reach: Reach): Shape3D => {
  const width = CORE_WIDTH + 2 * CAP_PLAY
  const slot = bars(x, y, width, CORE_HEIGHT + CAP_PLAY)
  const shorter = (value: number) => {
    return value === CAP_REACH ? value - CAP_PLAY : value
  }
  const within = area(x, y, {
    left: shorter(reach.left),
    right: shorter(reach.right),
    front: shorter(reach.front),
    back: shorter(reach.back),
  })
  return plate.clone().intersect(within).cut(slot)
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
  // One cut by all the sockets together, as the lid's frame does.
  return (block as Shape3D).cut(makeCompound(sockets) as Shape3D)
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

/** The plate cut into its pieces, the ribs thinned for the caps. */
export const platePieces = (layout: PlateLayout): PlatePiece[] => {
  let whole = baseplate(layout)
  const thinned = capPlaces(layout).map((place) => {
    return thinning(place.x, place.y, reachOf(place.side, layout.border))
  })
  if (thinned.length > 0) {
    whole = whole.cut(makeCompound(thinned) as Shape3D)
  }
  const start = gridStart(layout)
  const spans = {
    x: bounds(layout.columns, start.x, layout.pitch, layout.width),
    y: bounds(layout.rows, start.y, layout.pitch, layout.depth),
  }
  const pieces: PlatePiece[] = []
  spans.y.forEach(([y0, y1], row) => {
    spans.x.forEach(([x0, x1], column) => {
      const box = makeBox([x0, y0, -1], [x1, y1, PLATE_HEIGHT + 1])
      const shape = whole.clone().intersect(box)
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

export type PlateCap = {
  /** `inner`, or the grid edge it stands on, the border behind it, turned to the front. */
  side: 'inner' | 'front' | 'left'
  count: number
  /** As printed, the way it sits: on its bottom at z 0, centred on the origin. */
  shape: Shape3D
}

/** The kind of cap each place takes: front and back are alike, and left and right. */
const KINDS: Record<CapSide, PlateCap['side']> = {
  inner: 'inner',
  front: 'front',
  back: 'front',
  left: 'left',
  right: 'left',
}

/**
 * The caps the plate takes, each kind once with its count. A cap is the frame it stands in for,
 * taken from an uncut plate of two by two cells with the same pitch and border. A left cap is
 * turned to stand like a front one, and is one when the border is the same within the square.
 */
export const plateCaps = (layout: PlateLayout): PlateCap[] => {
  const { pitch, border } = layout
  // A cap's border runs to its square's end, CAP_PLAY short of a reach that stops within the plate.
  const capBorder = (across: number) => {
    return Math.min(across, outwardOf(across) - CAP_PLAY)
  }
  const isEven = capBorder(border.x) === capBorder(border.y)
  const counts = new Map<PlateCap['side'], number>()
  for (const place of capPlaces(layout)) {
    const kind = KINDS[place.side]
    const side = kind === 'left' && isEven ? 'front' : kind
    counts.set(side, (counts.get(side) ?? 0) + 1)
  }
  if (counts.size === 0) {
    return []
  }
  const space = {
    width: 2 * pitch + 2 * border.x,
    depth: 2 * pitch + 2 * border.y,
    pitch,
    radius: 0,
  }
  const sample = baseplate(plateLayout(space, Infinity))
  const at = {
    inner: { x: 0, y: 0 },
    front: { x: 0, y: -pitch },
    left: { x: -pitch, y: 0 },
  }
  return [...counts].map(([side, count]) => {
    const { x, y } = at[side]
    const reach = reachOf(side, border)
    const centred = capAt(sample, x, y, reach).translate([-x, -y, 0])
    const shape = side === 'left' ? centred.rotate(90, [0, 0, 0], [0, 0, 1]) : centred
    return { side, count, shape }
  })
}
