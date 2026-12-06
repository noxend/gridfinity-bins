import opencascade from 'replicad-opencascadejs'
import { setOC } from 'replicad'
import { fileURLToPath } from 'node:url'

let loading: Promise<void> | null = null

/** Loads OpenCascade into replicad once; every model call awaits it first. */
export const loadKernel = (): Promise<void> => {
  if (loading === null) {
    const wasm = fileURLToPath(import.meta.resolve('replicad-opencascadejs/wasm'))
    loading = opencascade({ locateFile: () => wasm }).then((oc) => {
      setOC(oc)
    })
  }
  return loading
}
