import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { solid, type Mesh, type Solid } from './mesh.ts'

export type { Mesh } from './mesh.ts'

export type Part = { name: string; mesh: Mesh }

/** Parts printed together; the name is what Studio shows on the plate. */
export type Plate = { name: string; parts: Part[] }

/** The X2D's bed, and the gap Studio leaves between plates: a fifth of the bed. */
export const BED = 256
const PLATE_STRIDE = BED * 1.2
export const PART_GAP = 6

/**
 * Saved by Bambu Studio 02.09.02.62 for the X2D 0.4 nozzle, 0.20mm Standard and the Textured PEI
 * plate, and copied into the project unchanged but for the filament, Bambu PLA Basic in white, and
 * two settings that cost no print time to speak of: a precise outer wall and a scarf seam on the
 * outer contour.
 */
const settings = readFileSync(new URL('./x2d-settings.json', import.meta.url))

const STUDIO_VERSION = 'BambuStudio-02.09.02.62'
const MODEL_NAMESPACES = [
  'unit="millimeter" xml:lang="en-US"',
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"',
  'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"',
  'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"',
  'requiredextensions="p"',
].join(' ')
const MODEL_REL = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel'
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>'

const CONTENT_TYPES = `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`

type Placed = { part: Part; solid: Solid; x: number; y: number; file: string }

const escape = (text: string): string => {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Six decimals: a micron is far below what the printer resolves. */
const number = (value: number): string => {
  return String(Math.round(value * 1e6) / 1e6)
}

/** The object ids Studio pairs up: the mesh in its own file, and the object that points at it. */
const ids = (index: number) => {
  return { mesh: 2 * index + 1, object: 2 * index + 2 }
}

/** Studio's fixed UUID tails, with the counter in the first group, as its own files have them. */
const uuid = (counter: number, tail: string): string => {
  return `${counter.toString(16).padStart(8, '0')}-${tail}`
}

const relationships = (targets: string[], type: string): string => {
  const lines = targets.map((target, index) => {
    return ` <Relationship Target="${target}" Id="rel-${index + 1}" Type="${type}"/>`
  })
  return `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${lines.join('\n')}
</Relationships>`
}

/**
 * Studio arranges plates in a square grid, columns along x and rows towards -y, a bed and a
 * fifth apart (BambuStudio PartPlate: LOGICAL_PART_PLATE_GAP).
 */
const plateOrigin = (index: number, count: number): [number, number] => {
  const columns = Math.ceil(Math.sqrt(count))
  const column = index % columns
  const row = Math.floor(index / columns)
  return [column * PLATE_STRIDE, -row * PLATE_STRIDE]
}

/** The parts' indices in rows along x, each row as many as fit the bed's width in turn. */
const rowsOf = (widths: number[]): number[][] => {
  const rows: number[][] = []
  let used = Infinity
  widths.forEach((width, index) => {
    const next = used + PART_GAP + width
    if (next > BED) {
      rows.push([index])
      used = width
      return
    }
    rows[rows.length - 1].push(index)
    used = next
  })
  return rows
}

/** In rows along x, each row centred on the bed, the rows from the back, centred together. */
const placeRows = (plate: Plate, origin: [number, number], first: number): Placed[] => {
  const solids = plate.parts.map((part) => solid(part.mesh))
  const widths = solids.map((each) => each.size[0])
  const rows = rowsOf(widths)
  const depths = rows.map((row) => Math.max(...row.map((index) => solids[index].size[1])))
  const deep = depths.reduce((sum, depth) => sum + depth, 0) + PART_GAP * (rows.length - 1)
  const isTooWide = widths.some((width) => width > BED)
  if (isTooWide || deep > BED) {
    throw new Error(`the parts of plate "${plate.name}" do not fit on the bed`)
  }
  const placed: Placed[] = []
  let back = origin[1] + (BED + deep) / 2
  rows.forEach((row, rowIndex) => {
    const y = back - depths[rowIndex] / 2
    back -= depths[rowIndex] + PART_GAP
    const span = row.reduce((sum, index) => sum + widths[index], 0)
    let left = origin[0] + (BED - span - PART_GAP * (row.length - 1)) / 2
    for (const index of row) {
      const x = left + widths[index] / 2
      left += widths[index] + PART_GAP
      const file = `/3D/Objects/object_${first + index + 1}.model`
      placed.push({ part: plate.parts[index], solid: solids[index], x, y, file })
    }
  })
  return placed
}

const objectFile = (placed: Placed, index: number): string => {
  const vertices = placed.solid.points.map((point) => {
    const [x, y, z] = point.map(number)
    return `     <vertex x="${x}" y="${y}" z="${z}"/>`
  })
  const triangles = placed.solid.triangles.map((corners) => {
    const [a, b, c] = corners
    return `     <triangle v1="${a}" v2="${b}" v3="${c}"/>`
  })
  const id = ids(index).mesh
  const objectUuid = uuid(id << 16, '81cb-4c03-9d28-80fed5dfa1dc')
  return `${XML_HEAD}
<model ${MODEL_NAMESPACES}>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
  <object id="${id}" p:UUID="${objectUuid}" type="model">
   <mesh>
    <vertices>
${vertices.join('\n')}
    </vertices>
    <triangles>
${triangles.join('\n')}
    </triangles>
   </mesh>
  </object>
 </resources>
 <build/>
</model>`
}

const mainModel = (placed: Placed[]): string => {
  const identity = '1 0 0 0 1 0 0 0 1'
  const objects = placed.map((each, index) => {
    const { mesh, object } = ids(index)
    const objectUuid = uuid(index + 1, '61cb-4c03-9d28-80fed5dfa1dc')
    const componentUuid = uuid((index + 1) << 16, 'b206-40ff-9872-83e8017abed1')
    return [
      `  <object id="${object}" p:UUID="${objectUuid}" type="model">`,
      '   <components>',
      `    <component p:path="${each.file}" objectid="${mesh}" p:UUID="${componentUuid}"` +
        ` transform="${identity} 0 0 0"/>`,
      '   </components>',
      '  </object>',
    ].join('\n')
  })
  const items = placed.map((each, index) => {
    const { object } = ids(index)
    const itemUuid = uuid(object, 'b1ec-4553-aec9-835e5b724bb4')
    const position = [each.x, each.y, each.solid.size[2] / 2].map(number).join(' ')
    return (
      `  <item objectid="${object}" p:UUID="${itemUuid}"` +
      ` transform="${identity} ${position}" printable="1"/>`
    )
  })
  return `${XML_HEAD}
<model ${MODEL_NAMESPACES}>
 <metadata name="Application">${STUDIO_VERSION}</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
${objects.join('\n')}
 </resources>
 <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">
${items.join('\n')}
 </build>
</model>`
}

const metadata = (key: string, value: string | number, indent: string): string => {
  return `${indent}<metadata key="${key}" value="${escape(String(value))}"/>`
}

const modelSettings = (plates: Plate[], placed: Placed[]): string => {
  const objects = placed.map((each, index) => {
    const { mesh, object } = ids(index)
    return [
      `  <object id="${object}">`,
      metadata('name', each.part.name, '    '),
      metadata('extruder', 1, '    '),
      `    <part id="${mesh}" subtype="normal_part">`,
      metadata('name', each.part.name, '      '),
      metadata('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1', '      '),
      '    </part>',
      '  </object>',
    ].join('\n')
  })
  let next = 0
  const platesXml = plates.map((plate, plateIndex) => {
    const instances = plate.parts.map(() => {
      const { object } = ids(next)
      next += 1
      return [
        '    <model_instance>',
        metadata('object_id', object, '      '),
        metadata('instance_id', 0, '      '),
        metadata('identify_id', object, '      '),
        '    </model_instance>',
      ].join('\n')
    })
    return [
      '  <plate>',
      metadata('plater_id', plateIndex + 1, '    '),
      metadata('plater_name', plate.name, '    '),
      metadata('locked', 'false', '    '),
      metadata('filament_map_mode', 'Auto For Flush', '    '),
      metadata('filament_maps', 1, '    '),
      ...instances,
      '  </plate>',
    ].join('\n')
  })
  return `${XML_HEAD}
<config>
${objects.join('\n')}
${platesXml.join('\n')}
</config>`
}

/** A Bambu Studio project: every plate with its parts, set up for the X2D and PLA Basic. */
export const projectFile = (plates: Plate[]): Uint8Array => {
  const placed: Placed[] = []
  plates.forEach((plate, index) => {
    const origin = plateOrigin(index, plates.length)
    placed.push(...placeRows(plate, origin, placed.length))
  })
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(relationships(['/3D/3dmodel.model'], MODEL_REL)),
    '3D/3dmodel.model': strToU8(mainModel(placed)),
    '3D/_rels/3dmodel.model.rels': strToU8(
      relationships(
        placed.map((each) => each.file),
        MODEL_REL,
      ),
    ),
    'Metadata/model_settings.config': strToU8(modelSettings(plates, placed)),
    'Metadata/project_settings.config': settings,
  }
  placed.forEach((each, index) => {
    files[each.file.slice(1)] = strToU8(objectFile(each, index))
  })
  return zipSync(files, { level: 6 })
}
