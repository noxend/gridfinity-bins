import { cellsOnBed, heightOf } from '@gridfinity-bins/model/design'
import { CLEARANCE, GRID } from '@gridfinity-bins/model/standard'
import { fitFor } from '@gridfinity-bins/model/fit'
import type { ObjectSize } from '@gridfinity-bins/model/fit'
import { plateLayout, radiusLimitOf } from '@gridfinity-bins/model/plate-layout'
import { PLATE_AREA, PLATE_SIDE, PLATE_STEP } from '@gridfinity-bins/model/plate-layout'
import { SPRING_CLEAR, springGaps } from '@gridfinity-bins/model/plate-layout'
import type { PlateLayout } from '@gridfinity-bins/model/plate-layout'
import type { BuildConfig, Config, PlateConfig } from './api'

const BED = 256

export const maxCellsFor = (pitch: number): number => {
  return cellsOnBed(BED, pitch)
}

export const MIN_UNITS = 2
export const MAX_UNITS = 8

/** The bin's outside size in millimetres. */
const dimensions = (config: Config) => {
  return {
    x: config.nx * config.pitch - CLEARANCE,
    y: config.ny * config.pitch - CLEARANCE,
    z: heightOf(config.units),
  }
}

export const sizeText = (config: Config): string => {
  const size = dimensions(config)
  return `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm`
}

export const titleText = (config: Config): string => {
  const grid = config.pitch === GRID ? '' : `, ${config.pitch} mm grid`
  return `Bin ${config.nx}×${config.ny}, ${config.units}U${grid}`
}

/** The options inside the bin, as words; empty for a plain bin. */
export const optionsText = (config: Config): string => {
  const options = []
  if (config.label) {
    options.push('label shelf')
  }
  if (config.scoop) {
    options.push('scoop')
  }
  if (config.lid) {
    options.push('lid')
  }
  if (config.frame) {
    options.push('grid frame')
  }
  if (config.dividers) {
    options.push('dividers')
  }
  return options.join(', ')
}

/** Dividers and the frame's ridges stand at the lines between cells: one cell has none. */
export const hasSlots = (config: Config): boolean => {
  return config.nx > 1 || config.ny > 1
}

/** The frame is glued on the lid, and its ridges stand between cells. */
export const canHaveFrame = (config: Config): boolean => {
  return config.lid && hasSlots(config)
}

/**
 * The configuration with what it cannot have cut back or turned off: more cells than fit the bed
 * on its grid, dividers in a bin of one cell, a frame without its lid or on one cell.
 */
export const consistent = (config: Config): Config => {
  const maxCells = maxCellsFor(config.pitch)
  const sized = {
    ...config,
    nx: Math.min(config.nx, maxCells),
    ny: Math.min(config.ny, maxCells),
  }
  return {
    ...sized,
    frame: sized.frame && canHaveFrame(sized),
    dividers: sized.dividers && hasSlots(sized),
  }
}

const OPTIONS: (keyof Config)[] = ['label', 'scoop', 'lid', 'frame', 'dividers']

export const sameConfig = (a: Config, b: Config): boolean => {
  const keys: (keyof Config)[] = ['nx', 'ny', 'units', 'pitch', ...OPTIONS]
  return keys.every((key) => a[key] === b[key])
}

export type Fitted = {
  /** The configuration with the size that holds the object; the current one when too big. */
  config: Config
  isTurned: boolean
  isTooBig: boolean
}

/** The bin for a measured object, with the options already chosen; null until all three are in. */
export const fittedConfig = (object: ObjectSize, config: Config): Fitted | null => {
  const sizes = [object.width, object.depth, object.height]
  const isComplete = sizes.every((size) => size > 0)
  if (!isComplete) {
    return null
  }
  const maxCells = maxCellsFor(config.pitch)
  const fit = fitFor(object, config, { maxCells, pitch: config.pitch })
  const isTooBig = fit.nx > maxCells || fit.ny > maxCells || fit.units > MAX_UNITS
  if (isTooBig) {
    return { config, isTurned: fit.isTurned, isTooBig }
  }
  const units = Math.max(MIN_UNITS, fit.units)
  // The object is longer than a cell wherever the bin has more than one: a divider would cross it.
  return {
    config: { ...config, nx: fit.nx, ny: fit.ny, units, dividers: false },
    isTurned: fit.isTurned,
    isTooBig,
  }
}

const toStep = (value: number): number => {
  return Math.floor(value / PLATE_STEP) * PLATE_STEP
}

const layoutOf = (plate: PlateConfig) => {
  return plateLayout(plate, BED)
}

export const maxRadiusFor = (plate: PlateConfig): number => {
  return radiusLimitOf(layoutOf(plate))
}

/** The deepest plate the size limit allows for this width. */
export const maxDepthFor = (width: number): number => {
  return Math.min(PLATE_SIDE, toStep(PLATE_AREA / width))
}

/** The narrowest side: one cell, and with springs the clearance either side of it. */
export const minSideFor = (plate: PlateConfig): number => {
  return plate.pitch + (plate.springs ? 2 * SPRING_CLEAR : 0)
}

/**
 * The plate with what it cannot have cut back: each side from its narrowest to PLATE_SIDE, the
 * depth within the area for its width, the corner within what the border leaves.
 */
export const consistentPlate = (plate: PlateConfig): PlateConfig => {
  const side = (value: number) => {
    return Math.min(Math.max(value, minSideFor(plate)), PLATE_SIDE)
  }
  const width = side(plate.width)
  const depth = Math.min(side(plate.depth), maxDepthFor(width))
  const sized = { ...plate, width, depth }
  return { ...sized, radius: Math.min(plate.radius, maxRadiusFor(sized)) }
}

const count = (value: number, one: string, several: string): string => {
  return `${value} ${value === 1 ? one : several}`
}

export const plateTitle = (plate: PlateConfig): string => {
  const grid = plate.pitch === GRID ? '' : `, ${plate.pitch} mm grid`
  const springs = plate.springs ? ', springs' : ''
  return `Baseplate ${plate.width} × ${plate.depth} mm${grid}${springs}`
}

/** Cells and pieces, short enough for one line. */
export const plateSummary = (plate: PlateConfig): string => {
  const layout = layoutOf(plate)
  const pieces = layout.columns.length * layout.rows.length
  return [`${layout.nx}×${layout.ny} cells`, count(pieces, 'piece', 'pieces')].join(' · ')
}

/** Where the springs go: the model's own rule, so the words match the plate. */
const springsFact = (layout: PlateLayout): string => {
  const { front, side } = springGaps(layout)
  const inset = 'the plate is 0.5 mm in from each wall'
  if (front.length === 0 && side.length === 0) {
    return `No open border with a straight edge to take them, so no springs; ${inset}.`
  }

  let where = 'all round'
  if (side.length === 0) {
    where = 'front and back'
  }
  if (front.length === 0) {
    where = 'at the sides'
  }
  return `Springs ${where} reach 0.75 mm past the walls; ${inset}.`
}

/** What the space gives, in sentences: the cells, the border round them, the pieces. */
export const plateFacts = (plate: PlateConfig): string[] => {
  const layout = layoutOf(plate)
  const { x, y } = layout.border
  const pieces = layout.columns.length * layout.rows.length
  const cells = `${layout.nx}×${layout.ny} cells of ${plate.pitch} mm.`
  let border = `A border of ${x} mm at the sides and ${y} mm front and back.`
  if (x === y) {
    border = `A border of ${x} mm all round.`
  }
  if (x === 0 && y === 0) {
    border = 'No border: the cells fill the space.'
  }
  let print = 'Prints in one piece.'
  if (pieces > 1) {
    print = `Prints in ${pieces} pieces, held together by clips pressed on over the seams.`
  }
  const facts = [cells, border, print]
  if (plate.springs) {
    facts.push(springsFact(layout))
  }
  return facts
}

const PLATE_KEYS: (keyof PlateConfig)[] = ['width', 'depth', 'radius', 'pitch', 'springs']

export const sameBuild = (a: BuildConfig, b: BuildConfig): boolean => {
  if (a.kind === 'bin' && b.kind === 'bin') {
    return sameConfig(a, b)
  }
  if (a.kind === 'baseplate' && b.kind === 'baseplate') {
    return PLATE_KEYS.every((key) => a[key] === b[key])
  }
  return false
}
