import { makeBox } from 'replicad'
import type { Shape3D } from 'replicad'
import { SLOT_HALF, SLOT_UNDER_TONGUE } from './bin.ts'
import { FLOOR_TOP, TONGUE_INSET, tongueTopOf } from './design.ts'
import { cellLines, cutAll, outlineOf, pitchOf } from './shape.ts'
import type { BinSize } from './shape.ts'

const THICKNESS = 1.6
/** A plate's ends stop this far short of the tongue's face. */
const END_GAP = 0.3

/**
 * A divider plate between the ribs, standing on the floor: `along` says which way it runs.
 * Where plates cross they are halved into each other: those along y are slotted from the top,
 * those along x from the bottom. Placed at the bin's middle line; move it to a cell line.
 */
export const divider = (size: BinSize, along: 'x' | 'y'): Shape3D => {
  const { width, depth } = outlineOf(size)
  const top = tongueTopOf(size.units) - SLOT_UNDER_TONGUE
  const middle = (FLOOR_TOP + top) / 2
  const isAlongY = along === 'y'
  const length = (isAlongY ? depth : width) - 2 * (TONGUE_INSET + END_GAP)
  const crossings = cellLines(isAlongY ? size.ny : size.nx, pitchOf(size))
  const plate = makeBox([-length / 2, -THICKNESS / 2, FLOOR_TOP], [length / 2, THICKNESS / 2, top])
  const slotLow = isAlongY ? middle : FLOOR_TOP - 1
  const slotHigh = isAlongY ? top + 1 : middle
  const slots = crossings.map((at) => {
    return makeBox([at - SLOT_HALF, -THICKNESS, slotLow], [at + SLOT_HALF, THICKNESS, slotHigh])
  })
  const shape = cutAll(plate, slots)
  return isAlongY ? shape.rotate(90, [0, 0, 0], [0, 0, 1]) : shape
}

/** Every divider a bin takes, in place: along y at each line in x, along x at each line in y. */
export const dividers = (size: BinSize): Shape3D[] => {
  const pitch = pitchOf(size)
  const alongY = cellLines(size.nx, pitch).map((x) => divider(size, 'y').translate([x, 0, 0]))
  const alongX = cellLines(size.ny, pitch).map((y) => divider(size, 'x').translate([0, y, 0]))
  return [...alongY, ...alongX]
}
