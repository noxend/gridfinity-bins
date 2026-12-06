import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { makeBox, measureVolume } from 'replicad'
import { bin, CLEARANCE, GRID, lid, loadKernel } from '../src/index.ts'
import type { BinSize } from '../src/index.ts'
import { endGaps, fitFor, PLAY } from '../fit/fit.ts'
import type { FitOptions, ObjectSize } from '../fit/fit.ts'

before(async () => {
  await loadKernel()
})

// The object stands this far above the floor and in from the front, so its box shares no face
// with the bin.
const LIFT = 0.01

// The room's floor: five 0.2 mm layers over the feet's 4.75.
const FLOOR = 5.75

// The wall under the lid: the plate's edge 2.2 in from the outline and 0.4 for it to rest on.
const WALL_UNDER_LID = 2.6

type Placed = {
  size: BinSize
  options: FitOptions
  object: ObjectSize
  isTurned: boolean
}

/**
 * The object standing on the floor, its play above it: centred across, and from where the wall,
 * its rounded corners or the scoop end at the front. Turned, its depth runs along the width.
 */
const objectBox = (placed: Placed) => {
  const { size, options, object } = placed
  const across = placed.isTurned ? object.depth : object.width
  const along = placed.isTurned ? object.width : object.depth
  const pitch = size.pitch ?? GRID
  const width = size.nx * pitch - CLEARANCE
  const outline = size.ny * pitch - CLEARANCE
  const beside = (width - across) / 2 - WALL_UNDER_LID
  const gap = endGaps(options, size.units, beside).front
  const front = -outline / 2 + gap + LIFT
  const floor = FLOOR + LIFT
  const top = floor + object.height + PLAY
  return makeBox([-across / 2, front, floor], [across / 2, front + along, top])
}

/** How much of the object the bin or its lid takes up. */
const overlap = (placed: Placed): number => {
  const shape = bin(placed.size, placed.options)
  const object = objectBox(placed)
  const inBin = measureVolume(shape.intersect(object.clone()))
  const inLid = measureVolume(lid(placed.size).intersect(object))
  return inBin + inLid
}

const cases: { object: ObjectSize; options: FitOptions; pitch?: number }[] = [
  { object: { width: 100, depth: 45, height: 30 }, options: {} },
  // 35 fits the 36.3 between one cell's tongues.
  { object: { width: 35, depth: 80, height: 12 }, options: {} },
  // A small printer: 76.5 deep fits the 78.3 between the tongues of a bin two cells deep.
  { object: { width: 108.2, depth: 76.5, height: 30 }, options: {} },
  { object: { width: 60, depth: 30, height: 25 }, options: { label: true, scoop: true } },
  // 3 x 2 cells of 42, 2 x 1 of 60.
  { object: { width: 100, depth: 45, height: 30 }, options: {}, pitch: 60 },
]

describe('the bin picked for a measured object', () => {
  for (const { object, options, pitch } of cases) {
    const sides = `${object.width} x ${object.depth} x ${object.height}`
    const name = `${sides} at ${pitch ?? GRID} ${JSON.stringify(options)}`
    it(`holds ${name} under the lid, and a bin one smaller any way does not`, () => {
      const fit = fitFor(object, options, { pitch })
      const size = { nx: fit.nx, ny: fit.ny, units: fit.units, pitch }
      const placed = { size, options, object, isTurned: fit.isTurned }
      assert.equal(overlap(placed), 0, `fits in ${JSON.stringify(fit)}`)
      const smaller = [
        { ...size, nx: size.nx - 1 },
        { ...size, ny: size.ny - 1 },
        { ...size, units: size.units - 1 },
      ]
      for (const each of smaller) {
        if (each.nx < 1 || each.ny < 1 || each.units < 2) {
          continue
        }
        const taken = overlap({ ...placed, size: each })
        assert.ok(taken > 0, `does not fit in ${JSON.stringify(each)}`)
      }
    })
  }

  // Ribs 3.8 in would have taken 84.6 of the 84 two cells give.
  it('puts a 108.2 x 76.5 x 30 printer in a 3 x 2 bin of 6U', () => {
    const fit = fitFor({ width: 108.2, depth: 76.5, height: 30 }, {})
    assert.deepEqual(fit, { nx: 3, ny: 2, units: 6, isTurned: false })
  })

  it('turns the object when that takes fewer cells', () => {
    const fit = fitFor({ width: 60, depth: 30, height: 25 }, { label: true, scoop: true })
    assert.equal(fit.isTurned, true)
  })

  // Turned, 240 x 30 with the label shelf takes 1 x 7 cells: fewer, but past the largest bin.
  it('keeps the object as measured when turning it takes more than maxCells', () => {
    const fit = fitFor({ width: 240, depth: 30, height: 10 }, { label: true }, { maxCells: 6 })
    assert.deepEqual(fit, { nx: 6, ny: 2, units: 3, isTurned: false })
  })
})
