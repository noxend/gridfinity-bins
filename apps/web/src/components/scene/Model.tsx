import { Expand } from 'lucide-react'
import { Button, Toolbar } from '@heroui/react'
import { useRef, useState } from 'react'
import { useFits } from '../../hooks/useFits'
import { stlUrl } from '../../lib/api'
import type { Build } from '../../lib/api'
import { freeArea } from '../../lib/inset'
import type { Inset } from '../../lib/inset'
import { PartPicker } from './PartPicker'
import { PartSelect } from './PartSelect'
import { Viewer } from './Viewer'

// Past this many parts a list holds them, as it does when the buttons are wider than the room
// beside the panel.
const MAX_BUTTONS = 5

type ModelProps = {
  built: Build
  inset: Inset
}

/** One part of the build in 3D, and the bar that picks the part and frames it. */
export const Model = ({ built, inset }: ModelProps) => {
  const parts = built.parts
  const [shown, setShown] = useState(parts[0]?.stem ?? '')
  const [fitRequest, setFitRequest] = useState(0)

  const area = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const hasRoom = useFits(area, bar)

  const hasChoice = parts.length > 1
  const hasButtons = hasChoice && parts.length <= MAX_BUTTONS && hasRoom
  const hasList = hasChoice && !hasButtons

  return (
    <>
      <div className="absolute inset-0">
        <Viewer
          key={shown}
          url={stlUrl(built.id, shown)}
          pitch={built.config.pitch}
          inset={inset}
          fitRequest={fitRequest}
        />
      </div>

      <div ref={area} className="bottom-actions" style={freeArea(inset)}>
        <Toolbar ref={bar} aria-label="View" className="floating floating-bar pointer-events-auto">
          {hasButtons && <PartPicker parts={parts} shown={shown} onShow={setShown} />}
          {hasList && <PartSelect parts={parts} shown={shown} onShow={setShown} />}

          <Button variant="tertiary" onPress={() => setFitRequest((n) => n + 1)}>
            <Expand />
            Fit to view
          </Button>
        </Toolbar>
      </div>
    </>
  )
}
