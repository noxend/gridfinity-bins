/**
 * Gridfinity dimensions, in mm, from the Gridfinity Design Reference v5 by willtree8
 * (https://gridfinity.xyz/specification/), cross-checked with gridfinity-rebuilt-openscad's
 * src/core/standard.scad.
 */

/** Grid pitch. */
export const GRID = 42

/** A bin's outline is this much smaller than the grid it covers. */
export const CLEARANCE = 0.5

/** Corner radius of a bin's outline and of the top of each foot. */
export const OUTER_RADIUS = 3.75

/** One height unit; our bin of u units stands u * UNIT + 3.6 tall (design.ts). */
export const UNIT = 7

/** A foot's profile from the bottom: 45 degrees in, straight up, 45 degrees out. */
export const FOOT_LOWER = 0.8
export const FOOT_STRAIGHT = 1.8
export const FOOT_UPPER = 2.15
export const FOOT_HEIGHT = FOOT_LOWER + FOOT_STRAIGHT + FOOT_UPPER

/**
 * The stacking lip over u * UNIT, STACKING_LIP_LINE in gridfinity-rebuilt-openscad: from its
 * inner tip 45 degrees out, straight up, 45 degrees out to the bin's outline.
 */
export const LIP_LOWER = 0.7
export const LIP_STRAIGHT = 1.8
export const LIP_UPPER = 1.9
export const LIP_HEIGHT = LIP_LOWER + LIP_STRAIGHT + LIP_UPPER

/**
 * A baseplate's socket, from gridfinity-rebuilt-openscad's src/core/gridfinity-baseplate.scad:
 * from the top, 45 degrees in for 2.15, straight down 1.8, 45 degrees in for 0.7, then
 * BASEPLATE_CLEARANCE straight down. Its top is a full cell, its corners BASEPLATE_RADIUS.
 */
export const BASEPLATE_LOWER = 0.7
export const BASEPLATE_STRAIGHT = 1.8
export const BASEPLATE_UPPER = 2.15
export const BASEPLATE_CLEARANCE = 0.35
export const BASEPLATE_HEIGHT =
  BASEPLATE_LOWER + BASEPLATE_STRAIGHT + BASEPLATE_UPPER + BASEPLATE_CLEARANCE
export const BASEPLATE_RADIUS = 4
