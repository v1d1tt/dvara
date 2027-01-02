import { Link, useLocation } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import * as css from './Report.css'
import { type Lines, placeOf, placeOfLine, type Quote } from './report'

/** Moves the page and the focus to a sentence of the transcript. */
function show(place: string) {
  const sentence = document.getElementById(place)
  sentence?.scrollIntoView({ block: 'center' })
  sentence?.focus({ preventScroll: true })
}

/** The address keeps the place, so the back button leads back here. */
export const QuoteLink = ({ quote }: { quote: Quote }) => (
  <PlaceLink place={placeOf(quote.turn, quote.sentence)}>
    {quote.text ? `‘${quote.text}’` : 'Your whole answer'}
  </PlaceLink>
)

/** The lines themselves stand in the transcript, next to the rest of the code. */
export const LinesLink = ({ lines: { turn, first_line, last_line } }: { lines: Lines }) => (
  <PlaceLink place={placeOfLine(turn, first_line)}>
    {first_line === last_line
      ? `Line ${first_line} of your code`
      : `Lines ${first_line} to ${last_line} of your code`}
  </PlaceLink>
)

function PlaceLink({ place, children }: { place: string; children: string }) {
  const link = useRef<HTMLAnchorElement>(null)
  const hash = useLocation({ select: (location) => location.hash })
  const before = useRef(hash)
  useEffect(() => {
    // The button 'back' left the sentence that this quote led to.
    if (before.current === place && hash === '' && document.activeElement?.id === place) {
      link.current?.focus({ preventScroll: true })
    }
    before.current = hash
  }, [hash, place])
  return (
    <Link
      ref={link}
      to="."
      hash={place}
      hashScrollIntoView={false}
      className={css.quote}
      // The address does not change when this quote led there before.
      onClick={() => hash === place && show(place)}
    >
      {children}
    </Link>
  )
}

/** The sentence in the address of the page. The transcript marks it and takes the focus to it. */
export function usePlace(): string {
  const hash = useLocation({ select: (location) => location.hash })
  useEffect(() => {
    if (hash) show(hash)
  }, [hash])
  return hash
}
