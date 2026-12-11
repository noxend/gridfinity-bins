import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { makeBox, measureVolume, type Shape3D } from 'replicad'
import { bin, dividers, lid, loadKernel } from '../src/index.ts'
import type { BinOptions, BinSize } from '../src/index.ts'
import { facesAlongY, openEdges, widthsAt } from './mesh.ts'

// Expected numbers come from the Gridfinity Design Reference v5 drawing for the feet, from the
// stacking lip in gridfinity-rebuilt-openscad for the rim, and from the requirement written at
// each test for the rest, not from the code's constants, so a wrong constant fails here.
const TOLERANCE = 0.02

const assertNear = (actual: number | undefined, expected: number, label: string) => {
  assert.ok(actual !== undefined, `${label}: no face at this height`)
  assert.ok(Math.abs(actual - expected) <= TOLERANCE, `${label}: ${actual}, expected ${expected}`)
}

const overlap = (a: Shape3D, b: Shape3D): number => {
  return measureVolume(a.clone().intersect(b.clone()))
}

before(async () => {
  await loadKernel()
})

describe('a 1x1x4 bin', () => {
  const size = { nx: 1, ny: 1, units: 4 }

  // The foot: 35.6 at the bottom, 45 degrees out for 0.8, straight for 1.8, 45 degrees out for
  // 2.15 to 41.5.
  it('has the standard foot profile', () => {
    const shape = bin(size)
    const foot = [
      { z: 0.05, width: 35.7 },
      { z: 0.4, width: 36.4 },
      { z: 1.7, width: 37.2 },
      { z: 3.6, width: 39.2 },
      { z: 4.7, width: 41.4 },
    ]
    for (const level of foot) {
      assertNear(widthsAt(shape, level.z)[0], level.width, `foot at z ${level.z}`)
    }
  })

  // A 4U bin's rim ends 3.6 over 28: the stacking lip's 4.4 less a flat 0.8 wide. Its walls are
  // 1.2 up to 16.35, then 2.6 from 17.75 up to the lid; the thick wall is read 15 off the middle
  // of a side, past the recess.
  it('has our walls', () => {
    const shape = bin(size)
    assertNear(shape.boundingBox.depth, 31.6, 'height')
    assert.deepEqual(widthsAt(shape, 16.3).slice(0, 2), [41.5, 39.1])

    const beside = shape.clone().translate([0, -15, 0])
    assert.deepEqual(widthsAt(beside, 17.8).slice(0, 2), [41.5, 36.3])
  })

  // A bin stacked on the rim has its bottom at 27.65. The lid's top is 0.9 under that, room for
  // the frame's web of 0.4, 0.2 of glue and 0.3 clear. Its plate is seven layers of 0.2 and lies
  // on the ledge at 25.35, where the wall's 2.6 steps out to the rim's 1.9. Read 15 off the
  // middle of a side, past the recess.
  it('carries the lid on a ledge, under a bin stacked on the rim', () => {
    const post = bin(size).translate([0, -15, 0])
    assert.deepEqual(widthsAt(post, 25.3).slice(0, 2), [41.5, 36.3])
    assert.deepEqual(widthsAt(post, 25.4).slice(0, 2), [41.5, 37.7])

    const cover = lid(size)
    assert.equal(facesAlongY(cover, 25.3).length, 4, 'under the plate, two flaps')
    assert.equal(facesAlongY(cover, 25.4).length, 2, 'the plate from flap to flap')
    assertNear(cover.boundingBox.bounds[1][2], 26.75, 'the lid top')
  })

  // Each foot is hollow down to 1.4, seven layers of 0.2. The hollow's wall is 3.35 in from the
  // cell, 1.2 inside the foot's straight band, up to 4.0; from there it leans out at 45 degrees
  // to the 2.6 of the wall above, which it reaches at the foot's top, 4.75.
  it('hollows each foot', () => {
    const shape = bin(size)
    assert.equal(facesAlongY(shape, 1.35).length, 2, 'solid under the hollow')

    const levels = [
      { z: 1.45, faces: [-18.6, -17.4, 17.4, 18.6] },
      { z: 2.5, faces: [-18.6, -17.4, 17.4, 18.6] },
      { z: 3.95, faces: [-19.95, -17.4, 17.4, 19.95] },
      { z: 4.7, faces: [-20.7, -18.1, 18.1, 20.7] },
    ]

    for (const level of levels) {
      const faces = facesAlongY(shape, level.z)
      assert.equal(faces.length, 4, `faces at z ${level.z}: ${faces}`)
      level.faces.forEach((y, index) => assertNear(faces[index], y, `z ${level.z}, face ${index}`))
    }
  })

  // A bead of radius 1 runs along each tongue, its axis 3.5 under the ledge at 21.85, and the
  // flap's groove is 0.5 higher: the lid presses on the beads' underside, from where a bead
  // reaches the flap at 21.19 up to its axis, and meets the bin nowhere else.
  it('takes the lid with a snap', () => {
    const pressed = bin(size).intersect(lid(size))
    const preload = measureVolume(pressed)
    assert.ok(preload > 0.5 && preload < 3, `the lid presses into the bin by ${preload} mm3`)

    const [low, high] = pressed.boundingBox.bounds
    assert.ok(low[2] > 21.15 && high[2] < 21.85, `it presses from z ${low[2]} to ${high[2]}`)
  })

  // The rim's slope is the stacking lip's, which ends 4.4 over 28; a foot is 4.75 tall, so a
  // bin stacked on the rim has its bottom 0.35 under 28.
  it('takes a bin of the same footprint stacked on it', () => {
    const lower = bin(size)
    const at = (z: number) => overlap(lower, bin(size).translate([0, 0, z]))
    assert.equal(at(28 - 0.35), 0)
    assert.ok(at(28 - 0.4) > 0, 'it rests on the rim, not lower')
  })
})

describe('dividers', () => {
  const sizes: BinSize[] = [
    { nx: 2, ny: 2, units: 4 },
    { nx: 3, ny: 2, units: 3 },
    { nx: 3, ny: 2, units: 3, pitch: 60 },
    { nx: 2, ny: 1, units: 2 },
  ]
  const variants: BinOptions[] = [{ dividers: true }, { label: true, scoop: true, dividers: true }]
  for (const size of sizes) {
    for (const options of variants) {
      const pitch = size.pitch ?? 42
      const named = `${size.nx}x${size.ny}x${size.units} at ${pitch} ${JSON.stringify(options)}`
      it(`stand in the slots of ${named}, cross each other and clear the lid`, () => {
        const shape = bin(size, options)
        const cover = lid(size, options)
        const parts = dividers(size)
        assert.equal(parts.length, size.nx - 1 + size.ny - 1)
        for (const [index, part] of parts.entries()) {
          assert.equal(overlap(part, shape), 0, `divider ${index} in the bin`)
          assert.equal(overlap(part, cover), 0, `divider ${index} under the lid`)
          for (const other of parts.slice(index + 1)) {
            assert.equal(overlap(part, other), 0, `divider ${index} where it crosses`)
          }
        }
      })

      // The lid holds each divider's top in every cell it crosses: pushed 0.5 aside, past the
      // slot's play of 0.15, a divider runs into it there. The lid touches the bin only where it
      // snaps on, as the lid without dividers does, whichever way round it is put on.
      it(`has the lid hold the dividers of ${named}`, () => {
        const shape = bin(size, options)
        const cover = lid(size, options)
        const snap = overlap(shape, lid(size))
        const turns = size.nx === size.ny ? [0, 90, 180, 270] : [0, 180]
        for (const turn of turns) {
          const turned = cover.clone().rotate(turn, [0, 0, 0], [0, 0, 1])
          assert.ok(Math.abs(overlap(shape, turned) - snap) < 1e-3, `the lid turned ${turn}`)
        }
        for (const [index, part] of dividers(size).entries()) {
          const isAlongY = index < size.nx - 1
          const cells = isAlongY ? size.ny : size.nx
          for (let cell = 0; cell < cells; cell++) {
            const low = (cell - cells / 2) * pitch
            const high = low + pitch
            const box = isAlongY
              ? makeBox([-500, low, -1], [500, high, 100])
              : makeBox([low, -500, -1], [high, 500, 100])
            for (const push of [-0.5, 0.5]) {
              const offset: [number, number, number] = isAlongY ? [push, 0, 0] : [0, push, 0]
              const pushed = part.clone().translate(offset).intersect(box)
              assert.ok(overlap(pushed, cover) > 0, `divider ${index} cell ${cell} pushed ${push}`)
            }
          }
        }
      })
    }
  }

  // Ribs 1.2 wide stand either side of each line between cells, 1.9 apart, 3.8 in from the
  // outline: the 1.6 divider has 0.15 a side. Between them the wall is as thick as the tongue,
  // 2.6, all the way down, so the slot is 1.2 deep everywhere.
  it('are held by ribs', () => {
    const shape = bin({ nx: 2, ny: 1, units: 4 }, { dividers: true })
    const backWall = (42 - 0.5) / 2
    const across = (inset: number) => {
      const moved = shape.clone().translate([0, inset - backWall, 0])
      return widthsAt(moved, 10).slice(-2)
    }
    assert.equal(across(1.5).at(-1), 4.3, 'solid behind the slot')
    assert.equal(across(2.5).at(-1), 4.3, 'solid behind the slot')
    assert.deepEqual(across(2.7), [4.3, 1.9])
    assert.deepEqual(across(3.7), [4.3, 1.9])
    assert.ok(across(3.9)[1] > 10, 'the ribs end 3.8 in')
  })
})

describe('a 1x1x3 bin with a label shelf and a scoop', () => {
  // A 3U bin is 24.6 tall, its tongues' top 18.35; its walls are 1.2 thick from the floor at
  // 5.75 up to 9.35 and 2.6 from 10.75, so their inner faces are at y = +-19.55, then +-18.15.
  // Each foot is hollow down to 1.4.
  const options: BinOptions = { label: true, scoop: true }
  const back = (shape: Shape3D, z: number) => facesAlongY(shape, z).at(-2)
  const front = (shape: Shape3D, z: number) => facesAlongY(shape, z)[1]

  // Its top level with the tongues' top, 13 deep from the wall, a 1.2 edge, then 36 degrees.
  it('has the shelf along the back wall', () => {
    const shape = bin({ nx: 1, ny: 1, units: 3 }, options)
    const slope = Math.tan((36 * Math.PI) / 180)
    const tip = 18.15 - 13
    const levels = [
      { z: 18.25, y: tip, what: 'the shelf top' },
      { z: 17.25, y: tip, what: 'the edge at the tip' },
      { z: 10, y: tip + (17.15 - 10) / slope, what: 'the underside' },
      { z: 7.5, y: tip + (17.15 - 7.5) / slope, what: 'the underside over the thin wall' },
      { z: 5.9, y: 19.55, what: 'the wall under the shelf' },
    ]
    for (const level of levels) {
      assertNear(back(shape, level.z), level.y, `${level.what} at z ${level.z}`)
    }
  })

  // A quarter round of 12 from the floor of the foot up to the tongue's face, the thin wall
  // under the tongue filled.
  it('has the scoop along the front wall', () => {
    const shape = bin({ nx: 1, ny: 1, units: 3 }, options)
    const centre = { y: -18.15 + 12, z: 1.4 + 12 }
    for (const z of [2, 3, 6.5, 8, 11, 13]) {
      const y = centre.y - Math.sqrt(144 - (centre.z - z) ** 2)
      assertNear(front(shape, z), y, `scoop at z ${z}`)
    }
    assertNear(front(shape, 15.5), -18.15, 'the wall over the scoop')
  })

  // A 6U bin's tongues end at 39.35 and its other walls are thin up to 30.35; the scoop's round
  // ends at 13.4.
  it('has a flat front wall from the scoop to the top of the tongue', () => {
    const shape = bin({ nx: 1, ny: 1, units: 6 }, { scoop: true })

    for (const z of [14, 20, 29, 31, 34, 39.2]) {
      assertNear(front(shape, z), -18.15, `the front wall at z ${z}`)
    }

    assertNear(back(shape, 20), 19.55, 'the back wall, still thin')
  })

  it('has the thin wall at the floor, as from 4U up', () => {
    const shape = bin({ nx: 1, ny: 1, units: 3 })
    assert.deepEqual(widthsAt(shape, 9.3).slice(0, 2), [41.5, 39.1])

    const beside = shape.clone().translate([0, -15, 0])
    assert.deepEqual(widthsAt(beside, 10.8).slice(0, 2), [41.5, 36.3])
  })

  it('still takes the lid and a bin stacked on it', () => {
    const size = { nx: 1, ny: 1, units: 3 }
    const shape = bin(size, options)
    const preload = overlap(shape, lid(size))
    assert.ok(preload > 0.5 && preload < 3, `the lid presses in by ${preload} mm3`)
    assert.equal(overlap(shape, bin(size).translate([0, 0, 21 - 0.35])), 0)
  })
})

describe('every corner of the range', () => {
  const sizes: BinSize[] = [
    { nx: 1, ny: 1, units: 2 },
    { nx: 1, ny: 6, units: 2 },
    { nx: 6, ny: 1, units: 8 },
    { nx: 6, ny: 6, units: 8 },
    { nx: 1, ny: 1, units: 2, pitch: 60 },
    { nx: 4, ny: 4, units: 8, pitch: 60 },
  ]
  const variants: BinOptions[] = [{}, { label: true, scoop: true, dividers: true }]
  for (const size of sizes) {
    for (const options of variants) {
      const pitch = size.pitch ?? 42
      const named = `${size.nx}x${size.ny}x${size.units} at ${pitch} ${JSON.stringify(options)}`
      it(`builds ${named} and its lid as closed solids`, () => {
        const shape = bin(size, options)
        assert.equal(shape.solids.length, 1, 'solids')
        assert.equal(openEdges(shape), 0)
        assertNear(shape.boundingBox.width, size.nx * pitch - 0.5, 'width')
        assertNear(shape.boundingBox.height, size.ny * pitch - 0.5, 'depth')
        const cover = lid(size, options)
        assert.equal(cover.solids.length, 1, 'lid solids')
        assert.equal(openEdges(cover), 0, 'lid open edges')
      })
    }
  }
})

// A nail goes in under the tip of a flap to lift the lid: the bin leaves a gap there, 1.2 deep
// and 1.5 tall, on every height, the 2U bin's foot just under its flaps included. The flap sits
// in the middle of its side; on an even count that is over the gap between two feet, so the
// nail goes in `along` to one side of it, under the flap still.
describe('a nail under the lid', () => {
  const nailUnder = (size: BinSize, side: 'front' | 'left', along: number): Shape3D => {
    const cover = lid(size)
    const tip = cover.boundingBox.bounds[0][2]
    const { width, height: depth } = cover.boundingBox
    if (side === 'front') {
      return makeBox([-3, -depth / 2, tip - 1.5], [3, -depth / 2 + 1.2, tip])
    }
    return makeBox([-width / 2, along - 3, tip - 1.5], [-width / 2 + 1.2, along + 3, tip])
  }
  const cases: { size: BinSize; side: 'front' | 'left'; along: number }[] = [
    { size: { nx: 1, ny: 1, units: 2 }, side: 'front', along: 0 },
    { size: { nx: 1, ny: 1, units: 3 }, side: 'front', along: 0 },
    { size: { nx: 1, ny: 1, units: 4 }, side: 'front', along: 0 },
    { size: { nx: 1, ny: 5, units: 2 }, side: 'left', along: 0 },
    { size: { nx: 1, ny: 6, units: 2 }, side: 'left', along: 3.5 },
  ]
  for (const { size, side, along } of cases) {
    it(`fits under the ${side} flap of a ${size.nx}x${size.ny}x${size.units} bin`, () => {
      const nail = nailUnder(size, side, along)
      assert.equal(overlap(nail, bin(size)), 0, 'nail in the bin')
      assert.equal(overlap(nail, lid(size)), 0, 'nail in the lid')
    })
  }
})

describe('dividers on a 60 mm grid', () => {
  // A 3x2 bin's lines between cells are 30 either side of the middle along x, and 0 along y.
  it('stand at the lines between cells', () => {
    const parts = dividers({ nx: 3, ny: 2, units: 3, pitch: 60 })
    const centre = (index: number) => parts[index].boundingBox.center
    assertNear(centre(0)[0], -30, 'the first along y')
    assertNear(centre(1)[0], 30, 'the second along y')
    assertNear(centre(2)[1], 0, 'the one along x')
  })
})

describe('a 2x2x3 bin on a 60 mm grid', () => {
  const size = { nx: 2, ny: 2, units: 3, pitch: 60 }

  // Each cell is 59.5 at the top of its foot, the cells' middles 60 apart, the foot's profile
  // the standard one: 2.95 in at the bottom, 2.15 in along its straight band, hollow 3.35 in
  // from the cell, as in a cell of 42. Read through the middle of one column of cells.
  it('has a standard hollow foot under each cell', () => {
    const shape = bin(size)
    assertNear(shape.boundingBox.width, 119.5, 'width')
    const column = shape.clone().translate([-30, 0, 0])
    const bottom = facesAlongY(column, 0.05)
    const band = facesAlongY(column, 2.5)
    const hollow = [-57.6, -56.4, -3.6, -2.4, 2.4, 3.6, 56.4, 57.6]
    const expected = [
      { faces: bottom, edges: [-56.85, -3.15, 3.15, 56.85], level: 'z 0.05' },
      { faces: band, edges: hollow, level: 'z 2.5' },
    ]
    for (const { faces, edges, level } of expected) {
      assert.equal(faces.length, edges.length, `faces at ${level}: ${faces}`)
      edges.forEach((edge, index) => assertNear(faces[index], edge, `${level}, face ${index}`))
    }
  })

  it('takes its lid with a snap and a bin stacked on it', () => {
    const shape = bin(size)
    const preload = overlap(shape, lid(size))
    assert.ok(preload > 0.5 && preload < 3, `the lid presses in by ${preload} mm3`)
    assert.equal(overlap(shape, bin(size).translate([0, 0, 21 - 0.35])), 0)
    assert.ok(overlap(shape, bin(size).translate([0, 0, 21 - 0.4])) > 0, 'it sinks no deeper')
  })
})
