import { draw, makeCompound, makeCylinder } from 'replicad'
import type { Shape3D } from 'replicad'
import { DETENT_INSET, RIB, RIB_INSET, SLOT_HALF } from './bin.ts'
import type { BinOptions } from './bin.ts'
import {
  FLAP_UNDER_TONGUE,
  LABEL_DEPTH,
  PLATE_THICKNESS,
  TONGUE_INSET,
  tongueTopOf,
} from './design.ts'
import {
  cellLines,
  fuseAll,
  onEverySide,
  outlineOf,
  OVERRUN,
  pitchOf,
  roundedRect,
  sketchXZ,
  SLOPE,
  trapezoid,
} from './shape.ts'
import type { BinSize, SidePart } from './shape.ts'
import { OUTER_RADIUS } from './standard.ts'

/** The plate lies on the tongues inside the posts, a flap down each side into the recess. */
const PLATE_INSET = 2.2
const FLAP_THICKNESS = 1.2
const FLAP_HALF = 7.3
const FLAP_TOP_CHAMFER = 0.4
/** The flap's tip is chamfered on its inner edge, TIP_IN deep and TIP_UP tall. */
const TIP_IN = 0.5
const TIP_UP = 1.0

/** The groove in each flap the bin's bead snaps into, a little over the bead. */
const GROOVE_RADIUS = 1.2
const GROOVE_UNDER_TONGUE = 3.0
const GROOVE_HALF = 4.15

/** One flap with the bridge to the plate, its tip chamfered inside, the groove cut in it. */
const flap = (units: number): SidePart => {
  const tongueTop = tongueTopOf(units)
  const bottom = tongueTop - FLAP_UNDER_TONGUE
  const lidTop = tongueTop + PLATE_THICKNESS
  return (across) => {
    const inner = across - FLAP_THICKNESS
    const intoPlate = across - PLATE_INSET - 0.5
    const section = draw([across, bottom])
      .lineTo([across, lidTop - FLAP_TOP_CHAMFER])
      .lineTo([across - FLAP_TOP_CHAMFER, lidTop])
      .lineTo([intoPlate, lidTop])
      .lineTo([intoPlate, tongueTop])
      .lineTo([inner, tongueTop])
      .lineTo([inner, bottom + TIP_UP])
      .lineTo([inner + TIP_IN, bottom])
      .close()
    const run = 2 * (FLAP_HALF + (lidTop - bottom) * SLOPE) + 2
    const bar = sketchXZ(section, run / 2).extrude(run)
    const outline = trapezoid(FLAP_HALF, bottom, lidTop + OVERRUN, intoPlate, across + 1)
    const grooveAt: [number, number, number] = [
      across - DETENT_INSET,
      -GROOVE_HALF,
      tongueTop - GROOVE_UNDER_TONGUE,
    ]
    const groove = makeCylinder(GROOVE_RADIUS, 2 * GROOVE_HALF, grooveAt, [0, 1, 0])
    return bar.intersect(outline).cut(groove)
  }
}

/**
 * A pair of rails under the plate either side of each divider, in the middle of every stretch
 * between the walls and the crossings: the slot between them is as wide as between the wall's
 * ribs, and its mouth is chamfered so the lid finds the dividers' tops.
 */
const RAIL_DROP = 3
const RAIL_LENGTH = 12
const RAIL_LEAD = 0.5
/** Rails stay this far from the ribs, the label shelf and the crossing divider. */
const RAIL_CLEAR = 0.3

/** A pair of rails along y, centred on the origin, `length` long. */
const railPair = (units: number, length: number): Shape3D[] => {
  const tongueTop = tongueTopOf(units)
  const bottom = tongueTop - RAIL_DROP
  const top = tongueTop + OVERRUN
  const outer = SLOT_HALF + RIB
  const section = draw([SLOT_HALF, top])
    .lineTo([outer, top])
    .lineTo([outer, bottom])
    .lineTo([SLOT_HALF + RAIL_LEAD, bottom])
    .lineTo([SLOT_HALF, bottom + RAIL_LEAD])
    .close()
  const rail = sketchXZ(section, length / 2).extrude(length)
  const other = rail.clone().rotate(180, [0, 0, 0], [0, 0, 1])

  return [rail, other]
}

/**
 * Where a pair goes in each stretch of [low, high] between the crossings: its middle and its
 * length, RAIL_LENGTH or what the stretch leaves.
 */
const pairsAlong = (low: number, high: number, crossings: number[]) => {
  const gap = SLOT_HALF + RAIL_CLEAR
  const ends = [low, ...crossings.flatMap((at) => [at - gap, at + gap]), high]
  const pairs: { middle: number; length: number }[] = []
  for (let index = 0; index < ends.length; index += 2) {
    const room = ends[index + 1] - ends[index]
    const middle = (ends[index] + ends[index + 1]) / 2
    pairs.push({ middle, length: Math.min(RAIL_LENGTH, room) })
  }

  return pairs
}

/** The rails for every divider the bin takes, clear of the ribs and the label shelf. */
const rails = (size: BinSize, options: BinOptions): Shape3D[] => {
  const { width, depth } = outlineOf(size)
  const pitch = pitchOf(size)
  const xLines = cellLines(size.nx, pitch)
  const yLines = cellLines(size.ny, pitch)
  const xEnd = width / 2 - RIB_INSET - RAIL_CLEAR
  const tongueFace = depth / 2 - TONGUE_INSET
  // At the rails' bottom the scoop reaches at most 0.5 from the tongue's face, short of the ribs.
  // With a label shelf the rails keep clear of it at both ends, so the lid goes on either way.
  let yEnd = depth / 2 - RIB_INSET - RAIL_CLEAR
  if (options.label) {
    yEnd = tongueFace - LABEL_DEPTH - RAIL_CLEAR
  }

  const shapes: Shape3D[] = []
  for (const { middle, length } of pairsAlong(-yEnd, yEnd, yLines)) {
    for (const x of xLines) {
      const pair = railPair(size.units, length)
      shapes.push(...pair.map((rail) => rail.translate([x, middle, 0])))
    }
  }
  for (const { middle, length } of pairsAlong(-xEnd, xEnd, xLines)) {
    for (const y of yLines) {
      const pair = railPair(size.units, length)
      const turned = pair.map((rail) => rail.rotate(90, [0, 0, 0], [0, 0, 1]))
      shapes.push(...turned.map((rail) => rail.translate([middle, y, 0])))
    }
  }

  return shapes
}

/**
 * Our lid, placed where it snaps onto the bin of the same size. A bin that takes dividers gets
 * rails under the lid that hold their tops.
 */
export const lid = (size: BinSize, options: BinOptions = {}): Shape3D => {
  const { width, depth } = outlineOf(size)
  const plateBottom = tongueTopOf(size.units)
  const w = width - 2 * PLATE_INSET
  const d = depth - 2 * PLATE_INSET
  const corner = OUTER_RADIUS - PLATE_INSET
  const plate = roundedRect(w, d, corner, plateBottom).extrude(PLATE_THICKNESS)
  const shape = fuseAll(plate, onEverySide(size, flap(size.units)))
  if (!options.dividers) {
    return shape
  }

  const held = rails(size, options)
  if (held.length === 0) {
    return shape
  }

  // The rails never touch each other, so they go in as one compound.
  return shape.fuse(makeCompound(held) as Shape3D)
}
