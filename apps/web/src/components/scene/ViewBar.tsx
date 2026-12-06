import { Expand } from 'lucide-react'
import { Button, Toolbar } from '@heroui/react'
import { useRef } from 'react'
import { useFits } from '../../hooks/useFits'
import type { Build } from '../../lib/api'
import { freeArea } from '../../lib/inset'
import type { Inset } from '../../lib/inset'
import { PartPicker } from './PartPicker'
import { PartSelect } from './PartSelect'

// Past this many parts a list holds them, as it does when the buttons are wider than the room
// beside the panel.
const MAX_BUTTONS = 5

type ViewBarProps = {
  built: Build
  /** The stem of the part in view. */
  shown: string
  inset: Inset
  onShow: (stem: string) => void
  onFit: () => void
}

/** The bar under the model that picks the part in view and frames it. */
export const ViewBar = ({ built, shown, inset, onShow, onFit }: ViewBarProps) => {
  const parts = built.parts

  const area = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const hasRoom = useFits(area, bar)

  const hasChoice = parts.length > 1
  const hasButtons = hasChoice && parts.length <= MAX_BUTTONS && hasRoom
  const hasList = hasChoice && !hasButtons

  return (
    <div ref={area} className="bottom-actions" style={freeArea(inset)}>
      <Toolbar ref={bar} aria-label="View" className="floating floating-bar pointer-events-auto">
        {hasButtons && <PartPicker parts={parts} shown={shown} onShow={onShow} />}
        {hasList && <PartSelect parts={parts} shown={shown} onShow={onShow} />}

        <Button variant="tertiary" onPress={onFit}>
          <Expand />
          Fit to view
        </Button>
      </Toolbar>
    </div>
  )
}
