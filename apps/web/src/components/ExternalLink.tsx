import { Link } from '@heroui/react'
import type { ReactNode } from 'react'

type ExternalLinkProps = {
  href: string
  children: ReactNode
}

/** A link to another site, opened in a new tab, which it says. */
export const ExternalLink = ({ href, children }: ExternalLinkProps) => {
  return (
    <Link href={href} target="_blank" rel="noreferrer">
      {children}
      <Link.Icon />
      <span className="sr-only">(opens in a new tab)</span>
    </Link>
  )
}
