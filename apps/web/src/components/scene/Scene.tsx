import { useState } from 'react'
import { stlUrl } from '../../lib/api'
import type { Build } from '../../lib/api'
import { freeArea } from '../../lib/inset'
import type { Inset } from '../../lib/inset'
import { BuildingCard } from './BuildingCard'
import { NotBuiltCard } from './NotBuiltCard'
import { ViewBar } from './ViewBar'
import { Viewer } from './Viewer'
import type { ShownPart } from './Viewer'

/** The part picked in this build, or its first part when none was. */
const shownStem = (build: Build, picked: string | null): string | null => {
  if (picked !== null && build.parts.some((each) => each.stem === picked)) {
    return picked
  }

  return build.parts[0]?.stem ?? null
}

type SceneProps = {
  /** Undefined while the server is asked. */
  built: Build | null | undefined
  isBuilding: boolean
  inset: Inset
  onBuild: () => void
}

/** The whole window: the built model, the build in progress, or what to do. */
export const Scene = ({ built, isBuilding, inset, onBuild }: SceneProps) => {
  const [picked, setPicked] = useState<string | null>(null)
  const [fitRequest, setFitRequest] = useState(0)

  const shownBuild = built && !isBuilding ? built : null
  const shownId = shownBuild?.id ?? null
  const [pickedIn, setPickedIn] = useState(shownId)

  // Each build opens on its first part.
  if (shownId !== pickedIn) {
    setPickedIn(shownId)
    setPicked(null)
  }

  const stem = shownBuild === null ? null : shownStem(shownBuild, picked)

  let part: ShownPart | null = null

  if (shownBuild !== null && stem !== null) {
    part = {
      url: stlUrl(shownBuild.id, stem),
      pitch: shownBuild.config.pitch,
    }
  }

  let card = null

  if (isBuilding) {
    card = <BuildingCard />
  } else if (built === null) {
    card = <NotBuiltCard onBuild={onBuild} />
  }

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0">
        <Viewer part={part} inset={inset} fitRequest={fitRequest} />
      </div>

      {shownBuild !== null && stem !== null && (
        <ViewBar
          key={shownBuild.id}
          built={shownBuild}
          shown={stem}
          inset={inset}
          onShow={setPicked}
          onFit={() => setFitRequest((n) => n + 1)}
        />
      )}

      {card && (
        <div
          className="absolute inset-0 grid place-items-center p-(--float-margin)"
          style={freeArea(inset)}
        >
          {card}
        </div>
      )}
    </div>
  )
}
