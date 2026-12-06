import { Box } from 'lucide-react'
import { Button, Card, EmptyState } from '@heroui/react'

type NotBuiltCardProps = {
  onBuild: () => void
}

/** What the window shows for a size the server has not built. */
export const NotBuiltCard = ({ onBuild }: NotBuiltCardProps) => {
  return (
    <Card className="floating floating-sheet w-72">
      <EmptyState className="flex flex-col items-center gap-3 text-center">
        <Box className="size-6" />
        This size is not built yet.
        <Button variant="primary" onPress={onBuild}>
          Build
        </Button>
      </EmptyState>
    </Card>
  )
}
