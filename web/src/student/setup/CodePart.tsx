import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { api, dataOf } from '../../api/client'
import { dayOf } from '../../teams/queries'
import { Button } from '../../ui/Button'
import { Confirm } from '../../ui/Confirm'
import { timeOf } from '../../ui/clock'
import { Check, Field } from '../../ui/Field'
import { Wrong } from '../../ui/Loaded'
import { Sheet } from '../../ui/Page'
import * as css from '../../ui/Page.css'
import { Facts } from './Facts'
import {
  bytesOf,
  type CodeFile,
  type Found,
  look,
  MOST_BYTES,
  MOST_FILES,
  nameOf,
  RepoProblem,
  read,
} from './github'
import { type Profile, type Repo, useChange } from './queries'

function wordsOf({ trouble, until }: RepoProblem): string {
  switch (trouble) {
    case 'name':
      return 'Write the name as owner/name, or paste the address of the repo from GitHub.'
    case 'missing':
      return 'GitHub shows no public repo with this name. It does not exist, or it is private: GitHub gives the same answer for both. Check the name, or make the repo public.'
    case 'empty':
      return 'This repo has no commit yet. Push your code first.'
    case 'limit':
      return `GitHub allows 60 questions in an hour from your network, and they are used up. ${
        until ? `Try again after ${timeOf(until.getTime())}.` : 'Try again in an hour.'
      }`
    case 'no_files':
      return 'We found no file with code that a person wrote. Choose another repo.'
    case 'offline':
      return 'GitHub does not answer. Check your connection and try again.'
  }
}

/** The public code of the person. The browser reads it from GitHub, without an account. */
export function CodePart({ profile }: { profile: Profile }) {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const search = useMutation({
    mutationFn: async () => {
      const name = nameOf(typed)
      if (!name) throw new RepoProblem('name')
      return look(name, new AbortController().signal)
    },
    onSuccess: setFound,
  })
  const isFull = profile.repos.length >= profile.most_repos

  function send(event: FormEvent) {
    event.preventDefault()
    setFound(null)
    search.mutate()
  }

  return (
    <Sheet title="Your code on GitHub">
      <p>
        Your browser reads a public repo from GitHub. You see the files before anything goes to our
        server. You can add {profile.most_repos} repos.
      </p>
      <form onSubmit={send} className={css.form} noValidate>
        <Field
          label="Repo"
          help="For example asha/notes-app, or its address on GitHub."
          value={typed}
          onChange={(value) => {
            setTyped(value)
            search.reset()
          }}
          autoComplete="off"
          problem={search.error instanceof RepoProblem ? wordsOf(search.error) : undefined}
        />
        <div className={css.actions}>
          <Button
            look="light"
            type="submit"
            isDisabled={!typed.trim()}
            isPending={search.isPending}
          >
            Look at the files
          </Button>
          <span role="status">{search.isPending && 'Your browser asks GitHub.'}</span>
        </div>
      </form>
      {found && (
        <Files
          key={`${found.name} ${found.commit}`}
          found={found}
          done={() => {
            setFound(null)
            setTyped('')
          }}
        />
      )}
      {isFull && (
        <p className={css.small}>
          You have {profile.most_repos} repos. Delete one before you add another.
        </p>
      )}
      {profile.repos.map((repo) => (
        <OneRepo key={repo.id} repo={repo} profile={profile} />
      ))}
    </Sheet>
  )
}

const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`
const SHOWN = 20

/** What goes to the server. The person can take files out and choose others. */
function Files({ found, done }: { found: Found; done: () => void }) {
  const [chosen, setChosen] = useState(found.chosen)
  const [showsAll, setShowsAll] = useState(false)
  const first = found.files.filter(({ path }) => found.chosen.includes(path))
  const rest = found.files.filter(({ path }) => !found.chosen.includes(path))
  const files = showsAll ? [...first, ...rest] : [...first, ...rest.slice(0, SHOWN - first.length)]
  const hidden = found.files.length - files.length
  const send = useChange(async () => {
    const code: CodeFile[] = await read(found, chosen, new AbortController().signal)
    if (code.reduce((sum, { text }) => sum + bytesOf(text), 0) > MOST_BYTES) {
      throw new TooLarge()
    }
    const body = { name: found.name, commit: found.commit, files: code }
    return dataOf(api.POST('/api/practice/repos', { body }))
  }, done)
  const isTooMany = chosen.length > MOST_FILES
  return (
    <div className={css.form}>
      <fieldset className={css.choices}>
        <legend className={css.legend}>
          Files of {found.name} <span className={css.small}>commit {found.commit.slice(0, 7)}</span>
        </legend>
        <p className={css.small}>
          {found.readme
            ? `${found.readme.path} goes too, if you send the files.`
            : 'This repo has no README.'}{' '}
          Files that can hold a secret, such as .env, never go.
        </p>
        {found.isCut && <p>This repo is very large. We see only a part of its files.</p>}
        {files.map(({ path, size }) => (
          <Check
            key={path}
            isSelected={chosen.includes(path)}
            onChange={(isOn) => {
              setChosen(isOn ? [...chosen, path] : chosen.filter((one) => one !== path))
              send.reset()
            }}
          >
            <span>
              {path} <span className={css.small}>{kilobytes(size)}</span>
            </span>
          </Check>
        ))}
      </fieldset>
      {hidden > 0 && (
        <div>
          <Button look="light" onPress={() => setShowsAll(true)}>
            Show {hidden} more files
          </Button>
        </div>
      )}
      {isTooMany && (
        <p role="alert" className={css.problem}>
          You chose {chosen.length} files, and {MOST_FILES} is the most.
        </p>
      )}
      <div className={css.actions}>
        <Button
          look="light"
          isDisabled={chosen.length === 0 || isTooMany}
          isPending={send.isPending}
          onPress={() => send.mutate(undefined)}
        >
          Send {chosen.length === 1 ? 'this file' : `these ${chosen.length} files`}
        </Button>
        <Button look="light" onPress={done}>
          Cancel
        </Button>
        <span role="status">{send.isPending && 'This takes about 15 seconds.'}</span>
      </div>
      <Trouble error={send.error} />
    </div>
  )
}

class TooLarge extends Error {}

function Trouble({ error }: { error: unknown }) {
  if (!(error instanceof RepoProblem || error instanceof TooLarge)) return <Wrong error={error} />
  return (
    <p role="alert" className={css.problem}>
      {error instanceof RepoProblem
        ? wordsOf(error)
        : 'These files have more than 200 KB together. Take a large one out.'}
    </p>
  )
}

function OneRepo({ repo, profile }: { repo: Repo; profile: Profile }) {
  const remove = useChange(() =>
    dataOf(api.DELETE('/api/practice/repos/{repo}', { params: { path: { repo: repo.id } } })),
  )
  return (
    <div className={css.form}>
      <p>
        <a href={`https://github.com/${repo.name}/tree/${repo.commit}`} className={css.link}>
          {repo.name}
        </a>{' '}
        <span className={css.small}>
          {repo.files.length === 1 ? '1 file' : `${repo.files.length} files`}, read on{' '}
          {dayOf(repo.read_at)}
        </span>
      </p>
      <Facts
        source="repo"
        repo={repo.id}
        name={repo.name}
        facts={profile.facts.filter((fact) => fact.repo === repo.id)}
      />
      <div className={css.actions}>
        <Confirm
          label={`Delete ${repo.name}`}
          question="The facts from this repo go away, also those that you wrote. The repo on GitHub stays."
          yes="Delete it here"
          run={() => remove.mutate(undefined)}
          isPending={remove.isPending}
          error={remove.error}
        />
      </div>
    </div>
  )
}
