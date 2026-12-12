import { PLATE_SIDE, PLATE_STEP } from '@gridfinity-bins/model/plate-layout'
import type { PlateConfig } from '../../lib/api'
import { Description, Label, Switch } from '@heroui/react'
import { maxDepthFor, maxRadiusFor, minSideFor, plateFacts } from '../../lib/config'
import { LengthField } from './LengthField'
import { PitchField } from './PitchField'

type PlateFieldsProps = {
  plate: PlateConfig
  isDisabled: boolean
  onChange: (plate: PlateConfig) => void
}

/** The space a baseplate fills, its corner and its cells, and what that space gives. */
export const PlateFields = ({ plate, isDisabled, onChange }: PlateFieldsProps) => {
  // A cleared field gives NaN; the plate keeps its value until a number is in.
  const set = (change: Partial<PlateConfig>) => {
    const isNumber = Object.values(change).every((value) => !Number.isNaN(value))

    if (isNumber) {
      onChange({ ...plate, ...change })
    }
  }

  const maxRadius = maxRadiusFor(plate)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <LengthField
          label="Width"
          value={plate.width}
          min={minSideFor(plate)}
          max={PLATE_SIDE}
          step={PLATE_STEP}
          isDisabled={isDisabled}
          onChange={(width) => set({ width })}
        />
        <LengthField
          label="Depth"
          value={plate.depth}
          min={minSideFor(plate)}
          max={maxDepthFor(plate.width)}
          step={PLATE_STEP}
          isDisabled={isDisabled}
          onChange={(depth) => set({ depth })}
        />
      </div>

      <LengthField
        label="Corner radius"
        value={plate.radius}
        min={0}
        max={maxRadius}
        step={PLATE_STEP}
        description={`Up to ${maxRadius} mm with this border.`}
        isDisabled={isDisabled}
        onChange={(radius) => set({ radius })}
      />
      <PitchField
        value={plate.pitch}
        isDisabled={isDisabled}
        onChange={(pitch) => set({ pitch })}
      />
      <Switch
        isSelected={plate.springs}
        isDisabled={isDisabled}
        onChange={(springs) => onChange({ ...plate, springs })}
      >
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <div className="flex flex-col">
            <Label className="font-normal">Springs on the edges</Label>
            <Description>
              For a drawer: the size is its inside, and springs along the open border hold the plate
              in place.
            </Description>
          </div>
        </Switch.Content>
      </Switch>

      <div className="flex flex-col gap-1 text-sm text-muted">
        {plateFacts(plate).map((fact) => (
          <p key={fact}>{fact}</p>
        ))}
      </div>
    </div>
  )
}
