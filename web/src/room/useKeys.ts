import { useEffect } from 'react'
import type { RoomNow, SendToRoom } from './machine'

/** These use the space key themselves. */
const OWN_SPACE =
  'input, textarea, select, button, a, summary, [role="tab"], [role="dialog"], [role="alertdialog"], [data-own-keys]'

/** The space key ends an answer. Any other sign of the person stops the countdown. */
export function useKeys(now: RoomNow, send: SendToRoom) {
  const isOn = now.matches({ voice: { on: 'turn' } })
  const isCounting = now.matches({ voice: { on: { turn: { hearing: 'countdown' } } } })
  useEffect(() => {
    if (!isOn) return
    const key = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null
      const isOurs = event.code === 'Space' && !target?.closest(OWN_SPACE)
      if (!isOurs || isCounting) send({ type: 'HOLD' })
      if (!isOurs) return
      // The browser would move the page.
      event.preventDefault()
      if (!isCounting && !event.repeat) send({ type: 'DONE' })
    }
    const hold = () => send({ type: 'HOLD' })
    const options = { capture: true }
    window.addEventListener('keydown', key, options)
    window.addEventListener('pointerdown', hold, options)
    document.addEventListener('visibilitychange', hold)
    return () => {
      window.removeEventListener('keydown', key, options)
      window.removeEventListener('pointerdown', hold, options)
      document.removeEventListener('visibilitychange', hold)
    }
  }, [isOn, isCounting, send])
}
