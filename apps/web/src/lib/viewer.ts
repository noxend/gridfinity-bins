import * as THREE from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { CLEARANCE } from '@gridfinity-bins/model/standard'
import type { Inset } from './inset'

// Neutral grey with dark edges, readable on the light and the dark stage.
const PART_COLOR = 0xb9bdc3
const EDGE_COLOR = 0x2b2e33
// Faces meeting at a sharper angle than this get an edge line; flat facets of curves do not.
const EDGE_ANGLE = 30
export const FIELD_OF_VIEW = 35
// The camera looks from the front right, a little above.
const VIEW_DIRECTION = new THREE.Vector3(1, 0.9, 1.4).normalize()

// The floor shows the grid's cells under the bin's own cells.
const FLOOR_CELLS = 24
const FLOOR_COLOR = 0x8a8f98

// Fit to view glides the camera this long, from where it is to the starting view, and a new
// inset glides the picture's centre as long.
export const GLIDE_MS = 450

/** The share of the canvas left free by the inset, across and down. */
export const freeShare = (element: HTMLElement, inset: Inset) => {
  const width = Math.max(1, element.clientWidth)
  const height = Math.max(1, element.clientHeight)

  return {
    across: Math.max(0.2, (width - inset.left) / width),
    down: Math.max(0.2, (height - inset.bottom) / height),
  }
}

type Share = ReturnType<typeof freeShare>

/** Where the camera stands and looks for the starting view of the whole box. */
export const framing = (camera: THREE.PerspectiveCamera, box: THREE.Box3, share: Share) => {
  const size = box.getSize(new THREE.Vector3()).length()
  const center = box.getCenter(new THREE.Vector3())
  const halfAngle = THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)

  // The field of view is vertical; the free area may be narrower than it is tall.
  const fit = Math.tan(halfAngle) * Math.min(share.down, camera.aspect * share.across)
  const distance = (size * 0.62) / fit
  const position = VIEW_DIRECTION.clone().multiplyScalar(distance).add(center)

  return { position, target: center, size, distance }
}

type Framing = ReturnType<typeof framing>

export const setLimits = (
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  view: Framing,
) => {
  camera.near = view.size / 100
  camera.far = view.size * 100
  camera.updateProjectionMatrix()

  controls.maxDistance = view.distance * 4
}

/** Eases in and out, so the glide starts and stops softly. */
export const smooth = (t: number): number => {
  return t * t * (3 - 2 * t)
}

export const partMesh = (buffer: ArrayBuffer): THREE.Mesh => {
  const geometry = new STLLoader().parse(buffer)
  const material = new THREE.MeshStandardMaterial({
    color: PART_COLOR,
    roughness: 0.6,
    metalness: 0,
    // Pushes the faces back in depth, so the edge lines lying on them are not hidden by them.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  const mesh = new THREE.Mesh(geometry, material)

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, EDGE_ANGLE),
    new THREE.LineBasicMaterial({ color: EDGE_COLOR }),
  )
  mesh.add(edges)

  // STL is z up, three.js is y up.
  mesh.rotation.x = -Math.PI / 2

  return mesh
}

export const floor = (box: THREE.Box3, pitch: number): THREE.GridHelper => {
  const size = pitch * FLOOR_CELLS
  const grid = new THREE.GridHelper(size, FLOOR_CELLS, FLOOR_COLOR, FLOOR_COLOR)

  const material = grid.material as THREE.Material
  material.transparent = true
  material.opacity = 0.28

  // A line of the grid's own centre sits on the bin's edge, half the clearance out.
  grid.position.set(box.min.x - CLEARANCE / 2, box.min.y - 0.01, box.min.z - CLEARANCE / 2)

  return grid
}
