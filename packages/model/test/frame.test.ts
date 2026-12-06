import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { iterTopo, measureVolume, type Shape3D } from 'replicad'
import { bin, frame, lid, loadKernel } from '../src/index.ts'
import type { BinSize } from '../src/index.ts'

before(async () => {
  await loadKernel()
})

const overlap = (a: Shape3D, b: Shape3D): number => {
  return measureVolume(a.clone().intersect(b.clone()))
}

const solidsIn = (shape: Shape3D): number => {
  return [...iterTopo(shape.wrapped, 'solid')].length
}

/** The frame of a size that has one, so the tests need no null check each time. */
const frameOf = (size: BinSize): Shape3D => {
  const made = frame(size)
  assert.ok(made !== null, `a ${size.nx}x${size.ny} lid has a frame`)
  return made
}

describe('the grid frame on a lid', () => {
  const sizes = [
    { nx: 2, ny: 3, units: 4, pitch: 42 },
    { nx: 1, ny: 3, units: 3, pitch: 42 },
    { nx: 2, ny: 2, units: 3, pitch: 60 },
  ]
  for (const size of sizes) {
    const name = `${size.nx}x${size.ny}x${size.units} at ${size.pitch}`
    const small = { nx: 1, ny: 1, units: 3, pitch: size.pitch }
    // Where a bin stacked on the rim has its bottom: 0.35 under 7 a unit, a foot's 4.75 on a
    // slope that ends 4.4 over it.
    const onRim = 7 * size.units - 0.35
    const corner = {
      x: (-(size.nx - 1) / 2) * size.pitch,
      y: (-(size.ny - 1) / 2) * size.pitch,
    }

    it(`${name}: lies on the lid's top, clear of the lid and the bin`, () => {
      const grid = frameOf(size)
      const lidTop = lid(size).boundingBox.bounds[1][2]
      assert.ok(Math.abs(grid.boundingBox.bounds[0][2] - lidTop) < 0.01, 'on the lid')
      assert.equal(overlap(grid, lid(size)), 0)
      assert.equal(overlap(grid, bin(size)), 0)
    })

    it(`${name}: prints as one piece`, () => {
      assert.equal(solidsIn(frameOf(size)), 1)
    })

    // The frame is glued on: a glue film just under 0.2 lifts it, and the bin still rests on
    // the rim.
    it(`${name}: a bin of the same size still stacks on the rim over a glued frame`, () => {
      const stacked = bin(size).translate([0, 0, onRim])
      const glued = frameOf(size).translate([0, 0, 0.19])
      assert.equal(overlap(glued, stacked), 0)
    })

    it(`${name}: a 1x1 bin seats in a socket 0.2 under the rim's height`, () => {
      const grid = frameOf(size)
      const seated = bin(small).translate([corner.x, corner.y, onRim - 0.2])
      assert.equal(overlap(grid, seated), 0)
      const lower = bin(small).translate([corner.x, corner.y, onRim - 0.25])
      assert.ok(overlap(grid, lower) > 0, 'it rests on the frame, not lower')
    })
  }

  // The frame has no rim outside its edge sockets: the bin's walls above the lid hold a small
  // bin there from sliding off, on every side and in the middle of it too. Over the glued frame
  // an edge socket's bin rests on the wall's top, as a bin of the same size does.
  it('3x3x4: a 1x1 bin in the middle socket of each side is held from sliding outward', () => {
    const size = { nx: 3, ny: 3, units: 4, pitch: 42 }
    const small = { nx: 1, ny: 1, units: 4, pitch: size.pitch }
    const z = 28 - 0.35
    const glued = frameOf(size).translate([0, 0, 0.19])
    const base = bin(size).fuse(lid(size)).fuse(glued)
    const sides = [
      { name: 'front', x: 0, y: -1 },
      { name: 'back', x: 0, y: 1 },
      { name: 'left', x: -1, y: 0 },
      { name: 'right', x: 1, y: 0 },
    ]
    for (const side of sides) {
      const at = (slide: number): Shape3D => {
        const x = side.x * (size.pitch + slide)
        const y = side.y * (size.pitch + slide)
        return bin(small).translate([x, y, z])
      }
      assert.equal(overlap(at(0), base), 0, `${side.name}: seats`)
      const blocked = overlap(at(1), base)
      assert.ok(blocked > 10, `${side.name}: 1 mm out meets ${blocked.toFixed(1)} mm3`)
    }
  })

  it('is none on a lid of one cell', () => {
    assert.equal(frame({ nx: 1, ny: 1, units: 4 }), null)
  })
})
