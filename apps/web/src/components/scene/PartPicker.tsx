import { ToggleButton, ToggleButtonGroup } from '@heroui/react'
import type { Key } from '@heroui/react'
import type { Part } from '../../lib/api'
import { partLabel } from '../../lib/parts'

export type PartPickerProps = {
  parts: Part[]
  shown: string
  onShow: (stem: string) => void
}

/** One button per part, for the few a phone's width holds. */
export const PartPicker = ({ parts, shown, onShow }: PartPickerProps) => {
  const pick = (keys: Set<Key>) => {
    const [key] = keys

    if (key !== undefined) {
      onShow(String(key))
    }
  }

  return (
    <ToggleButtonGroup
      aria-label="Parts"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[shown]}
      onSelectionChange={pick}
    >
      {parts.map((part) => (
        <ToggleButton key={part.stem} id={part.stem}>
          {partLabel(part)}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
