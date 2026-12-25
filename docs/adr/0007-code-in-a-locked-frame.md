# 0007. Code runs in a locked frame in the browser

- Status: accepted, tested on 2026-12-26
- Date: 2026-12-26

## Context

Students and candidates write C++, Python or JavaScript, and the product runs it. A server that runs the code of strangers costs money and is a target. In the browser there is another danger: a team member opens a report and runs the code of a candidate. That code must not reach the member's sign-in or the team's data.

## Decision

Code runs only in the browser of the person who looks at it, and only in a locked frame.

1. The frame has `sandbox="allow-scripts"` and nothing else. So it has no origin: no cookies, no storage, no way to the main page.
2. The frame has its own policy header: `sandbox allow-scripts; default-src 'none'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`.
3. One more rule stands in the head of the frame page, after its only script: `script-src blob: 'wasm-unsafe-eval'`. From then on nothing can load, not even a script from our own site.
4. The main page loads the compiler files and keeps them in the file cache of the browser. It hands their bytes to the frame. The frame itself loads nothing.
5. In the frame, one worker holds the compiler and stays. Each run gets a new worker. The time limit ends this worker.
6. C++ uses `@yowasp/clang`, Python uses Pyodide, and JavaScript runs as it is.

## What we measured

We ran everything in Chromium, Firefox and WebKit, the engine of Safari.

| Question | Chromium | Firefox | WebKit |
|---|---|---|---|
| Does C++ compile and run in the locked frame? | yes | yes | yes |
| First time: load from this computer, start, compile | 2.7 s | 3.2 s | 2.8 s |
| Does a second visit load the files again? | no | no | no, but yes in a private window |
| Does an endless loop end at the limit, and does the next run work? | yes | yes | yes |
| 14 attacks from the worker and 6 from the frame: requests that got out | 0 | 0 | 0 |
| The same attacks without the policy rules: API requests with the session cookie | 0 | 0 | 4 |

The compiler alone, on a normal page, compared with the same programs on the computer:

| Question | `@yowasp/clang` | `browsercc` |
|---|---|---|
| Same output for 14 programs | yes, in all three | yes, in all three |
| First compile and run | 1.3 to 2.3 s | 1.1 to 2.3 s |
| Later compile and run | 0.9 to 1.5 s, also after 60 runs | up to 6.6 s after many runs. Our limit was 5 s. |
| Download with the best Brotli level | 17.1 MB | 20.5 MB |
| Memory of the whole browser, highest value (Chromium, empty: 0.7 GB) | 1.4 GB | 1.8 GB |

## What we learned

- **The frame alone is not enough.** In WebKit, a frame without the policy rules sent the session cookie to the API. A blind POST did the same. With the rules, no request left the frame in any browser. So both locks are needed. The CSRF check of the server is the third one.
- **The rule in the head has a trap.** In the body, browsers ignore it. The test found this.
- **Only classic workers start.** Chromium does not start a module worker in a frame without an origin. A classic worker made from a blob runs in all three browsers, and it takes over the rules of the frame.
- **Bytes from the main page.** The frame cannot use the file cache of the main page, and it has no network. The compiler asks for its files with `fetch`, so the worker replaces this function and answers from memory.
- **The voice headers need one more.** Every page sends the two isolation headers of [0006](0006-speech.md). So the files of the frame need `Cross-Origin-Embedder-Policy: require-corp` and also `Cross-Origin-Resource-Policy: cross-origin`. Without the last one, the frame opened in no browser. With both, the whole test passed again in all three.
- **A private window can forget the files.** The page uses the answer of the network at once. It does not read it back from the cache.
- WebKit gives the frame an empty cache of its own. Code in the frame could not see or change the cache of the main page.

## Rules for the code

- Each message from the frame is text from a stranger. The main page checks that it comes from this frame, and checks its form and size.
- 'The tests pass' from a candidate's browser is only a claim. The report says so until a member runs the tests again.
- Output ends at 1 MB and memory at 256 MB. An endless loop ends at the time limit. The next run must work after each fault.
- The compiler loads only after the person chose C++. The page shows the size first.
- The tests of slice 9 run the attacks in three browsers. They also look at the log of the server, because a request without an answer is still a request.

## Limits that the page tells the student

- C++ here has no `throw`, `try` and `catch`, and no threads. `long` and `size_t` have 32 bits, so sums need `long long`.
- **Deep recursion stops early.** A depth-first search ends at about 1,460 levels in WebKit, 3,946 in Chromium and 7,181 in Firefox. The same program on the computer reaches 129,000. So our problems never need more than 1,000 levels, and the message for this fault says 'too deep, use your own stack'.
- A small step outside an array gives no error. This is the same as on many computers, but it can hide a bug.

## Options considered

- A server that runs the code: works for every language, but costs money, and strangers' code would run on our side.
- A second address only for the frame: it would have its own cache. It also needs a second site that is always at the same version.
- `browsercc`: a good licence and faster input. It got slower with each compile in WebKit.
- C++ without compiling it: the owner prepares in C++, so this was never a real choice.

## Consequences

- The first visit to a C++ interview loads about 25 MB. The host sent the largest file as 20.9 MB (ADR 0001), and we estimate 4 MB for the rest. The free plan has 100 GB a month, so this is enough for about 4,000 first visits. Slice 9 checks that the host also compresses the second large file.
- Coding needs a computer or a large tablet, also because of the memory.
- The licence of `@yowasp/clang` is unclear: the package says ISC, its text says Apache 2.0. Slice 9 checks this and names both in the README.

## Not tested yet

Python in this frame, real Safari and Chrome, phones, Windows, and a slow network. Slice 9 tests Python first, before it builds the room.
