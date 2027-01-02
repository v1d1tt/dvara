import { type ReactNode, useEffect, useId, useState } from 'react'
import { Radio, RadioGroup } from 'react-aria-components'
import type { RoomNow, SendToRoom } from '../room/machine'
import * as field from '../ui/Field.css'
import { Wrong } from '../ui/Loaded'
import { Sheet } from '../ui/Page'
import * as page from '../ui/Page.css'
import type { useVoiceChoice } from './choice'
import { Level } from './Level'
import { devices } from './microphone'
import { loadVoice, useVoiceState } from './speaker'
import { OnlyIEnd, VoiceChoice } from './VoiceChoice'
import { troubles } from './words'

type Props = {
  now: RoomNow
  send: SendToRoom
  choice: ReturnType<typeof useVoiceChoice>
  ownAccount: boolean
  /** The button that starts. */
  children: ReactNode
}

/** Before the first question: type or speak, which voice, and a try of the microphone. */
export function Setup({ now, send, choice, ownAccount, children }: Props) {
  const { isOn, voice, change } = choice
  const isOpen = now.matches({ voice: { on: 'waiting' } })
  const { trouble } = now.context

  // The person chose it, now or at the last visit. Then the files are already here.
  useEffect(() => {
    if (isOn && voice !== 'device') void loadVoice()
  }, [isOn, voice])

  return (
    <Sheet title="How you answer">
      <RadioGroup
        className={page.choices}
        aria-label="How you answer"
        value={isOn ? 'voice' : 'text'}
        onChange={(value) => {
          change({ voice_on: value === 'voice', ...(value === 'voice' && { voice }) })
          if (value === 'text') send({ type: 'VOICE_OFF' })
        }}
      >
        <Radio value="text" className={field.check}>
          <span className={field.round} />
          <span>I type</span>
        </Radio>
        <Radio value="voice" className={field.check}>
          <span className={field.round} />
          <span>
            I speak{' '}
            <span className={page.small}>You see your words and can change them by hand.</span>
          </span>
        </Radio>
      </RadioGroup>
      {isOn && (
        <>
          <VoiceChoice choice={choice} />
          {voice !== 'device' && <Loading />}
          <div className={field.field}>
            <p className={field.label}>Your microphone</p>
            {isOpen && (
              <Microphone
                device={now.context.choice.device}
                choose={(device) => send({ type: 'VOICE_ON', choice: { device } })}
              />
            )}
            {trouble && <p role="alert">{troubles[trouble]}</p>}
            <p className={page.small}>
              {ownAccount ? 'OpenRouter' : 'Cloudflare'} turns your speech into text. We never save
              the sound.
            </p>
          </div>
          <OnlyIEnd choice={choice} />
        </>
      )}
      <Wrong error={choice.error} />
      {children}
    </Sheet>
  )
}

const MEGABYTES = 65

/** The way of the model to this browser. */
export function Loading() {
  const { is, part } = useVoiceState()
  const id = useId()
  const loaded = Math.round(part * MEGABYTES)
  return (
    <div className={field.field}>
      {is === 'loading' && (
        <>
          <p id={id} className={page.small}>
            The voice loads: {loaded} of {MEGABYTES} MB. Later visits load nothing. You can start
            now and read the first question.
          </p>
          <progress aria-labelledby={id} max={1} value={part} />
        </>
      )}
      <p role="status" className={page.small}>
        {is === 'ready' && 'The voice is ready.'}
        {is === 'failed' &&
          'Delia and Aditya do not work in this browser. The voice of your device asks the questions, or you read them.'}
      </p>
    </div>
  )
}

function Microphone({ device, choose }: { device: string; choose: (device: string) => void }) {
  const id = useId()
  const [all, setAll] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    const look = () => void devices().then(setAll)
    look()
    navigator.mediaDevices?.addEventListener('devicechange', look)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', look)
  }, [])
  return (
    <div className={page.form} style={{ width: '100%' }}>
      <p role="status">Say a sentence. The line moves when the microphone hears you.</p>
      <Level />
      {all.length > 1 && (
        <div className={field.field}>
          <label htmlFor={id} className={page.small}>
            Which microphone
          </label>
          <select
            id={id}
            className={field.input}
            value={device}
            onChange={(event) => choose(event.target.value)}
          >
            {all.map(({ deviceId, label }) => (
              <option key={deviceId} value={deviceId}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )
}
