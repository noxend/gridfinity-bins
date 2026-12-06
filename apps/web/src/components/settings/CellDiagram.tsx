import { useId } from 'react'

/** A baseplate from above: its grid of cells, a bin standing in one, one cell's size marked. */
export const CellDiagram = () => {
  const cell = 64
  const left = 44
  const top = 44
  const lines = [1, 2].map((k) => left + k * cell)
  const marker = useId()

  return (
    <svg viewBox="0 0 280 180" className="h-auto w-full text-foreground" aria-hidden="true">
      <defs>
        <marker
          id={marker}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L8 4 L0 8 z" fill="currentColor" />
        </marker>
      </defs>

      <g fill="none" stroke="currentColor" strokeOpacity="0.5">
        <rect x={left} y={top} width={3 * cell} height={2 * cell} rx="6" />
        {lines.map((x) => (
          <line key={x} x1={x} y1={top} x2={x} y2={top + 2 * cell} />
        ))}
        <line x1={left} y1={top + cell} x2={left + 3 * cell} y2={top + cell} />
      </g>

      <rect
        x={left + cell + 3}
        y={top + cell + 3}
        width={cell - 6}
        height={cell - 6}
        rx="5"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
      />

      <g stroke="currentColor" strokeOpacity="0.5">
        <line x1={left} y1={top - 14} x2={left} y2={top - 2} />
        <line x1={left + cell} y1={top - 14} x2={left + cell} y2={top - 2} />
      </g>

      <line
        x1={left + 2}
        y1={top - 8}
        x2={left + cell - 2}
        y2={top - 8}
        stroke="currentColor"
        strokeWidth="1.2"
        markerStart={`url(#${marker})`}
        markerEnd={`url(#${marker})`}
      />

      <g fill="currentColor" fontSize="12">
        <text x={left + cell / 2} y={top - 18} textAnchor="middle">
          Cell size
        </text>
        <text x={left + 1.5 * cell} y={top + 1.5 * cell + 4} textAnchor="middle">
          bin
        </text>
      </g>
    </svg>
  )
}
