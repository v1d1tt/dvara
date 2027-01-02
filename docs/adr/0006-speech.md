# 0006. The server listens, the browser speaks

- Status: accepted. The voice and the listener are tested. The listener understands the words, but it missed its limit for the time. The owner accepted a higher limit on 2026-12-31.
- Date: 2026-12-26

## Context

The interview is spoken in both directions. The site has no money for speech services, and it must not keep anybody's voice. Many words are technical, and many visitors speak English with an Indian accent.

The first plan used one free service for both directions. While we planned, the service removed its free voice model. The other voice there costs a whole day of our free units for one interview.

## Decision

**Listening: Whisper large v3 turbo at Cloudflare Workers AI.**

1. The page cuts the speech at pauses, or after 20 s, and sends each piece as 16 kHz mono WAV with its number.
2. The server adds the technical words of the question as a hint and passes the piece on. It never saves the sound.
3. Text for a piece without speech is dropped. Whisper can invent sentences for silence.
4. The person sees the text of a piece about 2 s after the pause and can correct it. The server keeps both versions.
5. If the model fails, a smaller Whisper takes over. After three failed pieces the page changes to typing.

**Speaking: Phonon, a small open voice model that runs in the visitor's browser.**

1. The browser loads the model from Hugging Face, once, and only after the person chose voice. The address names one exact version of the file.
2. The page gives each sentence to the voice as soon as it is complete.
3. The microphone is off while the voice speaks. So the interviewer never hears itself.
4. The person who answers chooses one of two voices before the interview: Delia (American English, the normal one) or Aditya (Indian English). The server keeps the choice for the next interview. Since slice 4 there is a third choice, the voice of the device. It loads nothing, and on a phone it is the first choice, because the model needs about 570 MB of memory. Both voice files load together with the model (256 KB each), so a change between them waits for nothing.
5. If Phonon cannot load, the page uses a voice of the computer. It takes only voices that run on the computer itself, because some browser voices send the text to another company. Without such a voice, only the text shows.

**Turns.** The space key or a button ends the answer. After 4 s of silence a countdown of 3 s shows. Speaking, a tap or any key stops it, and a switch turns it off for good. The same key stops the interviewer.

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

## The two voices

The catalogue of Phonon has no voice that was made for Indian English. But its Hindi voices also speak English with our English model, and some keep an Indian accent. We tested all six Hindi voices with the same technical texts. The owner listened and chose on 2026-12-31.

| | Delia | Aditya |
|---|---|---|
| File in [`gradium/phonon-voices`](https://huggingface.co/gradium/phonon-voices) | `voices/nGzMHMPAWGaJFHOo.safetensors` | `voices/jVVCNYgum8HHwQ3e.safetensors` |
| Words that Whisper heard wrong, of 48 | 1 | 3 |
| Heard as Indian English by Gemini Decision 2 | 0 of 10 times | 8 of 10 times |
| Speed | as measured above | the same |

Both files come from commit `6eb682034a8b7ddf8b0cc14664975b93f1bcb403` and have the Apache-2.0 licence. The check of the accent by a model is not fully steady, so it only supported the choice of the owner.

With Aditya, Whisper wrote 'Radis' for 'Redis'. So the page changes the spelling of such words before the voice speaks them.

## The test for the listener

The limits were written before the first run, and also this rule: if no setting passes, we stop and ask the owner. The owner read 8 texts with technical words, 61 s in all. Each hint also had 5 technical words that were not in the text. The test added silence and quiet noise itself. The plan also had 2 free answers. The owner left them out.

| | Limit | No extras | Silence filter | Hint words | Both |
|---|---|---|---|---|---|
| Wrong words | 10% or less | 6.8% | 7.3% | 3.1% | **3.6%** |
| Technical words that are right | 90% or more | 34 of 38 (89%) | 34 of 38 (89%) | 38 of 38 | **37 of 38 (97%)** |
| Text for silence | none | yes | none | yes | **none** |
| Hint words that nobody said | none | none | none | none | **none** |
| Time for one piece, median | 1.5 s or less | | 2.2 s | | **1.8 s, too slow** |

The two empty cells have no fair value: we measured them only in a fixed order, one setting after the other.

**The words pass.** Hint words and the silence filter together are the best setting. Without the hint, 'O of n' became 'overfan'. Without the filter, the model wrote 'Thank you.' for silence.

**The time does not pass.** We sent 48 pieces with this setting, 24 of them in mixed order with the other settings. Half of the 48 needed 1.8 s or less. About one of seven needed more than 4 s, and the slowest needed 7.8 s. The same clip took 1.0 s and 7.8 s, so the delay is at the service and not in the sound. A smaller search (1 or 2 beams in place of 5) was not faster.

**The owner decided on 2026-12-31:** we stay with this service, and the new limit is 2.5 s (median).

If a person ends the answer right after the last word, three times add up:

- 1.8 s for the text of the last piece
- 0.4 s for the judge of students, or 1.0 s for the judge of recruiter interviews
- 0.5 to 1.2 s for the first sentence of the question

That is about 3 to 4 s. So the target of 4 s has almost no reserve.

Settings: `language` is `en`, `vad_filter` is `true`, `condition_on_previous_text` is `false`. The hint goes into `initial_prompt` as one sentence: 'Interview. Words that can come: Redis, B-tree, O(n log n).'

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
- Groq, another host of the same listener: its free plan allows 10 requests a minute and 100 a day for the whole site ([limits](https://console.groq.com/docs/rate-limits)). One voice interview needs about 40 to 100 pieces (estimate). So we did not test it.
- A second request when the first one is slow: we calculated it from our times. A second request after 3 s moves the slowest tenth only from 4.5 to 4.1 s, and it costs 20% more units.

## Consequences

- The voice costs no units, so the free units of a day are enough for more interviews.
- The text of a piece sometimes needs 4 to 8 s. The page shows that it is on its way, and the person can go on speaking.
- Hugging Face sees the IP address of the visitor once. The privacy page says this.
- The Indian English voice is a Hindi voice that reads English. A few technical words need a changed spelling.
- The first voice interview starts with a download of about 70 MB. The page shows the size and the progress, and the interview can start with text.

## What slice 4 measured (2027-01-02)

The 8 clips of the owner went through the microphone code of the built page and then through the code of the server. 'Long' is all clips in one go, 60 s, which the page cut into 4 pieces.

| | Limit | 8 clips | Long | The smaller Whisper, 8 clips |
|---|---|---|---|---|
| Wrong words | 10% or less | 4.2% | 3.1% | 7.3% |
| Technical words that are right | 90% or more | 37 of 38 (97%) | 36 of 38 (95%) | 32 of 38 (84%) |

- **Time, from the owner's Mac:** 24 pieces had a median of 2.4 s, and the slowest needed 7.3 s. In an earlier run on the same day, 12 pieces had a median of 2.8 s. The limit is 2.5 s, so there is no reserve. The live site has to show its own number.
- **The backup is weak.** The smaller Whisper gave no text for a piece of 18 s within 30 s. It takes no hint, so it misses technical words. It helps with short pieces. With long ones, three lost pieces bring the person to the keyboard.
- **Technical words of all cards.** Both voices said all 173 words in a sentence, and the listener wrote down what it heard. With the spellings in `server/content/spoken.json`, 170 of 173 are right with Delia and 169 of 173 with Aditya. 'Cache' became 'cash' and 'circular wait' became 'circular weight', which sound the same.
- **The model from Hugging Face.** The built page loaded it with the headers of the live site in Chromium, Firefox and WebKit, each time with three threads. The second visit loaded nothing. Only a private window of WebKit forgets the files at a reload.
- **First sound.** In the whole room, 60 to 90 ms after the question came from the server. The target is 0.5 s.

## Not tested yet

- Free speech. The owner read texts and did not answer freely.
- The time of the listener from the server in Singapore.
- The released browsers, phones and a real cheap laptop.
- The listener on an own account at OpenRouter.
- A real screen reader.
