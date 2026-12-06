import { ListBox, Select } from '@heroui/react'
import type { Key } from '@heroui/react'
import { partLabel } from '../../lib/parts'
import type { PartPickerProps } from './PartPicker'

/** The parts in a list, for more than a phone's width of buttons. */
export const PartSelect = ({ parts, shown, onShow }: PartPickerProps) => {
  const pick = (key: Key | null) => {
    if (key !== null) {
      onShow(String(key))
    }
  }

  return (
    <Select aria-label="Part" value={shown} onChange={pick} className="w-40">
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>

      <Select.Popover className="floating">
        <ListBox>
          {parts.map((part) => (
            <ListBox.Item key={part.stem} id={part.stem} textValue={partLabel(part)}>
              {partLabel(part)}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  )
}
