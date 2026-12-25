# 0010. A static React app with types from the server

- Status: accepted. Slice 1 proves the marked points.
- Date: 2026-12-25

## Context

The interview room has many things that happen at the same time: voice, microphone, camera, network, timer and editor. Two builders work on two sides of the app. A wrong field name between page and server is the most common fault in such a setup.

## Decision

- The page is a static React app, built with Vite. The server gives only data. There is no rendering on the server, because the app is behind a sign-in.
- The room is an XState machine with parallel parts. The page never keeps its own idea of the interview state. The server's state wins.
- Django Ninja writes an OpenAPI file. `openapi-typescript` makes the types and `openapi-fetch` calls the routes. CI makes the types again and fails when they differ.
- TanStack Query holds the data from the server. TanStack Router holds the address, including filters.
- Styles are vanilla-extract files with one set of tokens. React Aria Components give the behaviour of buttons, dialogs, tables and lists.
- Heavy parts load only in the room that needs them: voice, code editor, compilers, drawing board, face check, PDF reader.

## Policy header

Scripts come only from our own site, plus `'wasm-unsafe-eval'` for WebAssembly. Connections go only to our own site, Hugging Face (voice), and the two public GitHub addresses (reading a repo). No inline script, so Vite runs with `assetsInlineLimit: 0`.

Every page also sends the two isolation headers of [0006](0006-speech.md). So a picture from another site does not load without its permission. We use none, not even the profile pictures of GitHub and Google.

## To prove in slice 1

- `openapi-typescript` 7.13 asks for TypeScript 5. The app uses TypeScript 7. The tool must run with its own copy. If that fails, `@hey-api/openapi-ts` is the other choice.
- vanilla-extract, TanStack Router and Vitest with Vite 8 and TypeScript 7.
- The strict header with React Aria.

## Options considered

- Next.js: renders on a server. This app does not need that.
- SvelteKit or SolidJS: smaller and good. The owner chose React.
- Tailwind with shadcn/ui: fast, but it makes every site look the same.
