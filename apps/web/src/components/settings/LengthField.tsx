import { Description, Label, NumberField } from '@heroui/react'
import { MILLIMETRES } from '../../lib/format'

type LengthFieldProps = {
  label: string
  value: number
  /** 1 mm when left out. */
  min?: number
  max?: number
  step?: number
  description?: string
  isDisabled: boolean
  onChange: (value: number) => void
}

/** A length in millimetres, typed or stepped. */
export const LengthField = (props: LengthFieldProps) => {
  return (
    <NumberField
      value={props.value}
      minValue={props.min ?? 1}
      maxValue={props.max}
      step={props.step}
      formatOptions={MILLIMETRES}
      isDisabled={props.isDisabled}
      onChange={props.onChange}
    >
      <Label className="font-normal">{props.label}</Label>
      <NumberField.Group>
        <NumberField.Input className="w-full" />
      </NumberField.Group>
      {props.description && <Description>{props.description}</Description>}
    </NumberField>
  )
}
