# 0006. The server listens, the browser speaks

- Status: accepted. The voice is tested. The listener is open until the speech test has run.
- Date: 2026-12-26

## Context

The interview is spoken in both directions. The site has no money for speech services, and it must not keep anybody's voice. Many words are technical, and many visitors speak English with an Indian accent.

The first plan used one free service for both directions. While we planned, the service removed its free voice model. The other voice there costs a whole day of our free units for one interview.

## Decision

**Listening: Whisper large v3 turbo at Cloudflare Workers AI.**

1. The page cuts the speech at pauses, or after 20 s, and sends each piece as 16 kHz mono WAV with its number.
2. The server adds the technical words of the question as a hint and passes the piece on. It never saves the sound.
3. Text for a piece without speech is dropped. Whisper can invent sentences for silence.
4. The person sees the text at once and can correct it. The server keeps both versions.
5. If the model fails, a smaller Whisper takes over. After three failed pieces the page changes to typing.

**Speaking: Phonon, a small open voice model that runs in the visitor's browser.**

1. The browser loads the model from Hugging Face, once, and only after the person chose voice. The address names one exact version of the file.
2. The page gives each sentence to the voice as soon as it is complete.
3. The microphone is off while the voice speaks. So the interviewer never hears itself.
4. If Phonon cannot load, the page uses a voice of the computer. It takes only voices that run on the computer itself, because some browser voices send the text to another company. Without such a voice, only the text shows.

**Turns.** The space key or a button ends the answer. After 4 s of silence a countdown shows, and speaking stops it. The same key stops the interviewer.

## What we measured for the voice

The limits were written before the test. The browsers are the test builds of Playwright. 'Slow' is the owner's Mac, slowed down about 8 times. It stands in for a cheap laptop.

| | Limit | Chromium | Firefox | WebKit |
|---|---|---|---|---|
| First sound, normal computer | 1.5 s | 0.22 s | 0.22 s | 0.22 s |
| First sound, slow computer | 3 s | 0.26 s | 0.28 s | 0.41 s |
| Time to make 1 s of speech, slow computer, three threads | 0.7 s | 0.31 s | 0.36 s | 0.43 s |
| The same with one thread | 0.7 s | 0.62 s | 0.76 s, fails | 0.87 s, fails |
| Silent after a stop | 0.2 s | 0.02 s | 0.02 s | 0.02 s |

The download is 70.7 MB. The voice needs about 570 MB of memory in Chromium. On the slow computer, WebKit had one break of 1.2 s in a first sentence.

## The test for the listener

The limits were written before the first run. The owner reads 8 texts with technical words and answers 2 questions freely. The 8 texts decide, because their words are known. The test adds silence and quiet noise itself.

| Limit | Value |
|---|---|
| Wrong words | 10% or less |
| Technical words that are right | 90% or more |
| Text for silence | none |
| Hint words that nobody said | none |
| Time for one piece, median | 1.5 s or less |

If no setting passes, we stop and ask the owner.

## Rules for the code

- Stopping needs two steps: cancel the voice, and stop the sound output. After `cancel()` alone, up to 10 s of finished sound still played.
- Every page sends two isolation headers: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Only then the voice gets three threads. With one thread it is too slow for a slow computer in Firefox and WebKit. The interview room alone is not enough, because the app moves between pages without a new load.
- The page opens the sound output on the click on 'Start interview'. On a slow computer the first opening took up to 0.3 s.
- The voice of the computer speaks from a hidden frame, and a stop removes the frame. Without this, Firefox did not speak again after the first stop.
- Pieces can arrive twice or in the wrong order. The number of the piece decides.
- Tests check that no sound is in the database, in a file or in a log.

## Options considered

- Speech recognition of the browser: free. But some browsers send the sound to a service of their own, and recognition on the device does not work in every browser.
- Whisper in the browser: private. The large model is a very big download. We did not test the small ones with technical words.
- Kokoro, another open voice: on a slow computer the first sound came after 10 s in Chromium and 16 s in Firefox.
- Paid voices: better sound, but the site must cost nothing.

## Consequences

- The voice costs no units, so the free units of a day are enough for more interviews.
- Hugging Face sees the IP address of the visitor once. The privacy page says this.
- Phonon has American and British voices, but no Indian one. The owner chooses one voice for the product.
- The first voice interview starts with a download of about 70 MB. The page shows the size and the progress, and the interview can start with text.

## Not tested yet

- How the voices and the technical words sound. The owner listens. If a word sounds wrong, the page changes its spelling before it speaks.
- The load of the whole model from Hugging Face. In the test it came from our own server. One small voice file did load from there under all our headers, in all three browsers.
- The released browsers, phones and a real cheap laptop.
