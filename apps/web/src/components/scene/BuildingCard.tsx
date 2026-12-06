import { Card, Label, ProgressBar } from '@heroui/react'

/** What the window shows while the server builds. */
export const BuildingCard = () => {
  return (
    <Card className="floating floating-sheet w-80">
      <Card.Content className="items-center gap-4">
        <ProgressBar isIndeterminate aria-label="Building" className="w-full">
          <Label>Building…</Label>
          <ProgressBar.Track>
            <ProgressBar.Fill />
          </ProgressBar.Track>
        </ProgressBar>

        <p className="text-xs text-muted">A new size takes a few seconds to build.</p>
      </Card.Content>
    </Card>
  )
}
