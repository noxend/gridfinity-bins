import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import WebGL from 'three/addons/capabilities/WebGL.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Inset } from '../../lib/inset'
import { FIELD_OF_VIEW, floor, framing, freeShare, GLIDE_MS } from '../../lib/viewer'
import { partMesh, setLimits, smooth } from '../../lib/viewer'

type Note = 'loading' | 'failed' | 'no-webgl'

const NOTES: Record<Note, string> = {
  loading: 'Loading the model…',
  failed: 'The model did not load',
  'no-webgl': 'The 3D view needs WebGL 2, which this browser does not offer',
}

// The note fades in from 150 ms after it appears; a part read from memory takes its place
// sooner. Each note is its own element, keyed by kind, so one taking another's place fades in too.
const NOTE_CLASS = [
  'absolute inset-0 grid place-items-center text-sm text-muted',
  'transition-opacity delay-150 starting:opacity-0',
].join(' ')

// Parts read before show again without a download; past this many the oldest is let go.
const KEPT_PARTS = 8

let webglCheck: boolean | undefined

// Search engines render without WebGL; the rest of the page shows all the same. Each check
// opens a context, so it runs once.
const hasWebgl = (): boolean => {
  if (webglCheck === undefined) {
    webglCheck = WebGL.isWebGL2Available()
  }

  return webglCheck
}

/** Frees what a part holds on the graphics card and in its materials. */
const release = (mesh: THREE.Mesh) => {
  mesh.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
      object.geometry.dispose()
      object.material.dispose()
    }
  })
}

/** The part at this address: the one read before, or read now and kept. */
const readPart = async (
  kept: Map<string, THREE.Mesh>,
  url: string,
  signal: AbortSignal,
): Promise<THREE.Mesh> => {
  const known = kept.get(url)

  if (known) {
    // The map keeps the order parts were last asked for, the oldest first.
    kept.delete(url)
    kept.set(url, known)
    return known
  }

  const response = await fetch(url, { signal })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }

  const buffer = await response.arrayBuffer()
  signal.throwIfAborted()

  const mesh = partMesh(buffer)
  kept.set(url, mesh)

  const [oldest] = kept

  if (kept.size > KEPT_PARTS && oldest) {
    const [oldestUrl, oldestMesh] = oldest
    kept.delete(oldestUrl)

    // A part still on the floor is freed when it leaves it.
    if (oldestMesh.parent === null) {
      release(oldestMesh)
    }
  }

  return mesh
}

type Placed = { mesh: THREE.Mesh; pitch: number }

type Stage = {
  /** Glides the picture's centre into the area the inset now leaves free. */
  shift: () => void
  /** Turns the camera back to the starting view of the whole model, gliding or at once. */
  fit: (isGlide: boolean) => void
  /** Puts a part on the floor in place of the one shown and frames it; null empties the floor. */
  show: (placed: Placed | null) => void
}

export type ShownPart = {
  url: string
  /** The grid's pitch the floor shows, in mm. */
  pitch: number
}

type ViewerProps = {
  /** The part on the floor, or null for none. */
  part: ShownPart | null
  inset: Inset
  /** Each change of this number frames the model again. */
  fitRequest: number
}

/**
 * One STL on a transparent canvas the size of its parent; drag to turn, wheel to zoom. The
 * model is centred in the part of the canvas the inset leaves free. The canvas lasts as long as
 * the viewer: a new part takes the place of the old one once it is read.
 */
export const Viewer = ({ part, inset, fitRequest }: ViewerProps) => {
  const host = useRef<HTMLDivElement>(null)
  const insetNow = useRef(inset)
  const stage = useRef<Stage | null>(null)
  const kept = useRef(new Map<string, THREE.Mesh>())
  const [hasPart, setHasPart] = useState(false)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [lastUrl, setLastUrl] = useState(part?.url ?? null)

  const isWebgl = hasWebgl()
  const url = part?.url ?? null
  const pitch = part?.pitch ?? null

  // A new address starts a new attempt, so a failure belongs to the one before it.
  if (url !== lastUrl) {
    setLastUrl(url)
    setFailedUrl(null)
  }

  useEffect(() => {
    const element = host.current
    if (!element || !isWebgl) {
      return
    }

    const parts = kept.current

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

    let mesh: THREE.Mesh | null = null
    let grid: THREE.GridHelper | null = null
    let gridPitch: number | null = null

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

    const isKept = (each: THREE.Mesh): boolean => {
      return [...parts.values()].includes(each)
    }

    const show = (placed: Placed | null) => {
      const next = placed?.mesh ?? null
      const nextPitch = placed?.pitch ?? null

      // The part already on its floor stays as the user turned it.
      if (next === mesh && nextPitch === gridPitch) {
        return
      }

      if (mesh !== null && mesh !== next) {
        scene.remove(mesh)

        if (!isKept(mesh)) {
          release(mesh)
        }
      }

      if (grid !== null) {
        scene.remove(grid)
        grid.dispose()
        grid = null
      }

      mesh = next
      gridPitch = nextPitch

      if (placed === null) {
        stopGlide()
        render()
        return
      }

      scene.add(placed.mesh)
      grid = floor(new THREE.Box3().setFromObject(placed.mesh), placed.pitch)
      scene.add(grid)

      fit(false)
    }

    stage.current = { shift, fit, show }

    return () => {
      stage.current = null
      stopGlide()
      cancelAnimationFrame(shiftFrame)

      grid?.dispose()
      observer.disconnect()
      controls.dispose()

      if (mesh !== null && !isKept(mesh)) {
        release(mesh)
      }

      for (const each of parts.values()) {
        release(each)
      }

      parts.clear()

      // dispose() leaves the WebGL context to garbage collection; this frees it now.
      renderer.forceContextLoss()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [isWebgl])

  useEffect(() => {
    const current = stage.current
    if (current === null) {
      return
    }

    const abort = new AbortController()

    const read = async (): Promise<Placed | null> => {
      if (url === null || pitch === null) {
        return null
      }

      const mesh = await readPart(kept.current, url, abort.signal)

      return { mesh, pitch }
    }

    // The part on the floor stays there until the next one is read.
    read()
      .then((placed) => {
        if (abort.signal.aborted) {
          return
        }

        current.show(placed)
        setHasPart(placed !== null)
        setFailedUrl(null)
      })
      .catch(() => {
        if (abort.signal.aborted) {
          return
        }

        current.show(null)
        setHasPart(false)
        setFailedUrl(url)
      })

    return () => {
      abort.abort()
    }
  }, [url, pitch])

  useEffect(() => {
    insetNow.current = inset
    stage.current?.shift()
  }, [inset])

  useEffect(() => {
    stage.current?.fit(true)
  }, [fitRequest])

  let note: Note | null = null

  if (!isWebgl && url !== null) {
    note = 'no-webgl'
  } else if (url !== null && url === failedUrl) {
    note = 'failed'
  } else if (url !== null && !hasPart) {
    note = 'loading'
  }

  const free = { paddingLeft: inset.left, paddingBottom: inset.bottom }

  return (
    <div ref={host} className="relative size-full cursor-grab active:cursor-grabbing">
      {note !== null && (
        <p key={note} className={NOTE_CLASS} style={free}>
          {NOTES[note]}
        </p>
      )}
    </div>
  )
}
