import { Info as InfoIcon } from 'lucide-react'
import { Popover, Tooltip } from '@heroui/react'
import type { ReactNode } from 'react'

// A tooltip opens on hover and keyboard focus only, so a touch screen gets a popover on tap.
// Read once: a tablet that gains a mouse later keeps the popover until the page reloads.
const CAN_HOVER = window.matchMedia('(hover: hover)').matches
const CARD = 'floating w-60 p-3 break-normal'
// The icon is 14 px; the area around it that takes a tap is 26, short of the row below.
const TRIGGER = 'relative text-muted after:absolute after:-inset-1.5'

type InfoProps = {
  /** What the icon is for, read out by a screen reader. */
  name: string
  children: ReactNode
}

/** An info icon that shows its children: on hover with a mouse, on tap on a touch screen. */
export const Info = ({ name, children }: InfoProps) => {
  const icon = <InfoIcon className="size-3.5" />

  if (CAN_HOVER) {
    return (
      <Tooltip delay={150}>
        <Tooltip.Trigger aria-label={name} className={TRIGGER}>
          {icon}
        </Tooltip.Trigger>
        <Tooltip.Content placement="right" showArrow className={CARD}>
          <Tooltip.Arrow />
          {children}
        </Tooltip.Content>
      </Tooltip>
    )
  }

  return (
    <Popover>
      <Popover.Trigger aria-label={name} className={TRIGGER}>
        {icon}
      </Popover.Trigger>
      <Popover.Content placement="top" className={CARD}>
        <Popover.Arrow />
        <Popover.Dialog aria-label={name}>{children}</Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
