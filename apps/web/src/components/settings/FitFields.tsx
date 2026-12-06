import { Button, Description } from '@heroui/react'
import { PLAY } from '@gridfinity-bins/model/fit'
import type { ObjectSize } from '@gridfinity-bins/model/fit'
import { fittedConfig, maxCellsFor, MAX_UNITS, sameConfig } from '../../lib/config'
import type { Fitted } from '../../lib/config'
import { Info } from './Info'
import { LengthField } from './LengthField'
import { ObjectAxes } from './ObjectAxes'
import type { FieldsProps } from './types'

type FitFieldsProps = FieldsProps & {
  object: ObjectSize
  onMeasure: (object: ObjectSize) => void
}

/** What the measured object gets: the bin it fits, too big, or how to measure it. */
const resultOf = (fitted: Fitted | null, pitch: number): string => {
  if (fitted?.isTooBig) {
    const maxCells = maxCellsFor(pitch)
    return `Too big: the largest bin is ${maxCells}×${maxCells} cells, ${MAX_UNITS}U.`
  }

  if (fitted !== null) {
    const size = fitted.config
    const turn = fitted.isTurned ? ', its depth along the bin’s width' : ''
    return `Fits a ${size.nx}×${size.ny} bin, ${size.units}U${turn}.`
  }

  return `Its outside, as measured. It stands on the floor, ${PLAY} mm under the lid.`
}

/** An object's measured size, which sets the bin's size as it is typed. */
export const FitFields = (props: FitFieldsProps) => {
  const { config, object, isDisabled, onChange, onMeasure } = props
  const fitted = fittedConfig(object, config)

  const set = (change: Partial<ObjectSize>) => {
    const next = { ...object, ...change }
    onMeasure(next)

    const nextFit = fittedConfig(next, config)
    if (nextFit !== null && !nextFit.isTooBig) {
      onChange(nextFit.config)
    }
  }

  const result = resultOf(fitted, config.pitch)
  const isElsewhere = fitted !== null && !fitted.isTooBig && !sameConfig(fitted.config, config)

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        <LengthField
          label="Width"
          value={object.width}
          isDisabled={isDisabled}
          onChange={(width) => set({ width })}
        />
        <LengthField
          label="Depth"
          value={object.depth}
          isDisabled={isDisabled}
          onChange={(depth) => set({ depth })}
        />
        <LengthField
          label="Height"
          value={object.height}
          isDisabled={isDisabled}
          onChange={(height) => set({ height })}
        />
      </div>

      <div className="flex items-start gap-2">
        <Description className="flex-1">{result}</Description>
        <Info name="About width, depth and height">
          <ObjectAxes />
          <p className="mt-2">
            Measure the object from outside. The bin may hold it turned, its depth along the bin’s
            width.
          </p>
        </Info>
      </div>

      {isElsewhere && (
        <Button
          size="sm"
          variant="secondary"
          isDisabled={isDisabled}
          onPress={() => onChange(fitted.config)}
        >
          Use this size
        </Button>
      )}
    </div>
  )
}
