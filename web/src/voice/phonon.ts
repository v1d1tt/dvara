import { PhononTTS } from 'phonon-tts'

/** The voice model in the browser. Only `speaker.ts` loads this file, and only after the person
 * chose a voice: the package is big, and the model has 65 MB. */

// Each address names one exact version. The package keeps the files by their address, so a second
// visit loads nothing, and another version never gets an old file.
const HUB = 'https://huggingface.co/gradium'
const MODEL = `${HUB}/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f`
const VOICES = `${HUB}/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403/voices`

const files = {
  weights: { q8: `${MODEL}/model.q8.gguf` },
  tokenizer: `${MODEL}/tokenizer.json`,
  config: `${MODEL}/config.json`,
  voices: {
    delia: `${VOICES}/nGzMHMPAWGaJFHOo.safetensors`,
    aditya: `${VOICES}/jVVCNYgum8HHwQ3e.safetensors`,
  },
}

/** Both voices, because one has only 0.3 MB. `onProgress` gets the part of the model that is here,
 * from 0 to 1. */
export async function load(onProgress: (part: number) => void): Promise<PhononTTS> {
  const model = await PhononTTS.load({
    lang: 'en',
    model: files,
    voices: Object.keys(files.voices),
    onProgress: ({ file, loaded, total }) => {
      if (total && file === 'weights') onProgress(loaded / total)
    },
  })
  void forgetOldFiles()
  return model
}

/** The files of older versions. Without this, each new version would take 65 MB more. */
async function forgetOldFiles() {
  const now = [files.weights.q8, files.tokenizer, files.config, ...Object.values(files.voices)]
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith('phonon-tts')) continue
      const cache = await caches.open(name)
      for (const { url } of await cache.keys()) {
        if (!now.includes(url)) await cache.delete(url)
      }
    }
  } catch {
    // A browser without this storage loads the model at each visit.
  }
}
