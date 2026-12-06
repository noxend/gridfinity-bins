import type { Config } from '../../lib/api'
import { canHaveFrame, hasSlots } from '../../lib/config'
import { Option } from './Option'
import type { FieldsProps } from './types'

/** What the bin has besides its walls: a label shelf, a scoop, a lid, a grid, dividers. */
export const InsideFields = ({ config, isDisabled, onChange }: FieldsProps) => {
  const set = (change: Partial<Config>) => {
    onChange({ ...config, ...change })
  }

  return (
    <div className="flex flex-col gap-2">
      <Option
        label="Label shelf"
        about={{
          feature: 'label',
          description: 'A shelf along the back wall, for 12 mm label tape.',
        }}
        isSelected={config.label}
        isDisabled={isDisabled}
        onChange={(label) => set({ label })}
      />
      <Option
        label="Scoop"
        about={{
          feature: 'scoop',
          description: 'A rounded front wall, so small parts slide out with a finger.',
        }}
        isSelected={config.scoop}
        isDisabled={isDisabled}
        onChange={(scoop) => set({ scoop })}
      />
      <Option
        label="Lid"
        about={{
          feature: 'lid',
          description: 'A lid that snaps onto the bin with a flap down each side.',
        }}
        isSelected={config.lid}
        isDisabled={isDisabled}
        onChange={(lid) => set({ lid })}
      />
      <Option
        label="Grid on lid"
        about={{
          feature: 'frame',
          description:
            'Glued on the lid, so a smaller bin stands on it. Needs the lid and two cells or more.',
        }}
        isSelected={config.frame}
        isDisabled={isDisabled || !canHaveFrame(config)}
        onChange={(frame) => set({ frame })}
      />
      <Option
        label="Dividers"
        about={{
          feature: 'dividers',
          description:
            'Ribs between the cells and walls that slide into them. Two cells or more.',
        }}
        isSelected={config.dividers}
        isDisabled={isDisabled || !hasSlots(config)}
        onChange={(dividers) => set({ dividers })}
      />
    </div>
  )
}
