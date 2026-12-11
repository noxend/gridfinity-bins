import type { Shape3D } from 'replicad'

type Point = [number, number, number]

const triangles = (shape: Shape3D): Point[][] => {
  const mesh = shape.mesh({ tolerance: 0.01, angularTolerance: 0.1 })
  const point = (index: number): Point => {
    const at = index * 3
    return [mesh.vertices[at], mesh.vertices[at + 1], mesh.vertices[at + 2]]
  }
  const result: Point[][] = []
  for (let at = 0; at < mesh.triangles.length; at += 3) {
    const corners = mesh.triangles.slice(at, at + 3)
    result.push(corners.map(point))
  }
  return result
}

/**
 * Where the section at height z crosses the line `across` = 0, as values of the other axis:
 * `across` 1 is the line y = 0 and gives x values, `across` 0 is the line x = 0 and gives y.
 */
const crossings = (tris: Point[][], z: number, across: 0 | 1): number[] => {
  const along = 1 - across
  const found = new Set<number>()
  for (const tri of tris) {
    const points: Point[] = []
    for (const [a, b] of [
      [tri[0], tri[1]],
      [tri[1], tri[2]],
      [tri[2], tri[0]],
    ]) {
      if ((a[2] - z) * (b[2] - z) < 0) {
        const t = (z - a[2]) / (b[2] - a[2])
        points.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), z])
      }
    }
    if (points.length !== 2) {
      continue
    }
    const [p, q] = points
    if (p[across] > 0 === q[across] > 0 || p[across] === q[across]) {
      continue
    }
    const t = p[across] / (p[across] - q[across])
    const value = p[along] + t * (q[along] - p[along])
    found.add(Math.round(value * 1000) / 1000)
  }
  return [...found]
}

/** The widths the section at z shows along y = 0: the outer face first, then inner faces. */
export const widthsAt = (shape: Shape3D, z: number): number[] => {
  const xs = crossings(triangles(shape), z, 1).filter((x) => x > 0)
  return xs.sort((a, b) => b - a).map((x) => 2 * x)
}

/** Where the section at z crosses the line x = 0, from the front (-y) to the back (+y). */
export const facesAlongY = (shape: Shape3D, z: number): number[] => {
  return crossings(triangles(shape), z, 0).sort((a, b) => a - b)
}

/**
 * The number of mesh edges not shared by exactly two triangles: zero on a closed mesh. A triangle
 * with two corners on one point, as at a sphere's pole, is left out, as the 3MF writer does.
 */
export const openEdges = (shape: Shape3D): number => {
  const key = (p: Point) => p.map((c) => c.toFixed(4)).join(',')
  const counts = new Map<string, number>()
  for (const tri of triangles(shape)) {
    if (new Set(tri.map(key)).size < 3) {
      continue
    }
    for (const [a, b] of [
      [tri[0], tri[1]],
      [tri[1], tri[2]],
      [tri[2], tri[0]],
    ]) {
      const edge = [key(a), key(b)].sort().join(' ')
      counts.set(edge, (counts.get(edge) ?? 0) + 1)
    }
  }
  return [...counts.values()].filter((count) => count !== 2).length
}

/**
 * The area of the faces above the bed that point down more steeply than 45 degrees: what a printer
 * would have to bridge or hold up.
 */
export const overhangArea = (shape: Shape3D): number => {
  let area = 0
  for (const [a, b, c] of triangles(shape)) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...normal)
    const height = (a[2] + b[2] + c[2]) / 3
    const isSteep = length > 0 && normal[2] / length < -Math.SQRT1_2 + 0.01
    if (isSteep && height > 0.05) {
      area += length / 2
    }
  }

  return area
}
