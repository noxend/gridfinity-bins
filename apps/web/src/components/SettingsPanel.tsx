import { ChevronDown, ChevronUp } from 'lucide-react'
import { Accordion, Button, Card, Tabs } from '@heroui/react'
import type { Key } from '@heroui/react'
import { useState } from 'react'
import type { ReactNode, Ref } from 'react'
import type { Mode } from '../lib/api'

export type Section = { id: string; title: ReactNode; body: ReactNode }

const MODE_NAMES: Record<Mode, string> = { bin: 'Bin', baseplate: 'Baseplate' }
const MODES = Object.keys(MODE_NAMES) as Mode[]
// Open at first; About stays folded.
const OPEN_SECTIONS = ['fit', 'size', 'inside', 'space']

const isMode = (key: Key): key is Mode => {
  return MODES.includes(key as Mode)
}

type SettingsPanelProps = {
  ref: Ref<HTMLDivElement>
  title: string
  subtitle: string
  mode: Mode
  sections: Record<Mode, Section[]>
  isDisabled: boolean
  onSwitch: (mode: Mode) => void
}

/** The settings, a tab for each kind of build; folded, only the header with the title. */
export const SettingsPanel = (props: SettingsPanelProps) => {
  const [isOpen, setOpen] = useState(true)
  const FoldIcon = isOpen ? ChevronDown : ChevronUp

  const switchTo = (key: Key) => {
    if (isMode(key)) {
      props.onSwitch(key)
    }
  }

  return (
    <div ref={props.ref} className="group/panel settings-panel" data-open={isOpen}>
      <Card className="floating floating-sheet min-h-0 flex-1 gap-0 p-0">
        <Card.Header className="flex-row items-center gap-3 py-3 pr-3 pl-4">
          <div className="min-w-0 flex-1">
            <Card.Title className="truncate text-base" render={(title) => <h1 {...title} />}>
              {props.title}
            </Card.Title>
            <Card.Description className="group-data-[open=true]/panel:truncate">
              {props.subtitle}
            </Card.Description>
          </div>

          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            aria-label={isOpen ? 'Fold the settings' : 'Show the settings'}
            aria-expanded={isOpen}
            onPress={() => setOpen((open) => !open)}
          >
            <FoldIcon className="lg:rotate-90" />
          </Button>
        </Card.Header>

        {isOpen && (
          <Card.Content className="min-h-0 flex-1 overflow-y-auto p-0">
            <Tabs selectedKey={props.mode} onSelectionChange={switchTo}>
              <Tabs.ListContainer className="mx-4 mb-1">
                <Tabs.List aria-label="What to build" className="w-full">
                  {MODES.map((each) => (
                    <Tabs.Tab key={each} id={each} isDisabled={props.isDisabled}>
                      {MODE_NAMES[each]}
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.ListContainer>

              {MODES.map((each) => (
                <Tabs.Panel key={each} id={each} className="p-0">
                  <Accordion allowsMultipleExpanded defaultExpandedKeys={OPEN_SECTIONS}>
                    {props.sections[each].map((section) => (
                      <Accordion.Item key={section.id} id={section.id}>
                        <Accordion.Heading level={2}>
                          <Accordion.Trigger>
                            {section.title}
                            <Accordion.Indicator />
                          </Accordion.Trigger>
                        </Accordion.Heading>
                        <Accordion.Panel>
                          <Accordion.Body>{section.body}</Accordion.Body>
                        </Accordion.Panel>
                      </Accordion.Item>
                    ))}
                  </Accordion>
                </Tabs.Panel>
              ))}
            </Tabs>
          </Card.Content>
        )}
      </Card>
    </div>
  )
}
