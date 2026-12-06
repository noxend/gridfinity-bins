import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import WebGL from 'three/addons/capabilities/WebGL.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Inset } from '../../lib/inset'
import { FIELD_OF_VIEW, floor, framing, freeShare, GLIDE_MS } from '../../lib/viewer'
import { partMesh, setLimits, smooth } from '../../lib/viewer'

type Load = 'loading' | 'ready' | 'failed'

const NOTES: Record<Exclude<Load, 'ready'> | 'no-webgl', string> = {
  loading: 'Loading the model…',
  failed: 'The model did not load',
  'no-webgl': 'The 3D view needs WebGL 2, which this browser does not offer',
}

let webglCheck: boolean | undefined

// Search engines render without WebGL; the rest of the page shows all the same. Each check
// opens a context, so it runs once.
const hasWebgl = (): boolean => {
  if (webglCheck === undefined) {
    webglCheck = WebGL.isWebGL2Available()
  }

  return webglCheck
}

type Stage = {
  /** Glides the picture's centre into the area the inset now leaves free. */
  shift: () => void
  /** Turns the camera back to the starting view of the whole model, gliding or at once. */
  fit: (isGlide: boolean) => void
}

type ViewerProps = {
  url: string
  /** The grid's pitch the floor shows, in mm. */
  pitch: number
  inset: Inset
  /** Each change of this number frames the model again. */
  fitRequest: number
}

/**
 * One STL on a transparent canvas the size of its parent; drag to turn, wheel to zoom. The
 * model is centred in the part of the canvas the inset leaves free.
 */
export const Viewer = ({ url, pitch, inset, fitRequest }: ViewerProps) => {
  const host = useRef<HTMLDivElement>(null)
  const insetNow = useRef(inset)
  const stage = useRef<Stage | null>(null)
  const [load, setLoad] = useState<Load>('loading')

  const isWebgl = hasWebgl()

  useEffect(() => {
    const element = host.current
    if (!element || !isWebgl) {
      return
    }

    setLoad('loading')

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    element.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 1000)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 2))

    // The key light rides with the camera, so the side in view is always lit.
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(1, 2, 1)
    camera.add(key)
    scene.add(camera)

    const controls = new OrbitControls(camera, renderer.domElement)
    const render = () => renderer.render(scene, camera)
    controls.addEventListener('change', render)

    // The inset the picture is centred for now; it trails the real one while it glides.
    const offset = { ...insetNow.current }

    const place = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (width === 0 || height === 0) {
        return
      }

      camera.aspect = width / height
      // A window shifted left and down by half the inset moves the picture right and up.
      camera.setViewOffset(width, height, -offset.left / 2, offset.bottom / 2, width, height)
      render()
    }

    const resize = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (width === 0 || height === 0) {
        return
      }

      renderer.setSize(width, height)
      place()
    }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)

    const abort = new AbortController()
    let mesh: THREE.Mesh | null = null
    let grid: THREE.GridHelper | null = null

    let glide = 0
    const stopGlide = () => {
      cancelAnimationFrame(glide)
    }
    // A drag or a wheel turn takes the camera back from a glide in progress.
    controls.addEventListener('start', stopGlide)

    let shiftFrame = 0
    let isShifting = false

    // While a glide runs, a new inset moves only its end: the panel's own animation changes the
    // inset every frame, and a glide started again each frame would barely leave its start.
    const shift = () => {
      if (isShifting) {
        return
      }

      const from = { ...offset }
      const target = insetNow.current
      if (from.left === target.left && from.bottom === target.bottom) {
        return
      }

      isShifting = true
      const started = performance.now()

      const step = (now: number) => {
        const t = Math.min(1, (now - started) / GLIDE_MS)
        const share = smooth(t)
        const to = insetNow.current

        offset.left = THREE.MathUtils.lerp(from.left, to.left, share)
        offset.bottom = THREE.MathUtils.lerp(from.bottom, to.bottom, share)
        place()

        if (t < 1) {
          shiftFrame = requestAnimationFrame(step)
        } else {
          isShifting = false
        }
      }

      shiftFrame = requestAnimationFrame(step)
    }

    const fit = (isGlide: boolean) => {
      if (mesh === null) {
        return
      }

      stopGlide()

      const box = new THREE.Box3().setFromObject(mesh)
      const view = framing(camera, box, freeShare(element, insetNow.current))
      setLimits(camera, controls, view)

      if (!isGlide) {
        camera.position.copy(view.position)
        controls.target.copy(view.target)
        controls.update()
        render()
        return
      }

      const fromPosition = camera.position.clone()
      const fromTarget = controls.target.clone()
      const started = performance.now()

      const step = (now: number) => {
        const t = Math.min(1, (now - started) / GLIDE_MS)
        const share = smooth(t)

        camera.position.lerpVectors(fromPosition, view.position, share)
        controls.target.lerpVectors(fromTarget, view.target, share)
        controls.update()
        render()

        if (t < 1) {
          glide = requestAnimationFrame(step)
        }
      }

      glide = requestAnimationFrame(step)
    }

    stage.current = { shift, fit }

    fetch(url, { signal: abort.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        return response.arrayBuffer()
      })
      .then((buffer) => {
        if (abort.signal.aborted) {
          return
        }

        mesh = partMesh(buffer)
        scene.add(mesh)

        grid = floor(new THREE.Box3().setFromObject(mesh), pitch)
        scene.add(grid)

        fit(false)
        setLoad('ready')
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setLoad('failed')
        }
      })

    return () => {
      stage.current = null
      stopGlide()
      cancelAnimationFrame(shiftFrame)
      abort.abort()

      grid?.dispose()
      observer.disconnect()
      controls.dispose()

      mesh?.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry.dispose()
          object.material.dispose()
        }
      })

      // dispose() leaves the WebGL context to garbage collection; this frees it now.
      renderer.forceContextLoss()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [url, pitch, isWebgl])

  useEffect(() => {
    insetNow.current = inset
    stage.current?.shift()
  }, [inset])

  useEffect(() => {
    stage.current?.fit(true)
  }, [fitRequest])

  const free = { paddingLeft: inset.left, paddingBottom: inset.bottom }
  const shown = isWebgl ? load : 'no-webgl'

  return (
    <div ref={host} className="relative size-full cursor-grab active:cursor-grabbing">
      {shown !== 'ready' && (
        <p className="absolute inset-0 grid place-items-center text-sm text-muted" style={free}>
          {NOTES[shown]}
        </p>
      )}
    </div>
  )
}
