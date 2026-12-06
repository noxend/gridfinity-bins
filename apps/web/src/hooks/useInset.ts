import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Inset } from '../lib/inset'

// Tailwind's lg: from here the panel floats at the left, below it at the bottom.
const BESIDE = '(min-width: 1024px)'

/** How much of the window's left or bottom edge the floating panel covers. */
export const useInset = (panel: RefObject<HTMLElement | null>): Inset => {
  const [inset, setInset] = useState<Inset>({ left: 0, bottom: 0 })

  useEffect(() => {
    const element = panel.current
    if (!element) {
      return
    }

    const measure = () => {
      const rect = element.getBoundingClientRect()
      let left = 0
      let bottom = 0

      if (window.matchMedia(BESIDE).matches) {
        // A folded panel is only its header and leaves the window free.
        const isOpen = rect.height > window.innerHeight / 2
        left = isOpen ? Math.round(rect.right) : 0
      } else {
        bottom = Math.max(0, Math.round(window.innerHeight - rect.top))
      }

      setInset((current) => {
        if (current.left === left && current.bottom === bottom) {
          return current
        }

        return { left, bottom }
      })
    }

    measure()

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [panel])

  return inset
}
