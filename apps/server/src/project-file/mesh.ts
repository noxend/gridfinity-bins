/** A triangle mesh as replicad's `shape.mesh()` returns it: flat xyz and flat index triples. */
export type Mesh = { vertices: number[]; triangles: number[] }

type Point = [number, number, number]

/** A mesh with shared vertices, centred on its bounding box, and the size of that box. */
export type Solid = { points: Point[]; triangles: Point[]; size: Point }

/**
 * replicad meshes every face on its own, so a vertex on an edge appears once per face. The faces
 * share the edge's points exactly, so merging equal coordinates closes the surface again. A
 * sphere's pole gives triangles with two corners on one point; 3MF requires three distinct
 * indices, and dropping them leaves the surface closed.
 */
const weld = (mesh: Mesh): { points: Point[]; triangles: Point[] } => {
  const points: Point[] = []
  const indexOf = new Map<string, number>()
  const remap: number[] = []
  for (let at = 0; at < mesh.vertices.length; at += 3) {
    const point: Point = [mesh.vertices[at], mesh.vertices[at + 1], mesh.vertices[at + 2]]
    const key = point.join(',')
    let index = indexOf.get(key)
    if (index === undefined) {
      index = points.length
      indexOf.set(key, index)
      points.push(point)
    }
    remap.push(index)
  }
  const triangles: Point[] = []
  for (let at = 0; at < mesh.triangles.length; at += 3) {
    const a = remap[mesh.triangles[at]]
    const b = remap[mesh.triangles[at + 1]]
    const c = remap[mesh.triangles[at + 2]]
    const isCollapsed = a === b || b === c || c === a
    if (!isCollapsed) {
      triangles.push([a, b, c])
    }
  }
  return { points, triangles }
}

/** Welds the mesh and moves it so its bounding box is centred on the origin, as Studio does. */
export const solid = (mesh: Mesh): Solid => {
  const welded = weld(mesh)
  const low: Point = [Infinity, Infinity, Infinity]
  const high: Point = [-Infinity, -Infinity, -Infinity]
  for (const point of welded.points) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], point[axis])
      high[axis] = Math.max(high[axis], point[axis])
    }
  }
  const centre = low.map((value, axis) => (value + high[axis]) / 2)
  const size = low.map((value, axis) => high[axis] - value) as Point
  const points = welded.points.map((point) => point.map((value, axis) => value - centre[axis]))
  return { points: points as Point[], triangles: welded.triangles, size }
}
