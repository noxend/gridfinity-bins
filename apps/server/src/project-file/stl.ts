import type { Mesh } from './mesh.ts'

/** A binary STL of the mesh: an empty 80-byte header, the count, then each triangle. */
export const stlOf = (mesh: Mesh): Uint8Array => {
  const count = mesh.triangles.length / 3
  const bytes = new Uint8Array(84 + 50 * count)
  const view = new DataView(bytes.buffer)
  view.setUint32(80, count, true)

  const { vertices, triangles } = mesh
  for (let triangle = 0; triangle < count; triangle++) {
    const corners = [0, 1, 2].map((corner) => {
      const at = 3 * triangles[3 * triangle + corner]
      return [vertices[at], vertices[at + 1], vertices[at + 2]]
    })
    const [a, b, c] = corners
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...normal) || 1

    const offset = 84 + 50 * triangle
    const values = [...normal.map((value) => value / length), ...corners.flat()]
    values.forEach((value, index) => {
      view.setFloat32(offset + 4 * index, value, true)
    })
  }

  return bytes
}
