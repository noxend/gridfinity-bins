import useSWR from 'swr'
import useSWRMutation from 'swr/mutation'
import { build, readHistory } from '../lib/api'
import type { Build, BuildConfig } from '../lib/api'

// The history and the builds that add to it share this key, so a finished build lands in it.
const HISTORY = '/api/history'

/** What failed, and why as the server or the browser put it. */
export type Failure = { what: string; why: string }

const message = (failure: unknown): string => {
  return failure instanceof Error ? failure.message : String(failure)
}

const make = (_key: string, { arg }: { arg: BuildConfig }): Promise<Build> => {
  return build(arg)
}

/** The history with a finished build first, in place of the same build read before. */
const withBuild = (made: Build, history: Build[] = []): Build[] => {
  const others = history.filter((each) => each.id !== made.id)

  return [made, ...others]
}

/** The server's builds, read once and on return to the tab, and the means to add one. */
export const useBuilds = () => {
  const history = useSWR(HISTORY, readHistory)

  const making = useSWRMutation<Build, Error, string, BuildConfig, Build[]>(HISTORY, make, {
    populateCache: withBuild,
    revalidate: false,
    throwOnError: false,
  })

  // A new build starts with no error showing, as a changed setting does. SWR drops a history read
  // that was running when a build started, so a build pressed before the history came reads it.
  const start = async (config: BuildConfig) => {
    const isLoaded = history.data !== undefined

    making.reset()
    await making.trigger(config)

    if (!isLoaded) {
      await history.mutate()
    }
  }

  let failure: Failure | null = null

  if (making.error) {
    failure = { what: 'Could not build', why: message(making.error) }
  } else if (history.error) {
    failure = { what: 'Could not read the builds', why: message(history.error) }
  }

  return {
    history: history.data,
    isBuilding: making.isMutating,
    failure,
    build: start,
    clearError: making.reset,
  }
}
