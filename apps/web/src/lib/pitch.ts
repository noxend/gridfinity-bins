import { isPitch } from '@gridfinity-bins/model/design'
import { GRID } from '@gridfinity-bins/model/standard'

// The cell size chosen last, kept in the browser.
const PITCH_KEY = 'pitch'

/** The stored cell size, or GRID when there is none or the browser refuses storage. */
export const storedPitch = (): number => {
  let stored: number

  try {
    stored = Number(localStorage.getItem(PITCH_KEY))
  } catch {
    return GRID
  }

  return isPitch(stored) ? stored : GRID
}

export const storePitch = (pitch: number) => {
  try {
    localStorage.setItem(PITCH_KEY, String(pitch))
  } catch {
    // A browser that refuses storage opens on GRID next time.
  }
}
