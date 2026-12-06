import { ArrowDownToLine } from 'lucide-react'
import { Alert, Button, Toolbar } from '@heroui/react'
import { fileUrl } from '../lib/api'
import type { Failure } from '../hooks/useBuilds'
import type { Build } from '../lib/api'

const download = (id: string) => {
  const link = document.createElement('a')
  link.href = fileUrl(id)
  link.click()
}

type ProjectBarProps = {
  built: Build | null
  isBuilding: boolean
  failure: Failure | null
}

/** The top right: the download of what is shown, and below it what went wrong. */
export const ProjectBar = ({ built, isBuilding, failure }: ProjectBarProps) => {
  return (
    <div className="top-actions">
      {built && (
        <Toolbar aria-label="Project" className="floating floating-bar pointer-events-auto">
          <Button variant="primary" isDisabled={isBuilding} onPress={() => download(built.id)}>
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
