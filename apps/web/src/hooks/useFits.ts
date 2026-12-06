import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

const roomIn = (element: HTMLElement): number => {
  const style = getComputedStyle(element)
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)

  return element.clientWidth - padding
}

/**
 * Whether `content` at its widest fits inside the padding of `area`. `content` must hold its
 * widest form while this answers true: its width is read then, and kept while it answers false.
 */
export const useFits = (
  area: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
): boolean => {
  const [fits, setFits] = useState(true)
  const isWidest = useRef(true)
  const widest = useRef(0)

  useLayoutEffect(() => {
    isWidest.current = fits
  }, [fits])

  useLayoutEffect(() => {
    const box = area.current
    const inner = content.current

    if (!box || !inner) {
      return
    }

    const check = () => {
      if (isWidest.current) {
        widest.current = inner.offsetWidth
      }

      setFits(widest.current <= roomIn(box))
    }

    check()

    const observer = new ResizeObserver(check)
    observer.observe(box)
    observer.observe(inner)

    return () => {
      observer.disconnect()
    }
  }, [area, content])

  return fits
}
