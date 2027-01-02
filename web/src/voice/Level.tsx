import { type RefObject, useEffect, useRef } from 'react'
import { meters } from './meter'
import * as css from './Voice.css'

/** Moves `--level` of an element with the loudness, from 0 to 1. It rises fast and falls slowly,
 * so it follows the voice and does not flicker. */
export function useLevel(element: RefObject<HTMLElement | null>, who: keyof typeof meters | null) {
  useEffect(() => {
    if (!who) return
    const { style } = element.current ?? {}
    let shown = 0
    const end = meters[who].listen((level) => {
      const speed = level > shown ? 0.5 : 0.06
      shown += (level - shown) * speed
      style?.setProperty('--level', shown.toFixed(3))
    })
    return () => {
      end()
      style?.setProperty('--level', '0')
    }
  }, [element, who])
}

/** The line that moves with the voice, to see that the microphone hears something. */
export function Level() {
  const line = useRef<HTMLDivElement>(null)
  useLevel(line, 'person')
  return (
    <div ref={line} className={css.level} aria-hidden="true">
      <div className={css.levelNow} />
    </div>
  )
}
