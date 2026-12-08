import { fileUrl } from './api'
import type { Build } from './api'

/**
 * Bambu Studio downloads the file a link names and opens it. On macOS it registers
 * bambustudioopen://<url>; on Windows and Linux it reads bambustudio://open?file=<url>. It takes
 * the file's name from "&name=" after the address, and opens only a name ending in .3mf.
 */
const OPEN = {
  mac: 'bambustudioopen://',
  other: 'bambustudio://open?file=',
}

// Bambu Studio runs on desktops only. iPadOS says Macintosh and is told apart by touch.
const desktopOf = (): 'mac' | 'other' | null => {
  const agent = navigator.userAgent

  if (/Android|iPhone|iPad/.test(agent)) {
    return null
  }

  if (/Macintosh/.test(agent)) {
    return navigator.maxTouchPoints > 1 ? null : 'mac'
  }

  return 'other'
}

/** The link that opens the build's project in Bambu Studio, or null where it does not run. */
export const studioLink = (build: Build): string | null => {
  const desktop = desktopOf()

  if (desktop === null) {
    return null
  }

  const address = new URL(fileUrl(build.id), window.location.origin).href
  const target = `${address}&name=${build.filename}`

  return OPEN[desktop] + encodeURIComponent(target)
}
