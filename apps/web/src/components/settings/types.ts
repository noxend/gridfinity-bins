import type { Config } from '../../lib/api'

/** What every group of bin fields takes: the bin, and where its change goes. */
export type FieldsProps = {
  config: Config
  isDisabled: boolean
  onChange: (config: Config) => void
}
