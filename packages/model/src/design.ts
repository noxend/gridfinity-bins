import { CLEARANCE, FOOT_HEIGHT, GRID, LIP_HEIGHT, LIP_UPPER, UNIT } from './standard.ts'

/**
 * Our bin and lid. Heights run from the bin's bottom; insets from its outline. The corner posts
 * follow the Gridfinity stacking lip; the lid lies under them, on the tongues.
 */

/**
 * The cell sizes we build, in steps of 0.5 mm. Under GRID the recess, as wide on any grid,
 * leaves the corner posts too thin to carry a bin stacked on them.
 */
export const PITCH_RANGE = { low: GRID, high: 60, step: 0.5 }

/** A pitch in PITCH_RANGE and on its step. */
export const isPitch = (value: number): boolean => {
  const { low, high, step } = PITCH_RANGE
  const isOnStep = Number.isInteger(value / step)
  return isOnStep && value >= low && value <= high
}

/** As many cells as fit a bed this wide: n cells make n * pitch - CLEARANCE. */
export const cellsOnBed = (bed: number, pitch: number): number => {
  return Math.floor((bed + CLEARANCE) / pitch)
}

/**
 * The corner posts are the stacking lip's upper slope, cut flat RIM_FLAT wide at the top: two
 * 0.4 mm lines. A 2U bin stands 17.6 tall; every unit adds 7.
 */
export const RIM_FLAT = 0.8
const HEIGHT_OVER_UNITS = LIP_HEIGHT - RIM_FLAT

/**
 * A bin stacked on a bin of the same footprint has its bottom this far under the posts' top:
 * its feet lie on the slope, which would end LIP_HEIGHT over u * UNIT.
 */
export const STACK_SINK = HEIGHT_OVER_UNITS + FOOT_HEIGHT - LIP_HEIGHT

/** The lid's top is this far under a bin stacked on the posts: room for the grid frame. */
const LID_UNDER_STACKED = 0.9
/** The lid's plate: seven 0.2 mm layers. */
export const PLATE_THICKNESS = 1.4
/** The tongues the lid's plate lies on end this far under the top of the corner posts. */
const TONGUE_UNDER_TOP = STACK_SINK + LID_UNDER_STACKED + PLATE_THICKNESS

/**
 * Floor of the room: the ridge between the feet, five 0.2 mm layers over their top. Each foot is
 * hollow down to POCKET_FLOOR, seven layers.
 */
export const FLOOR_TOP = 5.75
export const POCKET_FLOOR = 1.4

/** The plain wall, the thick wall under the lid (the tongue) and the corner posts above it. */
export const WALL = 1.2
export const TONGUE_INSET = 2.6
export const POST_INSET = LIP_UPPER
/** The lid's flaps end this far under the tongue's top: 2.0 past the bead's axis. */
export const FLAP_UNDER_TONGUE = 5.5
/**
 * The wall is thinned from the floor up to this far under the tongue's top: 1.5 under the
 * recess's floor.
 */
const THIN_UNDER_TONGUE = 9.0

/** The label shelf reaches this far from the tongue's face: 13 for 12 mm label tape. */
export const LABEL_DEPTH = 13
/** The scoop's radius where the bin is tall enough. */
export const SCOOP_RADIUS = 12

export const heightOf = (units: number): number => {
  return units * UNIT + HEIGHT_OVER_UNITS
}

export const tongueTopOf = (units: number): number => {
  return heightOf(units) - TONGUE_UNDER_TOP
}

/** Where the thin wall ends, or null when that is under the floor: a 2U bin's wall is thick. */
export const thinTopOf = (units: number): number | null => {
  const thinTop = tongueTopOf(units) - THIN_UNDER_TONGUE
  return thinTop > FLOOR_TOP ? thinTop : null
}

/**
 * The scoop runs from the floor of the front feet up to the tongue's face: SCOOP_RADIUS, or what
 * fits under the tongue's top on a 2U bin.
 */
export const scoopRadiusOf = (units: number): number => {
  return Math.min(SCOOP_RADIUS, tongueTopOf(units) - POCKET_FLOOR)
}
