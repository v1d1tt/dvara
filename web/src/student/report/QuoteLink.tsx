import { Link, useLocation } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import * as css from './Report.css'
import { placeOf, type Quote } from './report'

/** Moves the page and the focus to a sentence of the transcript. */
function show(place: string) {
  const sentence = document.getElementById(place)
  sentence?.scrollIntoView({ block: 'center' })
  sentence?.focus({ preventScroll: true })
}

/** The words of the person. The address keeps the place, so the back button leads back here. */
export function QuoteLink({ quote }: { quote: Quote }) {
  const place = placeOf(quote.turn, quote.sentence)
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
      {quote.text ? `‘${quote.text}’` : 'Your whole answer'}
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
