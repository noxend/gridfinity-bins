import { makeCompound } from 'replicad'
import type { Shape3D } from 'replicad'
import { heightOf, PLATE_THICKNESS, STACK_SINK, tongueTopOf } from './design.ts'
import { cellOf, eachCell, loftLevels, outlineOf, OVERRUN, pitchOf, roundedRect } from './shape.ts'
import type { BinSize, Level } from './shape.ts'
import { FOOT_HEIGHT, FOOT_LOWER, FOOT_STRAIGHT, FOOT_UPPER, OUTER_RADIUS } from './standard.ts'

/**
 * A grid of Gridfinity sockets, printed apart and glued on the lid's top, so a smaller bin stands
 * on the lid.
 */

/** A socket is the foot this much wider all round, as in a baseplate. */
const SOCKET_PLAY = 0.25
/**
 * Room for the glue under the frame: a bin seated in a socket stands this much lower than a bin
 * on the rim, so a same-size bin on the rim never lands on the frame.
 */
const GLUE = 0.2
/** Ridge tops stay this far under the body of a same-size bin on the rim; the glue takes some. */
const RIDGE_CLEAR = 0.3
/** The frame's edge, in from the bin's outline: 0.55 inside the lid plate's edge, 2.2 in. */
const FRAME_INSET = 2.75
/** A plate this thin ties the ridges together under the feet, its edge along the frame's. */
const WEB = 0.4
/** The web's rail round each cell, under a seated foot's edge. */
const RAIL = 5

/** Where the lid's top is and where a bin stacked on the rim has its bottom. */
const levelsOf = (units: number) => {
  return {
    lidTop: tongueTopOf(units) + PLATE_THICKNESS,
    stackedBottom: heightOf(units) - STACK_SINK,
  }
}

/**
 * The room a foot needs, SOCKET_PLAY wider, run straight down to `floor`. A foot drops that much
 * further into a socket so much wider at 45 degrees, so the socket is raised by as much less
 * GLUE: a bin seated in it stands GLUE lower than one on the rim.
 */
const socket = (cell: number, floor: number, footBottom: number): Shape3D => {
  const bottom = footBottom + SOCKET_PLAY - GLUE
  const lowInset = FOOT_LOWER + FOOT_UPPER - SOCKET_PLAY
  const levels: Level[] = [
    { z: floor, inset: lowInset },
    { z: bottom, inset: lowInset },
    { z: bottom + FOOT_LOWER, inset: FOOT_UPPER - SOCKET_PLAY },
    { z: bottom + FOOT_LOWER + FOOT_STRAIGHT, inset: FOOT_UPPER - SOCKET_PLAY },
    { z: bottom + FOOT_HEIGHT, inset: -SOCKET_PLAY },
    { z: bottom + FOOT_HEIGHT + 1, inset: -SOCKET_PLAY },
  ]
  // Insets run from a cell's outline, as the foot's do.
  return loftLevels(cell, cell, levels)
}

/** The frame for a lid of this size, placed on the lid's top; null for a single cell. */
export const frame = (size: BinSize): Shape3D | null => {
  if (size.nx === 1 && size.ny === 1) {
    return null
  }
  const { width, depth } = outlineOf(size)
  const { lidTop, stackedBottom } = levelsOf(size.units)
  const ridgeTop = stackedBottom + FOOT_HEIGHT - RIDGE_CLEAR
  const w = width - 2 * FRAME_INSET
  const d = depth - 2 * FRAME_INSET
  const radius = OUTER_RADIUS - FRAME_INSET
  const block = roundedRect(w, d, radius, lidTop).extrude(ridgeTop - lidTop)
  const cell = cellOf(size)
  const sockets = eachCell(size, () => socket(cell, lidTop - OVERRUN, stackedBottom))
  // One cut by all the sockets together: a 6x6 frame takes 5 s, cut one by one 11 s.
  const ridges = block.cut(makeCompound(sockets) as Shape3D)
  const web = roundedRect(w, d, radius, lidTop).extrude(WEB)
  const window = pitchOf(size) - 2 * (FOOT_LOWER + FOOT_UPPER) - 2 * RAIL
  const windows = eachCell(size, () => {
    const hole = roundedRect(window, window, 2, lidTop - OVERRUN)
    return hole.extrude(WEB + 2 * OVERRUN)
  })
  return web.cut(makeCompound(windows) as Shape3D).fuse(ridges)
}
