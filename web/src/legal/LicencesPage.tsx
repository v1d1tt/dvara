import apache from '../../node_modules/phonon-tts/LICENSE-APACHE?raw'
import parts from '../../node_modules/phonon-tts/THIRD_PARTY_LICENSES.md?raw'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { licence } from './Licences.css'

const model = 'https://huggingface.co/gradium/phonon-31m-en'
const voices = 'https://huggingface.co/gradium/phonon-voices'

/** The voice runs in the browser of the visitor, so its licences belong to this site. */
export function LicencesPage() {
  return (
    <>
      <PageTitle note="Dvara uses open software in your browser. These are the parts with their own licences.">
        Licences
      </PageTitle>
      <Sheet title="The voice">
        <ul className={css.list}>
          <li>
            <a href={model} className={css.link}>
              Phonon 31M English
            </a>
            , the voice model, by Gradium. Apache License 2.0.
          </li>
          <li>
            <a href={voices} className={css.link}>
              Phonon voices
            </a>
            , with the voices Delia and Aditya, by Gradium. Apache License 2.0.
          </li>
          <li>
            phonon-tts, the program that runs the model in the browser, by Gradium. Apache License
            2.0 or MIT.
          </li>
        </ul>
        <p>
          We did not change them. Your browser loads the model and the voices from Hugging Face.
        </p>
      </Sheet>
      <Sheet title="Your CV as a PDF">
        <p>
          pdf.js reads a PDF in your browser, by Mozilla. Apache License 2.0. We did not change it.
        </p>
      </Sheet>
      <Sheet title="The full texts">
        <Text name="Apache License 2.0" text={apache} />
        <Text name="Parts inside phonon-tts" text={parts} />
      </Sheet>
    </>
  )
}

const Text = ({ name, text }: { name: string; text: string }) => (
  <details>
    <summary className={licence.name}>{name}</summary>
    <pre className={licence.text}>{text}</pre>
  </details>
)
