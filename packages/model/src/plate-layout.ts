import { BASEPLATE_RADIUS } from './standard.ts'

/**
 * Where a baseplate's cells, cuts and caps go, without its geometry, so the page can say what a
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

export type PlateSpace = {
  /** The plate's outside, in mm. */
  width: number
  depth: number
  pitch: number
  /** The radius of the plate's outer corners. */
  radius: number
}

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
 * Cells per piece along one side: the fewest pieces within the bed, as even as can be, the
 * smaller ones at the ends, which also carry the border.
 */
const splitCells = (cells: number, pitch: number, border: number, bed: number): number[] => {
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
      return size * pitch + ends * border
    })
    if (widths.every((width) => width <= bed)) {
      return sizes
    }
  }
  throw new RangeError(`one cell and its border are wider than the ${bed} mm bed`)
}

export const plateLayout = (space: PlateSpace, bed: number): PlateLayout => {
  const nx = Math.floor(space.width / space.pitch)
  const ny = Math.floor(space.depth / space.pitch)
  if (nx < 1 || ny < 1) {
    throw new RangeError(`the space holds no whole ${space.pitch} mm cell`)
  }
  const border = {
    x: (space.width - nx * space.pitch) / 2,
    y: (space.depth - ny * space.pitch) / 2,
  }
  return {
    ...space,
    nx,
    ny,
    border,
    columns: splitCells(nx, space.pitch, border.x, bed),
    rows: splitCells(ny, space.pitch, border.y, bed),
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

/**
 * Where the caps go: one at every grid intersection a seam runs through, out to the grid's
 * edge. `side` names the edge of the grid one at the edge stands on.
 */
export type CapSide = 'inner' | 'front' | 'back' | 'left' | 'right'
export type CapPlace = { x: number; y: number; side: CapSide }

const sideOf = (ix: number, iy: number, layout: PlateLayout): CapSide => {
  if (iy === 0) {
    return 'front'
  }
  if (iy === layout.ny) {
    return 'back'
  }
  if (ix === 0) {
    return 'left'
  }
  if (ix === layout.nx) {
    return 'right'
  }
  return 'inner'
}

export const capPlaces = (layout: PlateLayout): CapPlace[] => {
  const start = gridStart(layout)
  const columns = cutLines(layout.columns)
  const rows = cutLines(layout.rows)
  const places: CapPlace[] = []
  for (let ix = 0; ix <= layout.nx; ix++) {
    for (let iy = 0; iy <= layout.ny; iy++) {
      if (columns.includes(ix) || rows.includes(iy)) {
        const x = start.x + ix * layout.pitch
        const y = start.y + iy * layout.pitch
        places.push({ x, y, side: sideOf(ix, iy, layout) })
      }
    }
  }
  return places
}

export const capCountOf = (layout: PlateLayout): number => {
  return capPlaces(layout).length
}
