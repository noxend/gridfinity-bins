import { cast, draw, drawRoundedRectangle, getOC, Sketch } from 'replicad'
import type { Drawing, Shape3D } from 'replicad'
import { CLEARANCE, GRID, OUTER_RADIUS } from './standard.ts'

export type BinSize = {
  nx: number
  ny: number
  units: number
  /** The grid's pitch, GRID when left out. */
  pitch?: number
}

export const pitchOf = (size: BinSize): number => {
  return size.pitch ?? GRID
}

/** One cell's outline: a foot's top and a socket's size. */
export const cellOf = (size: BinSize): number => {
  return pitchOf(size) - CLEARANCE
}

/** Cuts run this far past a face, so no two faces coincide. */
export const OVERRUN = 0.1

/** Recess and flap are trapezoids, their sides leaning out 20 degrees going up. */
export const SLOPE = Math.tan((20 * Math.PI) / 180)

export const outlineOf = (size: BinSize) => {
  return {
    width: size.nx * pitchOf(size) - CLEARANCE,
    depth: size.ny * pitchOf(size) - CLEARANCE,
  }
}

export const fuseAll = (shape: Shape3D, others: Shape3D[]): Shape3D => {
  return others.reduce((result, other) => result.fuse(other), shape)
}

export const cutAll = (shape: Shape3D, others: Shape3D[]): Shape3D => {
  return others.reduce((result, other) => result.cut(other), shape)
}

/**
 * Fuses shapes that only touch, all in one operation: a compound passed to `fuse` is one
 * argument, and the shapes inside one argument are never fused with each other. `glue` names how
 * they touch, so OCCT can skip the intersections: 'full' where touching faces match exactly,
 * 'shift' where they only overlap. OCCT does not check it; shapes that really cross come out wrong.
 */
export const fuseGlued = (shapes: Shape3D[], glue: 'full' | 'shift'): Shape3D => {
  const [first, ...rest] = shapes
  if (rest.length === 0) {
    return first
  }

  const oc = getOC()
  const objects = new oc.NCollection_List_TopoDS_Shape()
  objects.Append(first.wrapped)
  const tools = new oc.NCollection_List_TopoDS_Shape()
  for (const shape of rest) {
    tools.Append(shape.wrapped)
  }

  const fuse = new oc.BRepAlgoAPI_Fuse()
  fuse.SetArguments(objects)
  fuse.SetTools(tools)
  const mode = glue === 'full' ? 'BOPAlgo_GlueFull' : 'BOPAlgo_GlueShift'
  fuse.SetGlue(oc.BOPAlgo_GlueEnum[mode])
  const progress = new oc.Message_ProgressRange()
  try {
    fuse.Build(progress)
    if (fuse.HasErrors()) {
      throw new Error('a glued fuse failed')
    }

    fuse.SimplifyResult(true, true, 0.001)
    return cast(fuse.Shape()) as Shape3D
  } finally {
    progress.delete()
    fuse.delete()
    tools.delete()
    objects.delete()
  }
}

const single = (sketch: unknown): Sketch => {
  if (!(sketch instanceof Sketch)) {
    throw new Error('a drawing sketched as several sketches')
  }
  return sketch
}

export const roundedRect = (width: number, depth: number, radius: number, z: number): Sketch => {
  return single(drawRoundedRectangle(width, depth, radius).sketchOnPlane('XY', z))
}

/** A drawing of (y, z) on the plane x = at; it extrudes towards +x. */
export const sketchYZ = (drawing: Drawing, at: number): Sketch => {
  return single(drawing.sketchOnPlane('YZ', at))
}

/** A drawing of (x, z) on the plane y = at; the XZ plane faces -y, so it extrudes towards -y. */
export const sketchXZ = (drawing: Drawing, at: number): Sketch => {
  return single(drawing.sketchOnPlane('XZ', -at))
}

export type Level = {
  z: number
  inset: number
}

/**
 * A ruled loft through rounded rectangles inset from an outline whose corners are `radius`;
 * corners stay concentric.
 */
export const loftLevels = (
  width: number,
  depth: number,
  levels: Level[],
  radius = OUTER_RADIUS,
): Shape3D => {
  const sketches = levels.map((level) => {
    const corner = Math.max(0.1, radius - level.inset)
    const w = width - 2 * level.inset
    const d = depth - 2 * level.inset
    return roundedRect(w, d, corner, level.z)
  })
  const [first, ...rest] = sketches
  return first.loftWith(rest, { ruled: true })
}

/** A trapezoid in the y-z plane, `half` wide either side at z, widening by SLOPE per mm up. */
export const trapezoid = (
  half: number,
  z: number,
  top: number,
  from: number,
  to: number,
): Shape3D => {
  const high = half + (top - z) * SLOPE
  const outline = draw([-half, z]).lineTo([half, z]).lineTo([high, top]).lineTo([-high, top])
  return sketchYZ(outline.close(), from).extrude(to - from)
}

/**
 * A part of each side, made for the +x side `across` out from the middle. It has the size it has
 * on a bin of one cell, whatever the side's length; the wall either side of it is whole.
 */
export type SidePart = (across: number) => Shape3D

export const onEverySide = (size: BinSize, part: SidePart): Shape3D[] => {
  const { width, depth } = outlineOf(size)
  const z: [number, number, number] = [0, 0, 1]
  return [
    part(width / 2),
    part(width / 2).rotate(180, [0, 0, 0], z),
    part(depth / 2).rotate(90, [0, 0, 0], z),
    part(depth / 2).rotate(270, [0, 0, 0], z),
  ]
}

/** The lines between cells, as offsets from the middle: along x for nx cells. */
export const cellLines = (cells: number, pitch: number): number[] => {
  const lines: number[] = []
  for (let k = 1; k < cells; k++) {
    lines.push((k - cells / 2) * pitch)
  }
  return lines
}

export const eachCell = (size: BinSize, make: () => Shape3D): Shape3D[] => {
  const shapes: Shape3D[] = []
  for (let ix = 0; ix < size.nx; ix++) {
    for (let iy = 0; iy < size.ny; iy++) {
      const x = (ix - (size.nx - 1) / 2) * pitchOf(size)
      const y = (iy - (size.ny - 1) / 2) * pitchOf(size)
      shapes.push(make().translate([x, y, 0]))
    }
  }
  return shapes
}
