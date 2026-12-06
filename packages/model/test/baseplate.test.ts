import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { iterTopo, makeBox, makeCompound, measureVolume, type Shape3D } from 'replicad'
import { baseplate, bin, capPlaces, loadKernel, plateCaps } from '../src/index.ts'
import { plateLayout, platePieces, radiusLimitOf } from '../src/index.ts'
import type { PlateCap, PlatePiece } from '../src/index.ts'
import { openEdges, widthsAt } from './mesh.ts'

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

// A 300 x 100 space on a 42 mm grid: 7 x 2 cells, a border of 3 and 8, too wide for the bed, so
// two pieces of 4 and 3 cells, one seam at x = -147 + 4 * 42 = 21. It crosses the grid lines
// y = -42 (the front edge), 0 and 42 (the back edge), where the caps go.
describe('a baseplate in pieces', () => {
  const layout = plateLayout({ width: 300, depth: 100, pitch: 42, radius: 4 }, BED)
  const places = [
    [21, -42],
    [21, 0],
    [21, 42],
  ]
  let pieces: PlatePiece[] = []
  let caps: PlateCap[] = []
  before(() => {
    pieces = platePieces(layout)
    caps = plateCaps(layout)
  })

  const capAt = (side: string, x: number, y: number, turn: number): Shape3D => {
    const cap = caps.find((each) => each.side === side)
    assert.ok(cap !== undefined, side)
    const turned = cap.shape.clone().rotate(turn, [0, 0, 0], [0, 0, 1])
    return turned.translate([x, y, 0])
  }

  /** The three caps in their places, the back one turned to have the border behind it. */
  const placedCaps = (): Shape3D[] => {
    return [capAt('front', 21, -42, 0), capAt('inner', 21, 0, 0), capAt('front', 21, 42, 180)]
  }

  const touches = (shape: Shape3D): boolean => {
    return pieces.some((piece) => overlap(piece.shape, shape) > 0)
  }

  it('is cut on the cell line into pieces within the bed', () => {
    assert.deepEqual(
      pieces.map((piece) => piece.name),
      ['A1', 'B1'],
    )
    const spans = pieces.map((piece) => {
      const [low, high] = piece.shape.boundingBox.bounds
      return [low[0], high[0], high[0] - low[0], high[1] - low[1]].map((v) => v.toFixed(2))
    })
    assert.deepEqual(spans, [
      ['-150.00', '21.00', '171.00', '100.00'],
      ['21.00', '150.00', '129.00', '100.00'],
    ])
    assert.deepEqual(
      capPlaces(layout).map((place) => [place.x, place.y]),
      places,
    )
  })

  it('makes every piece and cap one closed solid, the pieces apart from each other', () => {
    for (const shape of [...pieces.map((piece) => piece.shape), ...caps.map((c) => c.shape)]) {
      assert.equal(solidsIn(shape), 1)
      assert.equal(openEdges(shape), 0)
    }
    assert.equal(overlap(pieces[0].shape, pieces[1].shape), 0)
    assert.deepEqual(
      caps.map((cap) => [cap.side, cap.count]),
      [
        ['front', 2],
        ['inner', 1],
      ],
    )
  })

  // The ribs are thinner under a cap, not cut away: the frame runs on under it.
  it('keeps a rib under each cap, with no hole', () => {
    for (const [x, y] of places) {
      for (const [dx, dy] of [
        [0, 0],
        [10, 0],
        [-10, 0],
        [0, 10],
        [0, -10],
      ]) {
        const spot = makeBox([x + dx - 0.5, y + dy - 0.5, 0], [x + dx + 0.5, y + dy + 0.5, 2])
        const below = pieces.reduce((sum, piece) => sum + overlap(piece.shape, spot), 0)
        const uncut = overlap(baseplate(layout), spot)
        assert.ok(Math.abs(below - uncut) < 0.001, `${x + dx}, ${y + dy}: ${below} of ${uncut}`)
      }
    }
  })

  // A bin seats on the frame's top: with the caps on, the frame is whole again up to its top.
  it('takes a cap pressed on from above, with 0.15 of play, flush with the frame', () => {
    // Within the play either way, and lifted off the way it went on.
    const offsets = [
      [0.1, 0, 0],
      [-0.1, 0, 0],
      [0, 0.1, 0],
      [0, -0.1, 0],
      [0, 0, 1],
      [0, 0, 3],
    ]
    for (const cap of placedCaps()) {
      assert.equal(touches(cap), false, 'in place')
      for (const [dx, dy, dz] of offsets) {
        const moved = cap.clone().translate([dx, dy, dz])
        assert.equal(touches(moved), false, `moved ${dx}, ${dy}, ${dz}`)
      }
    }
    // Round each cap, the pieces and caps fill the uncut frame but for the play: measured 93 to
    // 96%.
    const whole = baseplate(layout)
    for (const [x, y] of places) {
      const round = makeBox([x - 12, y - 12, 0], [x + 12, y + 12, 5.1])
      const kept = [...pieces.map((piece) => piece.shape), ...placedCaps()]
      const filled = kept.reduce((sum, shape) => sum + overlap(shape, round), 0)
      const uncut = overlap(whole, round)
      assert.ok(filled > 0.9 * uncut, `round ${x}, ${y}: ${filled} of ${uncut}`)
    }
    for (const cap of caps) {
      const height = cap.shape.boundingBox.depth
      assert.ok(Math.abs(height - 5) <= TOLERANCE, `${cap.side} cap ${height} tall`)
    }
  })

  it('locks the pieces against pulling apart and sliding along the seam', () => {
    const [left, right] = pieces
    const caps = makeCompound(placedCaps()) as Shape3D
    assert.equal(overlap(right.shape, caps) + overlap(left.shape, caps), 0)
    for (const offset of [
      [-0.5, 0, 0],
      [0, 0.3, 0],
      [0, -0.3, 0],
    ] as const) {
      const moved = left.shape.clone().translate([...offset])
      assert.ok(overlap(moved, caps) > 0, `left piece moved ${offset.join(', ')}`)
    }
  })
})

describe('a baseplate in four pieces', () => {
  it('keeps every piece within the bed, joined on both seams and where they cross', () => {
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
    // Eight grid lines cross each seam, one of them the other seam: 8 + 8 - 1.
    assert.equal(capPlaces(layout).length, 15)
  })
})

describe('edge caps on a plate with a different border at the sides', () => {
  const kinds = (width: number, depth: number) => {
    const layout = plateLayout({ width, depth, pitch: 42, radius: 4 }, BED)
    return plateCaps(layout).map((cap) => [cap.side, cap.count])
  }

  // A cap reaches 12 past the grid's edge: borders of 14 and 15 are both solid that far, 3 and
  // 14 are not.
  it('makes one edge cap only when both borders reach past the cap', () => {
    assert.deepEqual(kinds(322, 282), [
      ['front', 4],
      ['inner', 10],
    ])
    assert.deepEqual(kinds(300, 280), [
      ['left', 2],
      ['inner', 10],
      ['front', 2],
    ])
  })

  // A border of 12.25 front and back: a square of 12 would leave a strip 0.25 thick at the edge.
  it('leaves no strip too thin to print between an edge cap and the plate edge', () => {
    const layout = plateLayout({ width: 300, depth: 108.5, pitch: 42, radius: 4 }, BED)
    const pieces = platePieces(layout).map((piece) => piece.shape)
    // Either side of the core, which runs on to the edge.
    for (const [x0, x1] of [
      [10, 20],
      [22, 32],
    ]) {
      const strip = makeBox([x0, -54.25, -1], [x1, -54, 6])
      assert.equal(
        pieces.reduce((sum, piece) => sum + overlap(piece, strip), 0),
        0,
      )
    }
    const front = plateCaps(layout).find((cap) => cap.side === 'front')
    assert.ok(front !== undefined)
    const cap = front.shape.clone().translate([21, -42, 0])
    assert.equal(solidsIn(cap), 1)
    assert.ok(
      pieces.every((piece) => overlap(piece, cap) === 0),
      'in place',
    )
    const round = makeBox([9, -55, 0], [33, -30, 5.1])
    const filled = [...pieces, cap].reduce((sum, shape) => sum + overlap(shape, round), 0)
    const uncut = overlap(baseplate(layout), round)
    assert.ok(filled > 0.9 * uncut, `${filled} of ${uncut}`)
  })

  // No border at the sides, 14 front and back: the side cap is cut off at the plate's edge.
  it('fits a side cap at the left edge', () => {
    const layout = plateLayout({ width: 294, depth: 280, pitch: 42, radius: 4 }, BED)
    const caps = plateCaps(layout)
    const pieces = platePieces(layout).map((piece) => piece.shape)
    const place = capPlaces(layout).find((each) => each.side === 'left')
    const side = caps.find((cap) => cap.side === 'left')
    assert.ok(place !== undefined && side !== undefined)
    const turned = side.shape.clone().rotate(-90, [0, 0, 0], [0, 0, 1])
    const cap = turned.translate([place.x, place.y, 0])
    assert.equal(solidsIn(cap), 1)
    assert.ok(
      pieces.every((piece) => overlap(piece, cap) === 0),
      'in place',
    )
    const round = makeBox([place.x, place.y - 12, 0], [place.x + 12, place.y + 12, 5.1])
    const filled = [...pieces, cap].reduce((sum, shape) => sum + overlap(shape, round), 0)
    const uncut = overlap(baseplate(layout), round)
    assert.ok(filled > 0.9 * uncut, `${filled} of ${uncut}`)
  })
})
