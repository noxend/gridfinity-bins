import type { Part } from './api'

// Short labels for the server's part stems; anything else keeps its name in Studio.
const LABELS: Record<string, string> = {
  bin: 'Bin',
  lid: 'Lid',
  frame: 'Grid frame',
  'divider-y': 'Front to back',
  'divider-x': 'Side to side',
  assembled: 'Assembled',
  cap: 'Cap',
}

// A baseplate's pieces go by their place alone: A1, B1, A2.
const PIECE = /^piece-([a-z]+\d+)$/

export const partLabel = (part: Part): string => {
  const piece = PIECE.exec(part.stem)
  let label = LABELS[part.stem] ?? part.name

  if (piece !== null) {
    label = piece[1].toUpperCase()
  }

  if (part.count > 1) {
    return `${label} ×${part.count}`
  }

  return label
}
