export type Config = {
  nx: number
  ny: number
  units: number
  /** The grid's pitch, in mm. */
  pitch: number
  label: boolean
  scoop: boolean
  lid: boolean
  /** Glued on the lid: needs the lid and more than one cell. */
  frame: boolean
  /** Needs more than one cell. */
  dividers: boolean
}

/** A baseplate for a space; the server cuts it into pieces for the bed. */
export type PlateConfig = {
  width: number
  depth: number
  radius: number
  pitch: number
  /** Springs along the open borders; the width and depth are then the space's inside. */
  springs: boolean
}

export type Mode = 'bin' | 'baseplate'

/** What the server builds: a bin or a baseplate, told apart by kind. */
export type BuildConfig = ({ kind: 'bin' } & Config) | ({ kind: 'baseplate' } & PlateConfig)

/** One kind of part in a build; its STL is at stlUrl(id, stem). */
export type Part = {
  stem: string
  name: string
  count: number
}

export type PlateSummary = {
  name: string
  parts: string[]
}

export type Build = {
  id: string
  config: BuildConfig
  parts: Part[]
  plates: PlateSummary[]
  filename: string
  /** Milliseconds since the epoch. */
  built: number
}

const UNREACHABLE = 'The server does not answer.'

// fetch rejects on a network error, such as the server being down, not on an HTTP status.
const request = async (path: string, init?: RequestInit): Promise<Response> => {
  try {
    return await fetch(path, init)
  } catch {
    throw new Error(UNREACHABLE)
  }
}

const answer = async <T>(response: Response): Promise<T> => {
  const body = await response.json()
  if (!response.ok) {
    throw new Error(body.error ?? `HTTP ${response.status}`)
  }
  return body as T
}

const post = (path: string, config: BuildConfig): Promise<Response> => {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  })
}

/** The configuration's build, or null when the server has not built it. */
export const lookUp = async (config: BuildConfig): Promise<Build | null> => {
  return answer<Build | null>(await post('/api/lookup', config))
}

/** Builds the configuration, or gets it back at once when it was built before. */
export const build = async (config: BuildConfig): Promise<Build> => {
  return answer<Build>(await post('/api/build', config))
}

export const stlUrl = (id: string, stem: string): string => {
  return `/api/builds/${id}/stl/${stem}`
}

export const fileUrl = (id: string): string => {
  return `/api/builds/${id}/file`
}
