import { draw, makeCylinder } from 'replicad'
import type { Shape3D } from 'replicad'
import { DETENT_INSET } from './bin.ts'
import { FLAP_UNDER_TONGUE, PLATE_THICKNESS, tongueTopOf } from './design.ts'
import {
  fuseAll,
  onEverySide,
  outlineOf,
  OVERRUN,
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

/** Our lid, placed where it snaps onto the bin of the same size. */
export const lid = (size: BinSize): Shape3D => {
  const { width, depth } = outlineOf(size)
  const plateBottom = tongueTopOf(size.units)
  const w = width - 2 * PLATE_INSET
  const d = depth - 2 * PLATE_INSET
  const corner = OUTER_RADIUS - PLATE_INSET
  const plate = roundedRect(w, d, corner, plateBottom).extrude(PLATE_THICKNESS)
  return fuseAll(plate, onEverySide(size, flap(size.units)))
}
