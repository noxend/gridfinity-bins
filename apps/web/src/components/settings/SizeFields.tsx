import type { Config } from '../../lib/api'
import { maxCellsFor, MAX_UNITS, MIN_UNITS } from '../../lib/config'
import { PitchField } from './PitchField'
import { SizeSlider } from './SizeSlider'
import type { FieldsProps } from './types'

/** The bin's width and depth in cells, its height in units, and the cell size. */
export const SizeFields = ({ config, isDisabled, onChange }: FieldsProps) => {
  const set = (change: Partial<Config>) => {
    onChange({ ...config, ...change })
  }

  const maxCells = maxCellsFor(config.pitch)

  return (
    <div className="flex flex-col gap-4">
      <SizeSlider
        label="Width"
        value={config.nx}
        min={1}
        max={maxCells}
        unit={['cell', 'cells']}
        isDisabled={isDisabled}
        onChange={(nx) => set({ nx })}
      />
      <SizeSlider
        label="Depth"
        value={config.ny}
        min={1}
        max={maxCells}
        unit={['cell', 'cells']}
        isDisabled={isDisabled}
        onChange={(ny) => set({ ny })}
      />
      <SizeSlider
        label="Height"
        value={config.units}
        min={MIN_UNITS}
        max={MAX_UNITS}
        unit={['U', 'U']}
        isDisabled={isDisabled}
        onChange={(units) => set({ units })}
      />
      <PitchField
        value={config.pitch}
        isDisabled={isDisabled}
        onChange={(pitch) => set({ pitch })}
      />
    </div>
  )
}
