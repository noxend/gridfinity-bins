import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { iterTopo, makeBox, measureVolume, type Shape3D } from 'replicad'
import {
  baseplate,
  bin,
  clipInPlace,
  clipSpots,
  loadKernel,
  plateClip,
  plateLayout,
  platePieces,
  radiusLimitOf,
} from '../src/index.ts'
import { springGaps } from '../src/plate-layout.ts'
import type { PlatePiece } from '../src/index.ts'
import { roundedRect } from '../src/shape.ts'
import { openEdges, overhangArea, widthsAt } from './mesh.ts'

// The socket's numbers come from gridfinity-rebuilt-openscad's gridfinity-baseplate.scad
// profile (0.35 straight, 0.7 at 45 degrees, 1.8 straight, 2.15 at 45 degrees, top a full
// cell), open at the bottom, not from the code's constants.
const BED = 256
const TOLERANCE = 0.02
// A bin's underside between its feet is 4.75 up (the foot's height), the ridges 5 up, so a bin
// of several cells rests on the ridges this high.
const SEAT = 5 - 4.75

const overlap = (a: Shape3D, b: Shape3D): number => {
  return measureVolume(a.clone().intersect(b.clone()))
}

const solidsIn = (shape: Shape3D): number => {
  return [...iterTopo(shape.wrapped, 'solid')].length
}

before(async () => {
  await loadKernel()
})

describe('a baseplate', () => {
  it('fills the space with whole cells and an even border', () => {
    const layout = plateLayout({ width: 100, depth: 50, pitch: 42, radius: 4 }, BED)
    assert.equal(layout.nx, 2)
    assert.equal(layout.ny, 1)
    assert.deepEqual(layout.border, { x: 8, y: 4 })
  })

  it('has the standard socket in each cell, open to the bottom', () => {
    const layout = plateLayout({ width: 42, depth: 42, pitch: 42, radius: 4 }, BED)
    const plate = baseplate(layout)
    const sections = [
      { z: 0.2, socket: 36.3 },
      { z: 0.35 + 0.7 + 0.9, socket: 37.7 },
      { z: 5 - 0.1, socket: 41.8 },
    ]
    for (const section of sections) {
      const [outside, socket] = widthsAt(plate, section.z)
      assert.ok(Math.abs(outside - 42) <= TOLERANCE, `outside at ${section.z}: ${outside}`)
      const isRight = Math.abs(socket - section.socket) <= TOLERANCE
      assert.ok(isRight, `socket at ${section.z}: ${socket}, expected ${section.socket}`)
    }
    assert.ok(Math.abs(plate.boundingBox.depth - 5) <= TOLERANCE, 'height')
  })

  // Without a border, the sockets meet the plate's edge and each other in knife edges.
  for (const space of [
    { width: 100, depth: 50, pitch: 42, radius: 10 },
    { width: 120, depth: 180, pitch: 60, radius: 4 },
  ]) {
    it(`is one closed solid, ${space.width} x ${space.depth} on a ${space.pitch} mm grid`, () => {
      const plate = baseplate(plateLayout(space, BED))
      assert.equal(solidsIn(plate), 1)
      assert.equal(openEdges(plate), 0)
    })
  }

  // 60 x 60 on a 42 mm grid: a border of 9 would leave the corner socket clear up to a radius
  // of 34.7, past half the side, where the outline has no straight edge left to draw.
  it('keeps its roundest corner within half its side', () => {
    const layout = plateLayout({ width: 60, depth: 60, pitch: 42, radius: 0 }, BED)
    const radius = radiusLimitOf(layout)
    assert.equal(radius, 29.5)
    const plate = baseplate({ ...layout, radius })
    assert.equal(solidsIn(plate), 1)
    assert.equal(openEdges(plate), 0)
  })

  for (const pitch of [42, 60]) {
    for (const size of [
      { nx: 1, ny: 1, units: 3 },
      { nx: 2, ny: 3, units: 3 },
    ]) {
      const name = `${size.nx}x${size.ny} bin on a ${pitch} mm grid`
      it(`seats a ${name} on the ridges, its feet clear of the sockets`, () => {
        const space = { width: size.nx * pitch, depth: size.ny * pitch, pitch, radius: 4 }
        const plate = baseplate(plateLayout(space, BED))
        const binOf = { ...size, pitch }
        assert.equal(overlap(plate, bin(binOf).translate([0, 0, SEAT])), 0)
        const lower = bin(binOf).translate([0, 0, SEAT - 0.3])
        assert.ok(overlap(plate, lower) > 0, 'it stands within 0.3 of where it touches')
      })
    }
  }
})

/** Whether a small box round x, y, from just above the bed to just under the top, is all plate. */
const spotAt = (shape: Shape3D, x: number, y: number): 'full' | 'empty' | 'part' => {
  const spot = makeBox([x - 0.3, y - 0.3, 0.2], [x + 0.3, y + 0.3, 4.8])
  const share = overlap(shape, spot) / measureVolume(spot.clone())
  if (share > 0.999) {
    return 'full'
  }

  if (share < 0.001) {
    return 'empty'
  }

  return 'part'
}

/** Each piece moved by `offset` against the others: whether it runs into any of them. */
const collides = (pieces: PlatePiece[], index: number, offset: [number, number, number]) => {
  const moved = pieces[index].shape.clone().translate(offset)
  const others = pieces.filter((_, other) => other !== index)
  return others.some((other) => overlap(moved, other.shape) > 0)
}

const assertApart = (pieces: PlatePiece[]) => {
  for (const [index, piece] of pieces.entries()) {
    for (const other of pieces.slice(index + 1)) {
      const name = `${piece.name} with ${other.name}`
      assert.equal(overlap(piece.shape, other.shape), 0, name)
    }
  }
}

// 120 x 120 on a 42 mm grid: 2 x 2 cells and a border of 18, opened. One piece on the bed, so
// every rib through the border is a plain one.
describe('an open border', () => {
  it('keeps a rim, a wall along the grid and a rib on each grid line, and opens the rest', () => {
    const layout = plateLayout({ width: 120, depth: 120, pitch: 42, radius: 4 }, BED)
    const plate = baseplate(layout)
    const places = [
      { name: 'rim', x: -59.4, y: -21, is: 'full' },
      { name: 'opening', x: -51, y: -21, is: 'empty' },
      { name: 'wall along the grid', x: -42.6, y: -21, is: 'full' },
      { name: 'rib on the middle line', x: -51, y: 0, is: 'full' },
      { name: 'front opening', x: -21, y: -51, is: 'empty' },
    ]
    for (const place of places) {
      assert.equal(spotAt(plate, place.x, place.y), place.is, place.name)
    }
  })

  // A rounder corner than the standard 4: the rim follows the round, as thick there as along the
  // sides.
  it('keeps the rim whole all round, the round corners too', () => {
    const layout = plateLayout({ width: 120, depth: 120, pitch: 42, radius: 20 }, BED)
    const outline = roundedRect(120, 120, 20, -1).extrude(7) as Shape3D
    const inside = roundedRect(119, 119, 19.5, -2).extrude(9) as Shape3D
    const skin = outline.cut(inside).intersect(makeBox([-61, -61, 0], [61, 61, 5]))
    const kept = overlap(baseplate(layout), skin)
    const all = measureVolume(skin)
    assert.ok(Math.abs(kept - all) < 0.001, `${kept} of ${all}`)
  })

  // 94 x 94: a border of 5 leaves an opening of 2.6 between rim and wall, too narrow to print.
  it('stays solid when the opening would be under 3 mm', () => {
    const layout = plateLayout({ width: 94, depth: 94, pitch: 42, radius: 4 }, BED)
    assert.equal(spotAt(baseplate(layout), -44.5, -21), 'full')
  })
})

/** The pieces with their clips pressed on. */
const withClips = (pieces: PlatePiece[], clips: Shape3D[]): PlatePiece[] => {
  const extra = clips.map((shape, index) => {
    return { name: `clip ${index}`, column: -1, row: -1, shape }
  })
  return [...pieces, ...extra]
}

// A 300 x 100 space on a 42 mm grid: 7 x 2 cells, a border of 3 at the sides and 8 front and
// back, too wide for the bed, so two pieces of 4 and 3 cells and one seam at
// x = -147 + 4 * 42 = 21, through two cells, centred at y -21 and 21.
describe('a baseplate in pieces', () => {
  const layout = plateLayout({ width: 300, depth: 100, pitch: 42, radius: 4 }, BED)
  let pieces: PlatePiece[] = []
  let clips: Shape3D[] = []
  before(() => {
    pieces = platePieces(layout)
    clips = clipSpots(layout).map(clipInPlace)
  })

  it('is cut on the cell line into pieces within the bed', () => {
    assert.deepEqual(
      pieces.map((piece) => piece.name),
      ['A1', 'B1'],
    )
    const spans = pieces.map((piece) => {
      const [low, high] = piece.shape.boundingBox.bounds
      return [low[0], high[0], low[1], high[1]].map((v) => v.toFixed(2))
    })
    assert.deepEqual(spans, [
      ['-150.00', '21.00', '-50.00', '50.00'],
      ['21.00', '150.00', '-50.00', '50.00'],
    ])
  })

  it('makes every piece one closed solid, apart from the others, with no overhang', () => {
    for (const piece of pieces) {
      assert.equal(solidsIn(piece.shape), 1, piece.name)
      assert.equal(openEdges(piece.shape), 0, piece.name)
      assert.ok(overhangArea(piece.shape) < 0.01, piece.name)
    }
    assertApart(pieces)
  })

  it('takes a clip mid-cell on each cell of the seam, clear of both pieces', () => {
    const middles = clips.map((clip) => {
      const [low, high] = clip.boundingBox.bounds
      return [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2].map((v) => v.toFixed(2))
    })
    assert.deepEqual(middles, [
      ['21.00', '-21.00'],
      ['21.00', '21.00'],
    ])
    assertApart(withClips(pieces, clips))
  })

  it('is held together by the clips against pulling apart', () => {
    const held = withClips(pieces, clips)
    assert.ok(collides(held, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
    assert.ok(collides(held, 1, [0.5, 0, 0]), 'B1 pulled off A1')
    assert.ok(!collides(pieces, 0, [-0.5, 0, 0]), 'without clips the pieces come apart')
  })

  // A 2 x 2 bin over the seam: its cells' lines at x -21, 21 and 63, y -42, 0 and 42.
  it('seats a bin over the seam on the ridges, clips and all', () => {
    const plate = withClips(pieces, clips)
    const seated = bin({ nx: 2, ny: 2, units: 3 }).translate([21, 0, SEAT])
    for (const part of plate) {
      assert.equal(overlap(part.shape, seated), 0, part.name)
    }

    const lower = bin({ nx: 2, ny: 2, units: 3 }).translate([21, 0, SEAT - 0.3])
    const touched = plate.some((part) => overlap(part.shape, lower) > 0)
    assert.ok(touched, 'it stands within 0.3 of where it touches')
  })
})

describe('a clip', () => {
  it('prints standing on an end, one solid, with no overhang', () => {
    const clip = plateClip()
    assert.equal(solidsIn(clip), 1)
    assert.equal(openEdges(clip), 0)
    assert.ok(Math.abs(clip.boundingBox.bounds[0][2]) < 1e-6, 'on the bed')
    assert.ok(overhangArea(clip) < 0.01)
  })
})

// A seam that runs out to the plate's edge through no border, or a narrow one: the plate's outside
// is as whole as if it were not cut.
describe('a seam out to a narrow border', () => {
  for (const [width, depth] of [
    [336, 84],
    [338, 86],
  ]) {
    it(`keeps the outside whole on a ${width} x ${depth} plate`, () => {
      const layout = plateLayout({ width, depth, pitch: 42, radius: 4 }, BED)
      const pieces = platePieces(layout)
      const outline = roundedRect(width, depth, 4, -1).extrude(7) as Shape3D
      const inside = roundedRect(width - 0.6, depth - 0.6, 3.7, -2).extrude(9) as Shape3D
      const skin = outline.cut(inside)
      const kept = pieces.reduce((sum, piece) => sum + overlap(piece.shape, skin), 0)
      const uncut = overlap(baseplate(layout), skin)
      assert.ok(Math.abs(kept - uncut) < 0.001, `${kept} of ${uncut}`)
    })
  }
})

// 510 x 100: 12 x 2 cells and a border of 3 at the sides, in pieces of 4 cells.
it('keeps every piece within the bed', () => {
  const layout = plateLayout({ width: 510, depth: 100, pitch: 42, radius: 4 }, BED)
  for (const piece of platePieces(layout)) {
    assert.ok(
      piece.shape.boundingBox.width <= BED,
      `${piece.name} ${piece.shape.boundingBox.width}`,
    )
  }
})

// 300 x 300: 7 x 7 cells in four pieces, the seams crossing at x 21, y 21; a clip on each of the
// seven cells along each seam, none where they cross.
describe('a baseplate in four pieces', () => {
  it('keeps every piece within the bed, each one solid, none in another or in a clip', () => {
    const layout = plateLayout({ width: 300, depth: 300, pitch: 42, radius: 4 }, BED)
    const pieces = platePieces(layout)
    assert.deepEqual(
      pieces.map((piece) => piece.name),
      ['A1', 'B1', 'A2', 'B2'],
    )
    for (const piece of pieces) {
      const box = piece.shape.boundingBox
      assert.ok(box.width <= BED && box.height <= BED, `${piece.name} fits the bed`)
      assert.equal(solidsIn(piece.shape), 1, piece.name)
    }

    const clips = clipSpots(layout).map(clipInPlace)
    assert.equal(clips.length, 14)
    const held = withClips(pieces, clips)
    assertApart(held)
    assert.ok(collides(held, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
    assert.ok(collides(held, 0, [0, -0.5, 0]), 'A1 pulled off A2')
  })
})

/** The plate's material in a box, as a share of the box. */
const shareIn = (shape: Shape3D, low: [number, number, number], high: [number, number, number]) => {
  const box = makeBox(low, high)
  return overlap(shape, box) / measureVolume(box.clone())
}

// 100 x 58 with springs: a 99 x 57 plate, 2 x 1 cells and an open border of 7.5 all round. The
// ribs on the grid lines at x -42, 0, 42 and y -21, 21 leave a gap of 40 between each two.
describe('a baseplate with springs', () => {
  const layout = plateLayout({ width: 100, depth: 58, pitch: 42, radius: 4, springs: true }, BED)
  let plate: Shape3D
  before(() => {
    plate = baseplate(layout)
  })

  it('is 0.5 in from the space and its springs 0.75 past it', () => {
    assert.equal(layout.width, 99)
    assert.equal(layout.depth, 57)
    assert.ok(Math.abs(plate.boundingBox.width - 101.5) < 0.01, `${plate.boundingBox.width}`)
    assert.ok(Math.abs(plate.boundingBox.height - 59.5) < 0.01, `${plate.boundingBox.height}`)
    assert.equal(solidsIn(plate), 1)
    assert.equal(openEdges(plate), 0)
    assert.ok(overhangArea(plate) < 0.01)
  })

  // The back gap runs x 1 to 41 between the ribs, the body's edge at y 28.5. Near its free end
  // the beam stands past the body; between that end and the rib at x 42 the border is open right
  // through, and the same on the left side, whose gap runs y -20 to 20 past x -49.5.
  it('has beams held at one end, free at the other', () => {
    assert.ok(shareIn(plate, [37.5, 28.6, 2], [38.5, 29.5, 4.8]) > 0.999, 'beam out near its end')
    assert.ok(shareIn(plate, [40.1, 27.4, 0.2], [40.9, 29.8, 4.8]) < 0.001, 'back slot')
    assert.ok(shareIn(plate, [-51, 19.1, 0.2], [-48.6, 19.9, 4.8]) < 0.001, 'side slot')
  })

  // The corner gaps past the end ribs keep their rim; the outline is straight up to x -45.5.
  it('keeps the rim at the corners', () => {
    assert.ok(shareIn(plate, [-45, 27.4, 0.2], [-43.5, 28.4, 4.8]) > 0.999)
  })
})

// 100 x 46 with springs and a corner of 1: a 99 x 45 plate, a border of 1.5 front and back, too
// narrow to open, so only the sides take springs. With the standard corner of 4 the sides would
// not either: the gap between their ribs, y -20 to 20, runs into the corners' round past 18.5.
it('puts no springs on a closed border', () => {
  const space = { width: 100, depth: 46, pitch: 42, radius: 1, springs: true }
  const plate = baseplate(plateLayout(space, BED))
  assert.ok(Math.abs(plate.boundingBox.width - 101.5) < 0.01, `${plate.boundingBox.width}`)
  assert.ok(Math.abs(plate.boundingBox.height - 45) < 0.01, `${plate.boundingBox.height}`)
})

// 520 x 200 with springs: 12 x 4 cells, open borders all round, in three pieces whose end ones
// carry the springs' reach.
it('keeps pieces with springs within the bed, each one solid', () => {
  const space = { width: 520, depth: 200, pitch: 42, radius: 4, springs: true }
  for (const piece of platePieces(plateLayout(space, BED))) {
    const box = piece.shape.boundingBox
    assert.ok(box.width <= BED && box.height <= BED, `${piece.name} fits the bed`)
    assert.equal(solidsIn(piece.shape), 1, piece.name)
  }
})

// 100 x 58 with springs and a corner of 9: every gap between ribs, y -20 to 20 on the sides and x
// -41 to -1 and 1 to 41 front and back, runs into the corners' round past 18.5 and 40.5, so the
// plate takes no springs and says so.
it('builds the springs it names and no others', () => {
  const space = { width: 100, depth: 58, pitch: 42, radius: 9, springs: true }
  const layout = plateLayout(space, BED)
  assert.deepEqual(springGaps(layout), { front: [], side: [] })
  const plate = baseplate(layout)
  assert.ok(Math.abs(plate.boundingBox.width - 99) < 0.01, `${plate.boundingBox.width}`)
  assert.ok(Math.abs(plate.boundingBox.height - 57) < 0.01, `${plate.boundingBox.height}`)
})
