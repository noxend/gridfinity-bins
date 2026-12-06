import {
  FLOOR_TOP,
  LABEL_DEPTH,
  POCKET_FLOOR,
  scoopRadiusOf,
  TONGUE_INSET,
  tongueTopOf,
} from '../src/design.ts'
import { CLEARANCE, GRID, OUTER_RADIUS, UNIT } from '../src/standard.ts'

/** Room left over the object, for a measurement a little short. */
export const PLAY = 1

/** An object's outside size in millimetres, as measured. */
export type ObjectSize = {
  width: number
  depth: number
  height: number
}

/** The options that take room inside, as BinOptions names them. */
export type FitOptions = {
  label?: boolean
  scoop?: boolean
}

/** The smallest bin that holds the object; turned when its depth runs along the bin's width. */
export type BinFit = {
  nx: number
  ny: number
  units: number
  isTurned: boolean
}

// Rounding up a quotient that is whole on paper but a hair over in floating point.
const SLACK = 1e-9

/** n cells make an outline n * pitch - CLEARANCE long. */
const cellsFor = (length: number, pitch: number): number => {
  return Math.ceil((length + CLEARANCE) / pitch - SLACK)
}

/**
 * The object stands on the floor and stays under the lid's plate, which also keeps it clear of
 * a bin stacked on top: that one's feet come down no lower than the plate.
 */
const unitsFor = (height: number): number => {
  const tongueUnderUnits = tongueTopOf(0)
  const needed = FLOOR_TOP + height + PLAY - tongueUnderUnits
  return Math.max(2, Math.ceil(needed / UNIT - SLACK))
}

/**
 * How far in from the outline the object can start at the front, and at the back. The scoop
 * rises from the feet's floor, so where the object stands it is already this far up its round.
 */
const frontGap = (options: FitOptions, units: number): number => {
  if (!options.scoop) {
    return TONGUE_INSET
  }
  const r = scoopRadiusOf(units)
  const up = FLOOR_TOP - POCKET_FLOOR
  const back = Math.sqrt(r * r - (r - up) * (r - up))
  return TONGUE_INSET + r - back
}

const backGap = (options: FitOptions): number => {
  return options.label ? TONGUE_INSET + LABEL_DEPTH : TONGUE_INSET
}

/** The room's corner where the tongue runs round it. */
const ROOM_CORNER = OUTER_RADIUS - TONGUE_INSET

/**
 * How much further from the end wall an object's corner has to be, `beside` in from the tongue
 * at its side, to clear the room's rounded corner.
 */
const cornerDepth = (beside: number): number => {
  if (beside >= ROOM_CORNER) {
    return 0
  }

  // An object wider than the room meets the side walls whatever the depth.
  if (beside <= 0) {
    return ROOM_CORNER
  }

  const across = ROOM_CORNER - beside

  return ROOM_CORNER - Math.sqrt(ROOM_CORNER ** 2 - across ** 2)
}

/**
 * How far in from the outline the object starts at the front and ends at the back, `beside`
 * in from the tongue at its sides.
 */
export const endGaps = (options: FitOptions, units: number, beside: number) => {
  const corner = TONGUE_INSET + cornerDepth(beside)

  return {
    front: Math.max(frontGap(options, units), corner),
    back: Math.max(backGap(options), corner),
  }
}

/** What bounds the fit: the most cells either way, and the grid's pitch. */
export type FitLimits = {
  maxCells?: number
  pitch?: number
}

/** The bin has no divider slots: the object, longer than a cell, would stand across them. */
const fitAt = (
  across: number,
  along: number,
  units: number,
  options: FitOptions,
  pitch: number,
) => {
  const nx = cellsFor(across + 2 * TONGUE_INSET, pitch)
  const outline = nx * pitch - CLEARANCE
  const beside = (outline - across) / 2 - TONGUE_INSET
  const ends = endGaps(options, units, beside)

  return {
    nx,
    ny: cellsFor(along + ends.front + ends.back, pitch),
  }
}

/**
 * The bin that takes the object behind the scoop and in front of the label shelf when they are
 * on, under the lid. Of the object as measured and turned, the one with fewer cells, among those
 * no wider or deeper than maxCells when either is.
 */
export const fitFor = (
  object: ObjectSize,
  options: FitOptions = {},
  limits: FitLimits = {},
): BinFit => {
  const maxCells = limits.maxCells ?? Infinity
  const pitch = limits.pitch ?? GRID
  const units = unitsFor(object.height)
  const asMeasured: BinFit = {
    ...fitAt(object.width, object.depth, units, options, pitch),
    units,
    isTurned: false,
  }
  const turned: BinFit = {
    ...fitAt(object.depth, object.width, units, options, pitch),
    units,
    isTurned: true,
  }
  const both = [asMeasured, turned]
  const inLimit = both.filter((fit) => fit.nx <= maxCells && fit.ny <= maxCells)
  const choices = inLimit.length > 0 ? inLimit : both
  const cells = (fit: BinFit) => fit.nx * fit.ny
  return choices.reduce((best, fit) => (cells(fit) < cells(best) ? fit : best))
}
