import { Label, Slider } from '@heroui/react'

type SizeSliderProps = {
  label: string
  value: number
  min: number
  max: number
  /** The unit's name for one and for several. */
  unit: [string, string]
  isDisabled: boolean
  onChange: (value: number) => void
}

/** A whole number of cells or units on a slider, the count and its unit beside the label. */
export const SizeSlider = (props: SizeSliderProps) => {
  const change = (value: number | number[]) => {
    if (typeof value === 'number') {
      props.onChange(value)
    }
  }

  const [one, several] = props.unit
  const unitName = props.value === 1 ? one : several

  return (
    <Slider
      value={props.value}
      minValue={props.min}
      maxValue={props.max}
      isDisabled={props.isDisabled}
      onChange={change}
    >
      <Label className="font-normal">{props.label}</Label>
      <Slider.Output>
        {props.value}
        <span className="text-muted"> {unitName}</span>
      </Slider.Output>
      <Slider.Track>
        <Slider.Fill />
        <Slider.Steps />
        <Slider.Thumb />
      </Slider.Track>
    </Slider>
  )
}
