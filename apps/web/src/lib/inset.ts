/** The window's edges a floating panel covers, in CSS pixels. */
export type Inset = { left: number; bottom: number }

/** Padding that keeps an overlay in the part of the window the panel leaves free. */
export const freeArea = (inset: Inset) => {
  return {
    paddingLeft: `calc(${inset.left}px + var(--float-margin))`,
    paddingBottom: `calc(${inset.bottom}px + var(--float-margin))`,
  }
}
