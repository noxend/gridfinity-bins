import { useTheme } from '@heroui/react'
import type { ObjectSize } from '@gridfinity-bins/model/fit'
import { PLATE_RADIUS } from '@gridfinity-bins/model/plate-layout'
import { GRID } from '@gridfinity-bins/model/standard'
import { useQueryStates } from 'nuqs'
import { useEffect, useEffectEvent, useRef } from 'react'
import { About } from './components/About'
import { ProjectBar } from './components/ProjectBar'
import { Scene } from './components/scene/Scene'
import { SettingsPanel } from './components/SettingsPanel'
import type { Section } from './components/SettingsPanel'
import { FitFields } from './components/settings/FitFields'
import { InsideFields } from './components/settings/InsideFields'
import { PlateFields } from './components/settings/PlateFields'
import { SizeFields } from './components/settings/SizeFields'
import { useBuilds } from './hooks/useBuilds'
import { useInset } from './hooks/useInset'
import type { BuildConfig, Config, Mode, PlateConfig } from './lib/api'
import { consistent, consistentPlate, optionsText, plateSummary, plateTitle } from './lib/config'
import { sameBuild, sizeText, titleText } from './lib/config'
import { storedPitch, storePitch } from './lib/pitch'
import { configOf, objectOf, objectQuery, plateOf, plateQuery, queryParsers } from './lib/query'

// The page opens on this bin, on the stored cell size, when its link names none.
const DEFAULT_CONFIG: Config = {
  nx: 1,
  ny: 1,
  units: 4,
  pitch: storedPitch(),
  label: false,
  scoop: false,
  lid: true,
  frame: false,
  dividers: false,
}

// And on this plate when it is switched to a baseplate; it prints in two pieces on a 42 grid.
const DEFAULT_PLATE: PlateConfig = {
  width: 300,
  depth: 200,
  radius: PLATE_RADIUS,
  pitch: GRID,
}

const QUERY = queryParsers(DEFAULT_CONFIG, DEFAULT_PLATE)

// Every parameter stays in the link, so it opens the same build whatever the defaults; the link
// is rewritten in place, so typing adds no history entries.
const QUERY_OPTIONS = { clearOnDefault: false, history: 'replace' } as const

const App = () => {
  useTheme('system')

  const [query, setQuery] = useQueryStates(QUERY, QUERY_OPTIONS)
  const config = consistent(configOf(query))
  const plate = consistentPlate(plateOf(query))
  const object = objectOf(query)
  const mode = query.mode

  let current: BuildConfig = { kind: 'bin', ...config }

  if (mode === 'baseplate') {
    current = { kind: 'baseplate', ...plate }
  }

  const builds = useBuilds()
  const built = builds.history?.find((item) => sameBuild(item.config, current)) ?? null

  const panel = useRef<HTMLDivElement>(null)
  const inset = useInset(panel)

  // The link is written in full at once, so it names what is shown before any change, and a
  // value it carried that reads as a default is replaced.
  const writeOpening = useEffectEvent(() => {
    return setQuery({ ...config, ...objectQuery(object), ...plateQuery(plate), mode })
  })

  useEffect(() => {
    void writeOpening()
  }, [])

  // The bin or plate the page opened on is built when the server has not built it, unless the
  // settings changed while the builds were being read.
  const opening = useRef(current)
  const shownConfig = useEffectEvent(() => current)
  const buildOpening = useEffectEvent(() => builds.build(opening.current))
  const isOpened = useRef(false)

  useEffect(() => {
    if (builds.history === undefined || isOpened.current) {
      return
    }

    isOpened.current = true

    const isBuilt = builds.history.some((item) => sameBuild(item.config, opening.current))
    const isShown = sameBuild(opening.current, shownConfig())

    if (!isBuilt && isShown) {
      void buildOpening()
    }
  }, [builds.history])

  // Only a cell size chosen on the page is stored, not one a link brought.
  const change = (next: Config) => {
    builds.clearError()

    if (next.pitch !== config.pitch) {
      storePitch(next.pitch)
    }

    void setQuery(consistent(next))
  }

  const changePlate = (next: PlateConfig) => {
    builds.clearError()

    if (next.pitch !== plate.pitch) {
      storePitch(next.pitch)
    }

    void setQuery(plateQuery(consistentPlate(next)))
  }

  const measure = (next: ObjectSize) => {
    void setQuery(objectQuery(next))
  }

  const switchTo = (next: Mode) => {
    builds.clearError()
    void setQuery({ mode: next })
  }

  let title = titleText(config)
  let facts = [sizeText(config), optionsText(config)]

  if (mode === 'baseplate') {
    title = plateTitle(plate)
    facts = [plateSummary(plate)]
  }

  const subtitle = facts.filter(Boolean).join(' · ')

  const isDisabled = builds.isBuilding
  const about: Section = { id: 'about', title: 'About', body: <About /> }

  const binSections: Section[] = [
    {
      id: 'fit',
      title: 'Fit an object',
      body: (
        <FitFields
          config={config}
          object={object}
          isDisabled={isDisabled}
          onChange={change}
          onMeasure={measure}
        />
      ),
    },
    {
      id: 'size',
      title: 'Size',
      body: <SizeFields config={config} isDisabled={isDisabled} onChange={change} />,
    },
    {
      id: 'inside',
      title: 'Inside',
      body: <InsideFields config={config} isDisabled={isDisabled} onChange={change} />,
    },
    about,
  ]

  const plateSections: Section[] = [
    {
      id: 'space',
      title: 'Space to fill',
      body: <PlateFields plate={plate} isDisabled={isDisabled} onChange={changePlate} />,
    },
    about,
  ]

  return (
    <main className="relative h-dvh overflow-hidden bg-background">
      <h1 className="sr-only">Gridfinity Generator</h1>
      <Scene
        built={built}
        isBuilding={builds.isBuilding}
        inset={inset}
        onBuild={() => void builds.build(current)}
      />

      <SettingsPanel
        ref={panel}
        title={title}
        subtitle={subtitle}
        mode={mode}
        sections={{ bin: binSections, baseplate: plateSections }}
        isDisabled={isDisabled}
        onSwitch={switchTo}
      />

      <ProjectBar built={built} isBuilding={builds.isBuilding} failure={builds.failure} />
    </main>
  )
}

export default App
