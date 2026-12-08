import { ArrowDownToLine, SquareArrowOutUpRight } from 'lucide-react'
import { Alert, Button, Toolbar } from '@heroui/react'
import { fileUrl } from '../lib/api'
import { studioLink } from '../lib/studio'
import type { Failure } from '../hooks/useBuilds'
import type { Build } from '../lib/api'

const follow = (href: string) => {
  const link = document.createElement('a')
  link.href = href
  link.click()
}

type ProjectBarProps = {
  built: Build | null
  isBuilding: boolean
  failure: Failure | null
}

/**
 * The top right: what is shown, opened in Bambu Studio or downloaded, and below it what went
 * wrong.
 */
export const ProjectBar = ({ built, isBuilding, failure }: ProjectBarProps) => {
  const studio = built && studioLink(built)

  return (
    <div className="top-actions">
      {built && (
        <Toolbar aria-label="Project" className="floating floating-bar pointer-events-auto">
          {studio && (
            <Button variant="primary" isDisabled={isBuilding} onPress={() => follow(studio)}>
              <SquareArrowOutUpRight />
              Open in Bambu Studio
            </Button>
          )}

          <Button
            variant={studio ? 'tertiary' : 'primary'}
            isDisabled={isBuilding}
            onPress={() => follow(fileUrl(built.id))}
          >
            <ArrowDownToLine />
            Download 3MF
          </Button>
        </Toolbar>
      )}

      {failure && (
        <Alert status="danger" className="pointer-events-auto max-w-sm backdrop-blur-xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{failure.what}</Alert.Title>
            <Alert.Description className="whitespace-pre-wrap">{failure.why}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </div>
  )
}
