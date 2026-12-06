import { Label, Switch } from '@heroui/react'
import { Info } from './Info'

type Feature = 'label' | 'scoop' | 'lid' | 'frame' | 'dividers'

type FeatureNote = {
  /** The picture in /features/ that shows it. */
  feature: Feature
  description: string
}

// Each picture is 757 wide; the frame and the dividers show a 2x2 bin, taller than the others.
const PICTURE_HEIGHT: Record<Feature, number> = {
  label: 587,
  scoop: 587,
  lid: 587,
  frame: 636,
  dividers: 595,
}

type OptionProps = {
  label: string
  about: FeatureNote
  isSelected: boolean
  isDisabled: boolean
  onChange: (value: boolean) => void
}

/** A switch, and beside its label an info icon that shows the feature. */
export const Option = (props: OptionProps) => {
  const toggle = (
    <Switch isSelected={props.isSelected} isDisabled={props.isDisabled} onChange={props.onChange}>
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        <Label className="font-normal">{props.label}</Label>
      </Switch.Content>
    </Switch>
  )

  const { feature, description } = props.about

  return (
    <div className="flex items-center gap-2">
      {toggle}
      <Info name={`About the ${props.label.toLowerCase()}`}>
        {/* The description below says what the picture shows. */}
        <img
          src={`/features/${feature}.webp`}
          alt=""
          width={757}
          height={PICTURE_HEIGHT[feature]}
          className="h-auto w-full"
        />
        <p className="mt-2">{description}</p>
      </Info>
    </div>
  )
}
