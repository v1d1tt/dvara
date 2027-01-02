import codeMirror from '../../node_modules/@codemirror/state/LICENSE?raw'
import apache from '../../node_modules/phonon-tts/LICENSE-APACHE?raw'
import parts from '../../node_modules/phonon-tts/THIRD_PARTY_LICENSES.md?raw'
import { PageTitle, Sheet } from '../ui/Page'
import * as css from '../ui/Page.css'
import { licence } from './Licences.css'

const model = 'https://huggingface.co/gradium/phonon-31m-en'
const voices = 'https://huggingface.co/gradium/phonon-voices'
const clang = 'https://github.com/YoWASP/clang'
const llvm = 'https://llvm.org/LICENSE.txt'
const pyodide = 'https://github.com/pyodide/pyodide/tree/314.0.8'
const python = 'https://docs.python.org/3/license.html'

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
      <Sheet title="The coding interview">
        <ul className={css.list}>
          <li>
            <a href={clang} className={css.link}>
              @yowasp/clang
            </a>
            , the C++ compiler, by Catherine and others. The package says ISC, and the text in its
            repo is the Apache License 2.0. The compiler inside is LLVM, with the{' '}
            <a href={llvm} className={css.link}>
              Apache License 2.0 with LLVM exceptions
            </a>
            .
          </li>
          <li>
            browser_wasi_shim, which gives a C++ program its input and output, by bjorn3. Apache
            License 2.0 or MIT.
          </li>
          <li>
            <a href={pyodide} className={css.link}>
              Pyodide
            </a>
            , Python for the browser. Mozilla Public License 2.0, and its source is behind this
            link. The Python inside has the{' '}
            <a href={python} className={css.link}>
              licence of the Python Software Foundation
            </a>
            .
          </li>
          <li>CodeMirror, the editor, by Marijn Haverbeke and others. MIT License.</li>
        </ul>
        <p>We did not change them. They come from our own site, compressed.</p>
      </Sheet>
      <Sheet title="The full texts">
        <Text name="Apache License 2.0" text={apache} />
        <Text name="MIT License of CodeMirror" text={codeMirror} />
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
