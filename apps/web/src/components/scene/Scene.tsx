import type { Build } from '../../lib/api'
import { freeArea } from '../../lib/inset'
import type { Inset } from '../../lib/inset'
import { BuildingCard } from './BuildingCard'
import { Model } from './Model'
import { NotBuiltCard } from './NotBuiltCard'

type SceneProps = {
  built: Build | null
  isBuilding: boolean
  inset: Inset
  onBuild: () => void
}

/** The whole window: the built model, the build in progress, or what to do. */
export const Scene = ({ built, isBuilding, inset, onBuild }: SceneProps) => {
  let card = null

  if (isBuilding) {
    card = <BuildingCard />
  } else if (built === null) {
    card = <NotBuiltCard onBuild={onBuild} />
  }

  return (
    <div className="absolute inset-0">
      {built && !isBuilding && <Model key={built.id} built={built} inset={inset} />}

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
