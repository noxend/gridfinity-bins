import { BASEPLATE_RADIUS } from './standard.ts'

/**
 * Where a baseplate's cells and cuts go, without its geometry, so the page can say what a
 * space gives before anything is built. The plate is centred on the origin.
 */

/**
 * A side up to a metre and an area up to 700 x 700: at 42 mm such a build, 3MF included, takes
 * 60 s on an M1 Max.
 */
export const PLATE_SIDE = 1000
export const PLATE_AREA = 490_000
/** The standard baseplate's outer corner. */
export const PLATE_RADIUS = BASEPLATE_RADIUS
/** Sizes and radii are set in half millimetres. */
export const PLATE_STEP = 0.5
/** An open border keeps a rim round the plate and a wall along the grid this thick. */
export const RIM = 1.2
export const GRID_WALL = 1.2
/** A border opening narrower than this stays solid. */
const MIN_OPENING = 3

/** Whether a border this wide is opened, or narrow enough to stay solid. */
export const isOpenBorder = (border: number): boolean => {
  return border - GRID_WALL - RIM >= MIN_OPENING
}

/** The rib on each grid line through an open border. */
const BORDER_RIB = 2

/** With springs, the plate's body is this much inside the space on every side. */
export const SPRING_CLEAR = 0.5
/** How far a spring's free end leans out past the plate's body. */
export const SPRING_REACH = 1.25

export type PlateSpace = {
  /** The plate's outside, in mm; with springs, the inside of the space it presses against. */
  width: number
  depth: number
  pitch: number
  /** The radius of the plate's outer corners. */
  radius: number
  /** Springs along the open borders, which press the plate against the space's walls. */
  springs?: boolean
}

/** Its width and depth are the plate's body: with springs, SPRING_CLEAR in from the space. */
export type PlateLayout = PlateSpace & {
  nx: number
  ny: number
  /** The border on each side, beyond the whole cells. */
  border: { x: number; y: number }
  /** Cells in each piece, from the left and from the front. */
  columns: number[]
  rows: number[]
}

/** The largest outer radius that leaves a wall round the corner socket, for this border. */
const maxRadiusOf = (border: number): number => {
  const root2 = Math.SQRT2
  return BASEPLATE_RADIUS + (border * root2) / (root2 - 1)
}

/**
 * Cells per piece along one side: the fewest pieces within the bed as even as can be, the smaller
 * ones at the ends, which also carry `edge`: the border and the springs' reach.
 */
const splitCells = (cells: number, pitch: number, edge: number, bed: number): number[] => {
  for (let count = 1; count <= cells; count++) {
    const small = Math.floor(cells / count)
    const larger = cells % count
    const middle = (count - 1) / 2
    const byCentre = [...Array(count).keys()].sort((a, b) => {
      return Math.abs(a - middle) - Math.abs(b - middle)
    })
    const sizes = Array.from({ length: count }, () => small)
    for (const index of byCentre.slice(0, larger)) {
      sizes[index] = small + 1
    }
    const widths = sizes.map((size, index) => {
      const ends = (index === 0 ? 1 : 0) + (index === count - 1 ? 1 : 0)
      return size * pitch + ends * edge
    })
    if (widths.every((width) => width <= bed)) {
      return sizes
    }
  }
  throw new RangeError(`one cell and its border are wider than the ${bed} mm bed`)
}

export const plateLayout = (space: PlateSpace, bed: number): PlateLayout => {
  const clear = space.springs === true ? SPRING_CLEAR : 0
  const reach = space.springs === true ? SPRING_REACH : 0
  const width = space.width - 2 * clear
  const depth = space.depth - 2 * clear
  const nx = Math.floor(width / space.pitch)
  const ny = Math.floor(depth / space.pitch)
  if (nx < 1 || ny < 1) {
    throw new RangeError(`the space holds no whole ${space.pitch} mm cell`)
  }

  const border = {
    x: (width - nx * space.pitch) / 2,
    y: (depth - ny * space.pitch) / 2,
  }
  return {
    ...space,
    width,
    depth,
    nx,
    ny,
    border,
    columns: splitCells(nx, space.pitch, border.x + reach, bed),
    rows: splitCells(ny, space.pitch, border.y + reach, bed),
  }
}

/**
 * The roundest outer corner on the step: it leaves a wall round the corner sockets, and a
 * straight edge between the corners, without which the outline cannot be drawn.
 */
export const radiusLimitOf = (layout: PlateLayout): number => {
  const { border } = layout
  const clear = maxRadiusOf(Math.min(border.x, border.y))
  const edge = Math.min(layout.width, layout.depth) / 2 - PLATE_STEP
  return Math.floor(Math.min(clear, edge) / PLATE_STEP) * PLATE_STEP
}

/** Where each cell line runs, from the left (x) or the front (y): the grid's own lines. */
export const gridStart = (layout: PlateLayout) => {
  return {
    x: -layout.width / 2 + layout.border.x,
    y: -layout.depth / 2 + layout.border.y,
  }
}

/** The cell lines the cuts run on, counted from the grid's start. */
const cutLines = (sizes: number[]): number[] => {
  const lines: number[] = []
  let cells = 0
  for (const size of sizes.slice(0, -1)) {
    cells += size
    lines.push(cells)
  }
  return lines
}

/** The cut lines between pieces, as coordinates. */
export const cutsOf = (sizes: number[], start: number, pitch: number): number[] => {
  return cutLines(sizes).map((line) => start + line * pitch)
}

/** A span across one axis, from low to high. */
export type Span = [number, number]

/** The ribs on the grid lines from `from`, each the span it takes across its line. */
export const ribsOf = (from: number, cells: number, pitch: number): Span[] => {
  return Array.from({ length: cells + 1 }, (_, index) => {
    const at = from + index * pitch
    return [at - BORDER_RIB / 2, at + BORDER_RIB / 2]
  })
}

/** The spans between neighbouring ribs. */
export const gapsOf = (ribs: Span[]): Span[] => {
  const gaps: Span[] = []
  for (let index = 0; index + 1 < ribs.length; index++) {
    gaps.push([ribs[index][1], ribs[index + 1][0]])
  }

  return gaps
}

/**
 * The gaps between two ribs that take a spring in place of their rim: with springs, on an open
 * border, where the outline is straight, not yet turning into a corner's round. Front and back
 * gaps run along x, the sides' along y.
 */
export const springGaps = (layout: PlateLayout): { front: Span[]; side: Span[] } => {
  if (layout.springs !== true) {
    return { front: [], side: [] }
  }

  const start = gridStart(layout)
  const straightWithin = (half: number) => {
    return (gap: Span) => gap[0] >= -half - 1e-6 && gap[1] <= half + 1e-6
  }
  const front = gapsOf(ribsOf(start.x, layout.nx, layout.pitch))
  const side = gapsOf(ribsOf(start.y, layout.ny, layout.pitch))
  const isFrontOpen = isOpenBorder(layout.border.y)
  const isSideOpen = isOpenBorder(layout.border.x)
  return {
    front: isFrontOpen ? front.filter(straightWithin(layout.width / 2 - layout.radius)) : [],
    side: isSideOpen ? side.filter(straightWithin(layout.depth / 2 - layout.radius)) : [],
  }
}
