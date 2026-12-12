import { isPitch, PITCH_RANGE } from '@gridfinity-bins/model/design'
import type { ObjectSize } from '@gridfinity-bins/model/fit'
import { PLATE_STEP } from '@gridfinity-bins/model/plate-layout'
import { createParser, parseAsFloat, parseAsInteger, parseAsStringLiteral } from 'nuqs'
import type { Config, Mode, PlateConfig } from './api'
import { maxCellsFor, MAX_UNITS, MIN_UNITS } from './config'

/**
 * The page's settings as query parameters, so a link opens the same bin and the same measured
 * object. A value that is missing, out of range or not written as the page writes it reads as
 * the default.
 */

const INTEGER = /^\d+$/
const DECIMAL = /^\d+(\.\d+)?$/

/** A number written plainly, as the page writes it; null for any other text. */
const numberIn = (text: string, pattern: RegExp): number | null => {
  if (!pattern.test(text)) {
    return null
  }
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

const integerIn = (low: number, high: number) => {
  return createParser({
    parse: (text) => {
      const value = numberIn(text, INTEGER)
      if (value === null || value < low || value > high) {
        return null
      }
      return value
    },
    serialize: parseAsInteger.serialize,
  })
}

const parseAsPitch = createParser({
  parse: (text) => {
    const value = numberIn(text, DECIMAL)
    if (value === null || !isPitch(value)) {
      return null
    }
    return value
  },
  serialize: parseAsFloat.serialize,
})

/** Only "true" and "false"; nuqs's own boolean reads any other text as false. */
const parseAsFlag = createParser({
  parse: (text) => {
    if (text === 'true') {
      return true
    }
    if (text === 'false') {
      return false
    }
    return null
  },
  serialize: (value: boolean) => String(value),
})

const parseAsLength = createParser({
  parse: (text) => {
    const value = numberIn(text, DECIMAL)
    if (value === null || value === 0) {
      return null
    }
    return value
  },
  serialize: parseAsFloat.serialize,
})

/** A plate's size or corner: on its half-millimetre step. */
const parseAsHalf = createParser({
  parse: (text) => {
    const value = numberIn(text, DECIMAL)
    if (value === null || !Number.isInteger(value / PLATE_STEP)) {
      return null
    }
    return value
  },
  serialize: parseAsFloat.serialize,
})

const MODES: Mode[] = ['bin', 'baseplate']

/**
 * The parsers, their defaults the bin and the plate the page opens on when the link names none.
 * The cell size is the bin's and the plate's both.
 */
export const queryParsers = (defaults: Config, plate: PlateConfig) => {
  const cells = integerIn(1, maxCellsFor(PITCH_RANGE.low))
  return {
    nx: cells.withDefault(defaults.nx),
    ny: cells.withDefault(defaults.ny),
    units: integerIn(MIN_UNITS, MAX_UNITS).withDefault(defaults.units),
    pitch: parseAsPitch.withDefault(defaults.pitch),
    label: parseAsFlag.withDefault(defaults.label),
    scoop: parseAsFlag.withDefault(defaults.scoop),
    lid: parseAsFlag.withDefault(defaults.lid),
    frame: parseAsFlag.withDefault(defaults.frame),
    dividers: parseAsFlag.withDefault(defaults.dividers),
    width: parseAsLength,
    depth: parseAsLength,
    height: parseAsLength,
    mode: parseAsStringLiteral(MODES).withDefault('bin'),
    w: parseAsHalf.withDefault(plate.width),
    d: parseAsHalf.withDefault(plate.depth),
    r: parseAsHalf.withDefault(plate.radius),
    springs: parseAsFlag.withDefault(plate.springs),
  }
}

type Query = Config & {
  width: number | null
  depth: number | null
  height: number | null
  w: number
  d: number
  r: number
  springs: boolean
}

export const configOf = (query: Query): Config => {
  return {
    nx: query.nx,
    ny: query.ny,
    units: query.units,
    pitch: query.pitch,
    label: query.label,
    scoop: query.scoop,
    lid: query.lid,
    frame: query.frame,
    dividers: query.dividers,
  }
}

/** The measured object; a length not given is NaN, as an empty field. */
export const objectOf = (query: Query): ObjectSize => {
  return {
    width: query.width ?? Number.NaN,
    depth: query.depth ?? Number.NaN,
    height: query.height ?? Number.NaN,
  }
}

/** The object's lengths as parameters; an empty field leaves the link. */
export const objectQuery = (object: ObjectSize) => {
  const orNull = (value: number) => {
    return Number.isNaN(value) ? null : value
  }
  return {
    width: orNull(object.width),
    depth: orNull(object.depth),
    height: orNull(object.height),
  }
}

export const plateOf = (query: Query): PlateConfig => {
  return {
    width: query.w,
    depth: query.d,
    radius: query.r,
    pitch: query.pitch,
    springs: query.springs,
  }
}

export const plateQuery = (plate: PlateConfig) => {
  return {
    w: plate.width,
    d: plate.depth,
    r: plate.radius,
    pitch: plate.pitch,
    springs: plate.springs,
  }
}
