import useSWR, { useSWRConfig } from 'swr'
import useSWRMutation from 'swr/mutation'
import { build, lookUp } from '../lib/api'
import type { Build, BuildConfig } from '../lib/api'

/** What failed, and why as the server or the browser put it. */
export type Failure = { what: string; why: string }

const message = (failure: unknown): string => {
  return failure instanceof Error ? failure.message : String(failure)
}

// SWR keys an array by its contents, so each configuration has its own answer.
const lookupKey = (config: BuildConfig) => {
  return ['/api/lookup', config] as const
}

const make = (_key: string, { arg }: { arg: BuildConfig }): Promise<Build> => {
  return build(arg)
}

/**
 * The server's build of the configuration, asked again on return to the tab. `answer` is undefined
 * until the server answers and null when it has none; `built` is also null while the server cannot
 * be asked, so a build can still be started.
 */
export const useBuilds = (config: BuildConfig) => {
  const { mutate } = useSWRConfig()
  const lookup = useSWR(lookupKey(config), ([, each]) => lookUp(each))

  const making = useSWRMutation('/api/build', make, {
    revalidate: false,
    throwOnError: false,
  })

  // A new build starts with no error showing, as a changed setting does. The finished build is
  // the configuration's answer; SWR drops a lookup that was running when it was written.
  const start = async (next: BuildConfig) => {
    making.reset()
    const made = await making.trigger(next)

    if (made !== undefined) {
      await mutate(lookupKey(next), made, { revalidate: false })
    }
  }

  let built = lookup.data

  if (built === undefined && lookup.error) {
    built = null
  }

  let failure: Failure | null = null

  if (making.error) {
    failure = { what: 'Could not build', why: message(making.error) }
  } else if (lookup.error) {
    failure = { what: 'Could not check the build', why: message(lookup.error) }
  }

  return {
    answer: lookup.data,
    built,
    isBuilding: making.isMutating,
    failure,
    build: start,
    clearError: making.reset,
  }
}
