/** A box seen from the front right, its width, depth and height marked. */
export const ObjectAxes = () => {
  return (
    <svg viewBox="0 0 280 160" className="h-auto w-full text-foreground" aria-hidden="true">
      <defs>
        <marker
          id="axis-end"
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

      <g fill="currentColor" stroke="currentColor" strokeLinejoin="round">
        <path d="M120 30 H230 L180 60 H70 Z" fillOpacity="0.22" />
        <path d="M180 60 L230 30 V90 L180 120 Z" fillOpacity="0.32" />
        <path d="M70 60 H180 V120 H70 Z" fillOpacity="0.12" />
      </g>

      <g
        stroke="currentColor"
        strokeWidth="1.2"
        markerStart="url(#axis-end)"
        markerEnd="url(#axis-end)"
      >
        <line x1="72" y1="138" x2="178" y2="138" />
        <line x1="190" y1="128" x2="236" y2="100" />
        <line x1="54" y1="62" x2="54" y2="118" />
      </g>

      <g fill="currentColor" fontSize="12">
        <text x="125" y="155" textAnchor="middle">
          Width
        </text>
        <text x="222" y="126">
          Depth
        </text>
        <text x="46" y="94" textAnchor="end">
          Height
        </text>
        <text x="125" y="95" textAnchor="middle" fillOpacity="0.6">
          front
        </text>
      </g>
    </svg>
  )
}
