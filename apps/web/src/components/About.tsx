import type { ReactNode } from 'react'
import { ExternalLink } from './ExternalLink'

const REPOSITORY = 'https://github.com/noxend/gridfinity-bins'

type Credit = { name: string; href: string; note: ReactNode }

const CREDITS: Credit[] = [
  {
    name: 'Gridfinity',
    href: 'https://gridfinity.xyz/',
    note: 'the modular storage system by Zack Freedman',
  },
  {
    name: 'Gridfinity Stackable Bin with Lid',
    href: 'https://makerworld.com/en/models/792205',
    note: 'by Louis on MakerWorld, where the idea of a lid under the rim comes from',
  },
]

/** What the page is, where its code lives, and the work it stands on. */
export const About = () => {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Gridfinity bins with a snap lid, and baseplates for any space, built to order as Bambu
        Studio projects. The code is on{' '}
        <ExternalLink href={REPOSITORY}>GitHub</ExternalLink>
        .
      </p>

      <ul className="flex flex-col gap-2">
        {CREDITS.map((credit) => (
          <li key={credit.name}>
            <ExternalLink href={credit.href}>{credit.name}</ExternalLink>
            <span className="text-muted">: {credit.note}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
