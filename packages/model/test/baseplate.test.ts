import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { iterTopo, makeBox, measureVolume, type Shape3D } from 'replicad'
import {
  baseplate,
  bin,
  loadKernel,
  plateLayout,
  platePieces,
  radiusLimitOf,
} from '../src/index.ts'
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

// A 300 x 100 space on a 42 mm grid: 7 x 2 cells, a border of 3 at the sides and 8 front and
// back, too wide for the bed, so two pieces of 4 and 3 cells and one seam at
// x = -147 + 4 * 42 = 21. The front and back border is opened, the sides stay solid.
describe('a baseplate in pieces', () => {
  const layout = plateLayout({ width: 300, depth: 100, pitch: 42, radius: 4 }, BED)
  let pieces: PlatePiece[] = []
  before(() => {
    pieces = platePieces(layout)
  })

  it('is cut on the cell line into pieces within the bed', () => {
    assert.deepEqual(
      pieces.map((piece) => piece.name),
      ['A1', 'B1'],
    )
    const spans = pieces.map((piece) => {
      const [low, high] = piece.shape.boundingBox.bounds
      return [low[1], high[1]].map((v) => v.toFixed(2))
    })
    assert.deepEqual(spans, [
      ['-50.00', '50.00'],
      ['-50.00', '50.00'],
    ])
    for (const piece of pieces) {
      assert.ok(piece.shape.boundingBox.width <= BED, `${piece.name} fits the bed`)
    }
  })

  it('makes every piece one closed solid, apart from the others', () => {
    for (const piece of pieces) {
      assert.equal(solidsIn(piece.shape), 1, piece.name)
      assert.equal(openEdges(piece.shape), 0, piece.name)
    }
    assertApart(pieces)
  })

  // The pocket is 0.22 larger than the tab on every side; its sides at 30 degrees let it pull
  // 0.22 / sin 30 = 0.44 and slide 0.25 before it runs into the pocket.
  it('locks the pieces against pulling apart and sliding along the seam', () => {
    for (const offset of [
      [-0.5, 0, 0],
      [0, 0.3, 0],
      [0, -0.3, 0],
    ] as const) {
      assert.ok(collides(pieces, 0, [...offset]), `A1 moved ${offset.join(', ')}`)
    }
  })

  // The front border runs from the plate's edge at -50 to the wall along the grid at -43.2.
  it('joins the seam within the open border too, on its own', () => {
    const border = makeBox([-150, -51, -1], [150, -43.2, 6])
    const front = pieces.map((piece) => {
      return { ...piece, shape: piece.shape.clone().intersect(border.clone()) }
    })
    assert.ok(collides(front, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
  })

  it('has no face pointing down more steeply than 45 degrees', () => {
    for (const piece of pieces) {
      assert.ok(overhangArea(piece.shape) < 0.01, piece.name)
    }
  })
})

// The coupon that was printed: 120 x 120, 2 x 2 cells and a border of 18, in four pieces on a
// 70 mm bed. The seams cross in the middle, where no tab goes, so each seam holds by the tabs on
// its bars through the border.
describe('the printed coupon', () => {
  const layout = plateLayout({ width: 120, depth: 120, pitch: 42, radius: 4 }, 70)
  let pieces: PlatePiece[] = []
  before(() => {
    pieces = platePieces(layout)
  })

  it('is four closed solids, apart from each other, with no overhang', () => {
    assert.deepEqual(
      pieces.map((piece) => piece.name),
      ['A1', 'B1', 'A2', 'B2'],
    )
    for (const piece of pieces) {
      assert.equal(solidsIn(piece.shape), 1, piece.name)
      assert.ok(overhangArea(piece.shape) < 0.01, piece.name)
    }
    assertApart(pieces)
  })

  it('locks each piece to both its neighbours', () => {
    assert.ok(collides(pieces, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
    assert.ok(collides(pieces, 0, [0, -0.5, 0]), 'A1 pulled off A2')
    assert.ok(collides(pieces, 3, [0.5, 0, 0]), 'B2 pulled off A2')
    assert.ok(collides(pieces, 3, [0, 0.5, 0]), 'B2 pulled off B1')
  })
})

// A seam that runs out to the plate's edge through no border, or a narrow one: the pockets stay
// inside, and the plate's outside is as whole as if it were not cut.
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
      assert.ok(collides(pieces, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
    })
  }
})

// 130 x 90: 3 x 2 cells, a closed border of 3 front and back, cut after the second column on a
// 90 mm bed. The seam crosses one inner rib and the grid's front and back edges.
it('holds by each tab of a seam on its own, at the grid edge under a closed border too', () => {
  const layout = plateLayout({ width: 130, depth: 90, pitch: 42, radius: 4 }, 90)
  const pieces = platePieces(layout)
  assert.equal(pieces.length, 2)
  for (const [y0, y1] of [
    [-46, -38],
    [-4, 4],
    [38, 46],
  ]) {
    const band = makeBox([-70, y0, -1], [70, y1, 6])
    const within = pieces.map((piece) => {
      return { ...piece, shape: piece.shape.clone().intersect(band.clone()) }
    })
    assert.ok(collides(within, 0, [-0.5, 0, 0]), `A1 pulled off B1 between y ${y0} and ${y1}`)
  }
})

// 300 x 42: one row of cells and no border. The seam meets no grid line but the plate's edges,
// and the band there is too narrow for a full wall round a pocket; the pieces are joined anyway.
it('joins a plate one cell deep with no border', () => {
  const layout = plateLayout({ width: 300, depth: 42, pitch: 42, radius: 4 }, BED)
  const pieces = platePieces(layout)
  assert.equal(pieces.length, 2)
  assertApart(pieces)
  assert.ok(collides(pieces, 0, [-0.5, 0, 0]), 'A1 pulled off B1')
  assert.ok(collides(pieces, 0, [0, 0.3, 0]), 'A1 slid along the seam')
})

// 510 x 100: 12 x 2 cells and a border of 3 at the sides. Six cells and the border are 255 mm, but
// the left piece's tabs reach 3.2 past the seam, so six cells and their tabs do not fit.
it('keeps a piece within the bed with its tabs', () => {
  const layout = plateLayout({ width: 510, depth: 100, pitch: 42, radius: 4 }, BED)
  for (const piece of platePieces(layout)) {
    assert.ok(
      piece.shape.boundingBox.width <= BED,
      `${piece.name} ${piece.shape.boundingBox.width}`,
    )
  }
})

describe('a baseplate in four pieces', () => {
  it('keeps every piece within the bed, each one solid, none in another', () => {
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
    assertApart(pieces)
  })
})
