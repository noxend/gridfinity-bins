import { RotateCcw } from 'lucide-react'
import { Button, Label, NumberField } from '@heroui/react'
import { useRef } from 'react'
import { PITCH_RANGE } from '@gridfinity-bins/model/design'
import { GRID } from '@gridfinity-bins/model/standard'
import { MILLIMETRES } from '../../lib/format'
import { CellDiagram } from './CellDiagram'
import { Info } from './Info'

type PitchFieldProps = {
  value: number
  isDisabled: boolean
  onChange: (value: number) => void
}

/** The grid's pitch in mm, with a button in the field that puts the standard one back. */
export const PitchField = (props: PitchFieldProps) => {
  const input = useRef<HTMLInputElement>(null)

  // The reset button goes once pressed, so the field keeps the focus.
  const reset = () => {
    props.onChange(GRID)
    input.current?.focus()
  }

  const change = (value: number) => {
    if (!Number.isNaN(value)) {
      props.onChange(value)
    }
  }

  return (
    <NumberField
      value={props.value}
      minValue={PITCH_RANGE.low}
      maxValue={PITCH_RANGE.high}
      step={PITCH_RANGE.step}
      formatOptions={MILLIMETRES}
      isDisabled={props.isDisabled}
      onChange={change}
    >
      <div className="flex items-center gap-2">
        <Label className="font-normal">Cell size</Label>
        <Info name="About the cell size">
          <CellDiagram />
          <p className="mt-2">
            The size of one grid cell. The Gridfinity standard is {GRID}
            {' '}mm. Set your own to match a baseplate with cells of another size.
          </p>
        </Info>
      </div>

      {/* The group lays out its own stepper buttons only; this column takes the reset. */}
      <NumberField.Group className="grid-cols-[1fr_auto]">
        <NumberField.Input ref={input} className="w-full" />
        {props.value !== GRID && (
          // The field's own buttons take its slots; null keeps this one out of them.
          <Button
            slot={null}
            isIconOnly
            size="sm"
            variant="ghost"
            className="mr-0.5"
            aria-label={`Reset to ${GRID} mm`}
            isDisabled={props.isDisabled}
            onPress={reset}
          >
            <RotateCcw />
          </Button>
        )}
      </NumberField.Group>
    </NumberField>
  )
}
