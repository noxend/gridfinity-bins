import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { bin, loadKernel } from '@gridfinity-bins/model'
import { projectFile, type Mesh } from '../src/project-file/index.ts'

let binMesh: Mesh

before(async () => {
  await loadKernel()
  binMesh = bin({ nx: 1, ny: 1, units: 3 }).mesh({ tolerance: 0.01, angularTolerance: 0.1 })
})

const read = (file: Uint8Array): Record<string, string> => {
  const entries = unzipSync(file)
  const text: Record<string, string> = {}
  for (const [name, bytes] of Object.entries(entries)) {
    text[name] = strFromU8(bytes)
  }
  return text
}

const attributes = (xml: string, tag: string): Record<string, string>[] => {
  const found = []
  for (const element of xml.matchAll(new RegExp(`<${tag} ([^>]*?)/?>`, 'g'))) {
    const pairs = [...element[1].matchAll(/([\w:]+)="([^"]*)"/g)]
    found.push(Object.fromEntries(pairs.map((pair) => [pair[1], pair[2]])))
  }
  return found
}

describe('a project with one bin on one plate', () => {
  it('names the plate and the part as Studio reads them', () => {
    const plates = [{ name: '1x1x3', parts: [{ name: 'Bin 1x1x3', mesh: binMesh }] }]
    const files = read(projectFile(plates))
    const config = files['Metadata/model_settings.config']
    const plate = attributes(config, 'metadata').find((each) => each.key === 'plater_name')
    assert.equal(plate?.value, '1x1x3')
    const names = attributes(config, 'metadata').filter((each) => each.key === 'name')
    assert.deepEqual(
      names.map((each) => each.value),
      ['Bin 1x1x3', 'Bin 1x1x3'],
    )
    const instance = attributes(config, 'metadata').find((each) => each.key === 'object_id')
    const item = attributes(files['3D/3dmodel.model'], 'item')[0]
    assert.equal(instance?.value, item.objectid, 'the plate holds the object the build places')
  })

  it('carries the X2D, PETG Basic, 0.20 mm and Textured PEI settings', () => {
    const plates = [{ name: '1x1x3', parts: [{ name: 'Bin', mesh: binMesh }] }]
    const files = read(projectFile(plates))
    const settings = JSON.parse(files['Metadata/project_settings.config'])
    assert.equal(settings.printer_settings_id, 'Bambu Lab X2D 0.4 nozzle')
    assert.equal(settings.print_settings_id, '0.20mm Standard @BBL X2D')
    assert.deepEqual(settings.filament_settings_id, ['Bambu PETG Basic @BBL X2D 0.4 nozzle'])
    assert.equal(settings.curr_bed_type, 'Textured PEI Plate')
  })

  // A mesh Studio has to repair shows a warning and may slice wrong: every edge of a closed
  // surface is shared by exactly two triangles, and a solid without holes has V - E + F = 2.
  it('writes the bin as one closed mesh', () => {
    const plates = [{ name: '1x1x3', parts: [{ name: 'Bin', mesh: binMesh }] }]
    const files = read(projectFile(plates))
    const object = files['3D/Objects/object_1.model']
    const vertices = attributes(object, 'vertex')
    const triangles = attributes(object, 'triangle')
    const edges = new Map<string, number>()
    for (const triangle of triangles) {
      const corners = [triangle.v1, triangle.v2, triangle.v3].map(Number)
      // 3MF Core 4.1.4.1: "The indices v1, v2 and v3 MUST be distinct."
      assert.equal(new Set(corners).size, 3, `triangle ${corners.join(' ')}`)
      for (let side = 0; side < 3; side++) {
        const ends = [corners[side], corners[(side + 1) % 3]].sort((a, b) => a - b)
        const key = ends.join(' ')
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    const open = [...edges.values()].filter((count) => count !== 2)
    assert.equal(open.length, 0, 'edges not shared by two triangles')
    assert.equal(vertices.length - edges.size + triangles.length, 2, 'Euler characteristic')
  })

  it('stands the bin on the bed in the middle of the plate', () => {
    const plates = [{ name: '1x1x3', parts: [{ name: 'Bin', mesh: binMesh }] }]
    const files = read(projectFile(plates))
    const zs = attributes(files['3D/Objects/object_1.model'], 'vertex').map((each) => {
      return Number(each.z)
    })
    const item = attributes(files['3D/3dmodel.model'], 'item')[0]
    const [x, y, z] = item.transform.split(' ').slice(9).map(Number)
    assert.ok(Math.abs(Math.min(...zs) + z) < 1e-5, 'the lowest point is on the bed')
    assert.ok(Math.abs(Math.max(...zs) + z - 24.6) < 1e-3, 'the top is 3U: 3 * 7 + 3.6')
    assert.deepEqual([x, y], [128, 128])
  })
})

describe('a project with several plates', () => {
  // Studio lays plates out in a square grid, a bed and a fifth apart; a part placed elsewhere
  // lands on no plate or on the wrong one.
  it('puts the parts of each plate on that plate', () => {
    const part = { name: 'Bin', mesh: binMesh }
    const names = ['first', 'second', 'third']
    const plates = names.map((name) => ({ name, parts: [part] }))
    const files = read(projectFile(plates))
    const items = attributes(files['3D/3dmodel.model'], 'item')
    const centres = items.map((item) => item.transform.split(' ').slice(9, 11).map(Number))
    assert.deepEqual(centres, [
      [128, 128],
      [128 + 307.2, 128],
      [128, 128 - 307.2],
    ])
    const config = files['Metadata/model_settings.config']
    const platesFound = [...config.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((match) => {
      const values = attributes(match[1], 'metadata')
      const name = values.find((each) => each.key === 'plater_name')?.value
      const object = values.find((each) => each.key === 'object_id')?.value
      return [name, object]
    })
    const objects = items.map((item) => item.objectid)
    assert.deepEqual(
      platesFound,
      names.map((name, index) => [name, objects[index]]),
    )
  })
})

describe('a plate with more parts than one row holds', () => {
  // Twelve bins 41.5 wide: five to a row with 6 between, so rows of 5, 5 and 2, each centred
  // across the bed, the three rows 136.5 deep centred on it from the back.
  it('lays them in rows within the bed', () => {
    const part = { name: 'Bin', mesh: binMesh }
    const plates = [{ name: 'many', parts: Array.from({ length: 12 }, () => part) }]
    const files = read(projectFile(plates))
    const items = attributes(files['3D/3dmodel.model'], 'item')
    const centres = items.map((item) => item.transform.split(' ').slice(9, 11).map(Number))
    const row = [33, 80.5, 128, 175.5, 223]
    assert.deepEqual(centres, [
      ...row.map((x) => [x, 175.5]),
      ...row.map((x) => [x, 128]),
      [104.25, 80.5],
      [151.75, 80.5],
    ])
  })
})
