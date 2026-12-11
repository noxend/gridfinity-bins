import { draw, makeBox, makeCompound, makeCylinder } from 'replicad'
import type { Shape3D } from 'replicad'
import {
  FLAP_UNDER_TONGUE,
  FLOOR_TOP,
  heightOf,
  LABEL_DEPTH,
  POCKET_FLOOR,
  POST_INSET,
  RIM_FLAT,
  scoopRadiusOf,
  thinTopOf,
  TONGUE_INSET,
  tongueTopOf,
  WALL,
} from './design.ts'
import {
  cellLines,
  cellOf,
  cutAll,
  eachCell,
  fuseAll,
  loftLevels,
  onEverySide,
  outlineOf,
  OVERRUN,
  pitchOf,
  roundedRect,
  SLOPE,
  sketchYZ,
  trapezoid,
} from './shape.ts'
import type { BinSize, Level, SidePart } from './shape.ts'
import { FOOT_HEIGHT, FOOT_LOWER, FOOT_STRAIGHT, FOOT_UPPER, OUTER_RADIUS } from './standard.ts'

export type { BinSize } from './shape.ts'

export type BinOptions = {
  /** A shelf for a label along the inside of the back wall, level with the tongue's top. */
  label?: boolean
  /** A quarter round from the floor of the front feet up the front wall. */
  scoop?: boolean
  /** Slots for dividers: a pair of ribs on the walls at every line between cells. */
  dividers?: boolean
}

/**
 * A hollow foot's inside: straight up from its floor, WALL inside the foot's straight band, then
 * out at 45 degrees to the tongue's inset, reached at the foot's top.
 */
const POCKET_INSET = FOOT_UPPER + WALL
const POCKET_STRAIGHT_TOP = FOOT_HEIGHT - (POCKET_INSET - TONGUE_INSET)

/** The posts' inner top edge is cut at 45 degrees, down to this far under the top. */
const POST_CHAMFER = POST_INSET - RIM_FLAT

/** The tongue's outside, behind the lid's flap. */
const TONGUE_FACE_INSET = 1.4
/**
 * The recess's floor is NOTCH_DROP under the flap's tip, for a nail. On a 2U bin that is under
 * the top of the foot, so the recess runs out on the foot's slope. At the tip's height the
 * recess is RECESS_HALF either side of the middle: the flap and 0.2 play.
 */
const NOTCH_DROP = 2.0
const RECESS_HALF = 7.5

/** The detent bead along each tongue; the lid's flap has a groove a little higher. */
export const DETENT_INSET = 1.95
const BEAD_RADIUS = 1.0
const BEAD_UNDER_TONGUE = 3.5
const BEAD_HALF = 4.0

/** Divider slots: a pair of ribs on each wall a cell line meets, a 1.6 plate between them. */
export const SLOT_HALF = 0.95
export const RIB = 1.2
export const RIB_INSET = 3.8
/**
 * A rib starts inside the wall. On a cell line in the middle of a side the recess, cut after,
 * clears it back to the tongue's face.
 */
const RIB_ROOT_INSET = 1.0
/** Dividers end this far under the tongue's top; ribs end level with it. */
export const SLOT_UNDER_TONGUE = 0.1

/** The shelf's underside rises at 36 degrees, so it prints without supports. */
const LABEL_SLOPE = Math.tan((36 * Math.PI) / 180)
const LABEL_EDGE = 1.2
/** Shelf and scoop reach this far into the walls they join, so they fuse. */
const EMBED = 0.2

const foot = (cell: number): Shape3D => {
  return loftLevels(cell, cell, [
    { z: 0, inset: FOOT_LOWER + FOOT_UPPER },
    { z: FOOT_LOWER, inset: FOOT_UPPER },
    { z: FOOT_LOWER + FOOT_STRAIGHT, inset: FOOT_UPPER },
    { z: FOOT_HEIGHT, inset: 0 },
  ])
}

/** A foot's hollow, `grow` bigger than it is all round. */
const pocket = (cell: number, grow: number): Shape3D => {
  return loftLevels(cell, cell, [
    { z: POCKET_FLOOR - grow, inset: POCKET_INSET - grow },
    { z: POCKET_STRAIGHT_TOP, inset: POCKET_INSET - grow },
    { z: POCKET_STRAIGHT_TOP + (POCKET_INSET - TONGUE_INSET), inset: TONGUE_INSET - grow },
    { z: FLOOR_TOP + OVERRUN, inset: TONGUE_INSET - grow },
  ])
}

/** The room's walls from the floor to the tongue's top, `grow` further out than they are. */
const lowerLevels = (units: number, grow: number): Level[] => {
  const tongueTop = tongueTopOf(units)
  const thinTop = thinTopOf(units)
  if (thinTop === null) {
    return [
      { z: FLOOR_TOP, inset: TONGUE_INSET - grow },
      { z: tongueTop, inset: TONGUE_INSET - grow },
    ]
  }
  return [
    { z: FLOOR_TOP, inset: WALL - grow },
    { z: thinTop, inset: WALL - grow },
    { z: thinTop + (TONGUE_INSET - WALL), inset: TONGUE_INSET - grow },
    { z: tongueTop, inset: TONGUE_INSET - grow },
  ]
}

/** The room over the floor: thin walls, the thick tongue band, then the posts' opening. */
const room = (size: BinSize): Shape3D => {
  const { width, depth } = outlineOf(size)
  const tongueTop = tongueTopOf(size.units)
  const top = heightOf(size.units)
  const upper: Level[] = [
    { z: tongueTop, inset: POST_INSET },
    { z: top - POST_CHAMFER, inset: POST_INSET },
    { z: top + OVERRUN, inset: POST_INSET - POST_CHAMFER - OVERRUN },
  ]
  const lower = loftLevels(width, depth, lowerLevels(size.units, 0))
  return lower.fuse(loftLevels(width, depth, upper))
}

/** The recess a flap sits in: behind it the tongue's face, above the tongue right through. */
const recess = (units: number): SidePart => {
  const tongueTop = tongueTopOf(units)
  const top = heightOf(units)
  const floor = tongueTop - FLAP_UNDER_TONGUE - NOTCH_DROP
  const halfAtFloor = RECESS_HALF - NOTCH_DROP * SLOPE
  return (across) => {
    const halfAtTongue = halfAtFloor + (tongueTop - floor) * SLOPE
    const face = across - TONGUE_FACE_INSET
    const behindFlap = trapezoid(halfAtFloor, floor, tongueTop, face, across + OVERRUN)
    const through = trapezoid(halfAtTongue, tongueTop, top + OVERRUN, 0, across + OVERRUN)
    return behindFlap.fuse(through)
  }
}

const bead = (units: number): SidePart => {
  const z = tongueTopOf(units) - BEAD_UNDER_TONGUE
  return (across) => {
    const x = across - DETENT_INSET
    return makeCylinder(BEAD_RADIUS, 2 * BEAD_HALF, [x, -BEAD_HALF, z], [0, 1, 0])
  }
}

/**
 * A pair of ribs either side of the line x = at, on the wall at y = wall (either sign), and
 * between them the wall as thick as the tongue all the way down, so the slot has one depth.
 * One solid, as its boxes share faces, and the pairs go into the bin as one compound.
 */
const ribPair = (at: number, wall: number, units: number): Shape3D => {
  const top = tongueTopOf(units)
  const sign = Math.sign(wall)
  const outer = wall - sign * RIB_ROOT_INSET
  const inner = wall - sign * RIB_INSET
  const back = wall - sign * TONGUE_INSET
  const fillLow: [number, number, number] = [at - SLOT_HALF, Math.min(outer, back), FLOOR_TOP]
  const fillHigh: [number, number, number] = [at + SLOT_HALF, Math.max(outer, back), top]
  const ribs: Shape3D[] = []
  for (const side of [-1, 1]) {
    const near = at + side * SLOT_HALF
    const far = at + side * (SLOT_HALF + RIB)
    const low: [number, number, number] = [Math.min(near, far), Math.min(outer, inner), FLOOR_TOP]
    const high: [number, number, number] = [Math.max(near, far), Math.max(outer, inner), top]
    ribs.push(makeBox(low, high))
  }

  return fuseAll(makeBox(fillLow, fillHigh), ribs)
}

/** Ribs at every line between cells, on both walls each line meets. */
const ribs = (size: BinSize): Shape3D[] => {
  const { width, depth } = outlineOf(size)
  const shapes: Shape3D[] = []
  for (const x of cellLines(size.nx, pitchOf(size))) {
    shapes.push(ribPair(x, depth / 2, size.units), ribPair(x, -depth / 2, size.units))
  }
  const turn = (shape: Shape3D) => shape.rotate(90, [0, 0, 0], [0, 0, 1])
  for (const y of cellLines(size.ny, pitchOf(size))) {
    // Made on the y walls at x = y; a quarter turn takes x to y and the y walls to the x walls.
    const pairs = [ribPair(y, width / 2, size.units), ribPair(y, -width / 2, size.units)]
    shapes.push(...pairs.map(turn))
  }
  return shapes
}

/** The room grown EMBED into its walls, up to the tongue's top. */
const embedClip = (size: BinSize): Shape3D => {
  const { width, depth } = outlineOf(size)
  return loftLevels(width, depth, lowerLevels(size.units, EMBED))
}

/**
 * The same with the feet's hollows: what shelf and scoop fill. On a short bin the shelf's
 * underside reaches into the back feet, so it never ends in a flat face over a hollow.
 */
const embedClipWithFeet = (size: BinSize): Shape3D => {
  const pockets = eachCell(size, () => pocket(cellOf(size), EMBED))
  return embedClip(size).fuse(makeCompound(pockets) as Shape3D)
}

/** Gaps through shelf and scoop where the dividers along y stand, when the bin has slots. */
const dividerGaps = (size: BinSize, hasSlots: boolean): Shape3D[] => {
  if (!hasSlots) {
    return []
  }

  const { depth } = outlineOf(size)
  const top = tongueTopOf(size.units) + OVERRUN
  return cellLines(size.nx, pitchOf(size)).map((x) => {
    return makeBox([x - SLOT_HALF, -depth, FLOOR_TOP - 1], [x + SLOT_HALF, depth, top])
  })
}

/** The beads stand out of the tongue's face only; the room cuts what would show inside. */
const beads = (size: BinSize): Shape3D[] => {
  const { width, depth } = outlineOf(size)
  const room = loftLevels(width, depth, lowerLevels(size.units, 0))
  return onEverySide(size, bead(size.units)).map((shape) => shape.cut(room))
}

/** The shelf on the back wall, its top level with the tongue's top, under the lid's plate. */
const labelShelf = (size: BinSize, hasSlots: boolean): Shape3D => {
  const { width, depth } = outlineOf(size)
  const tongueTop = tongueTopOf(size.units)
  const back = depth / 2
  const tip = back - TONGUE_INSET - LABEL_DEPTH
  const edgeBottom = tongueTop - LABEL_EDGE
  const wallBottom = edgeBottom - (back - tip) * LABEL_SLOPE
  const profile = draw([back, tongueTop])
    .lineTo([tip, tongueTop])
    .lineTo([tip, edgeBottom])
    .lineTo([back, wallBottom])
    .close()
  const shelf = sketchYZ(profile, -width / 2).extrude(width)
  return cutAll(shelf.intersect(embedClipWithFeet(size)), dividerGaps(size, hasSlots))
}

/**
 * A quarter round from the floor of the front feet up to the tongue's face, and the thin wall
 * under the tongue filled, so the front wall is flat from the round to the tongue's top. It
 * fills the front of those feet and the ridges between them.
 */
const scoop = (size: BinSize, hasSlots: boolean): Shape3D => {
  const { width, depth } = outlineOf(size)
  const r = scoopRadiusOf(size.units)
  const wall = -(depth / 2 - TONGUE_INSET)
  const middle = r * (1 - Math.SQRT1_2)
  const outside = -depth / 2
  const bottom = POCKET_FLOOR - EMBED
  // The clip ends it at the tongue's top.
  const top = tongueTopOf(size.units) + OVERRUN
  const profile = draw([outside, bottom])
    .lineTo([wall + r, bottom])
    .lineTo([wall + r, POCKET_FLOOR])
    .threePointsArcTo([wall, POCKET_FLOOR + r], [wall + middle, POCKET_FLOOR + middle])
    .lineTo([wall, top])
    .lineTo([outside, top])
    .close()
  const shape = sketchYZ(profile, -width / 2).extrude(width)
  return cutAll(shape.intersect(embedClipWithFeet(size)), dividerGaps(size, hasSlots))
}

/**
 * Our bin: Gridfinity feet, each hollow, the walls with a recess and a bead on each side for
 * the lid, corner posts a bin of the same footprint stacks on, divider slots at the lines
 * between cells when it takes dividers, and the options inside.
 */
export const bin = (size: BinSize, options: BinOptions = {}): Shape3D => {
  const { width, depth } = outlineOf(size)
  const top = heightOf(size.units)
  const body = roundedRect(width, depth, OUTER_RADIUS, FOOT_HEIGHT).extrude(top - FOOT_HEIGHT)
  const cell = cellOf(size)
  const hasSlots = options.dividers === true
  const feet = eachCell(size, () => foot(cell))
  const pockets = eachCell(size, () => pocket(cell, 0))

  // Feet, pockets and rib pairs each go in as one compound: a 6x6x8 bin with every option builds
  // in 15 s instead of 77 s one by one. OpenCascade needs the pieces of one argument not to
  // overlap or touch, so the four recesses, which all reach the middle, stay one by one.
  let shape = body.fuse(makeCompound(feet) as Shape3D).cut(room(size))
  shape = shape.cut(makeCompound(pockets) as Shape3D)

  if (hasSlots) {
    shape = shape.fuse(makeCompound(ribs(size)) as Shape3D)
  }

  shape = cutAll(shape, onEverySide(size, recess(size.units)))
  shape = fuseAll(shape, beads(size))
  if (options.label) {
    shape = shape.fuse(labelShelf(size, hasSlots))
  }
  if (options.scoop) {
    shape = shape.fuse(scoop(size, hasSlots))
  }
  return shape
}
