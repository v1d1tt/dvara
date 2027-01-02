import { useEffect, useRef, useState } from 'react'
import { Label, Radio, RadioGroup } from 'react-aria-components'
import { Button } from '../ui/Button'
import { Check } from '../ui/Field'
import * as field from '../ui/Field.css'
import * as page from '../ui/Page.css'
import type { VoiceChoice as Choice } from './choice'
import { speakWithDevice } from './deviceVoice'
import aditya from './samples/aditya.mp3'
import delia from './samples/delia.mp3'
import type { VoiceName } from './speaker'
import * as css from './Voice.css'

const voices: { name: VoiceName; label: string; note: string }[] = [
  { name: 'delia', label: 'Delia', note: 'American English' },
  { name: 'aditya', label: 'Aditya', note: 'Indian English' },
  { name: 'device', label: 'The voice of this device', note: 'Loads nothing' },
]
const SAMPLE = 'Hello. I ask the questions in your interview. Take your time to think.'

type Props = { choice: Choice }

/** Which voice asks the questions, each with a short sample. */
export function VoiceChoice({ choice }: Props) {
  const { voice, hasDeviceVoice, change } = choice
  // The voice of the device always has its row. Some browsers know it only after a second, and a new
  // row would move a button away from a finger.
  const isOff = (name: VoiceName) => name === 'device' && !hasDeviceVoice
  return (
    <RadioGroup
      className={css.voices}
      value={voice}
      onChange={(name) => change({ voice: name as VoiceName })}
    >
      <Label className={field.label}>The voice of the interviewer</Label>
      {voices.map(({ name, label, note }) => (
        <div key={name} className={css.voice}>
          <Radio value={name} className={field.check} isDisabled={isOff(name)}>
            <span className={field.round} />
            <span>
              {label}{' '}
              <span className={page.small}>
                {name === 'device' && hasDeviceVoice === false ? 'Not available' : note}
              </span>
            </span>
          </Radio>
          <Sample name={name} label={label} isOff={isOff(name)} />
        </div>
      ))}
    </RadioGroup>
  )
}

type SampleProps = { name: VoiceName; label: string; isOff: boolean }

function Sample({ name, label, isOff }: SampleProps) {
  const [isPlaying, setPlaying] = useState(false)
  const stop = useRef<AbortController>(null)
  useEffect(() => () => stop.current?.abort(), [])

  async function play() {
    stop.current?.abort()
    if (isPlaying) return
    stop.current = new AbortController()
    const { signal } = stop.current
    setPlaying(true)
    if (name === 'device') await speakWithDevice([SAMPLE], signal)
    else await playFile(name === 'delia' ? delia : aditya, signal)
    setPlaying(false)
  }

  return (
    <Button
      look="light"
      isDisabled={isOff}
      aria-label={`${isPlaying ? 'Stop' : 'Listen to'} ${label}`}
      onPress={play}
    >
      {isPlaying ? 'Stop' : 'Listen'}
    </Button>
  )
}

function playFile(file: string, signal: AbortSignal): Promise<void> {
  const sound = new Audio(file)
  return new Promise((resolve) => {
    const end = () => {
      sound.pause()
      resolve()
    }
    signal.addEventListener('abort', end)
    sound.onended = end
    sound.onerror = end
    sound.play().catch(end)
  })
}

export function OnlyIEnd({ choice }: Props) {
  return (
    <Check isSelected={choice.onlyIEnd} onChange={(only_i_end) => choice.change({ only_i_end })}>
      <span>
        Only I end my answer{' '}
        <span className={page.small}>
          Without this, an answer goes after 4 seconds of silence and a countdown of 3.
        </span>
      </span>
    </Check>
  )
}
