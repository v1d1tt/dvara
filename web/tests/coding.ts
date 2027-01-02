import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type BrowserContext, expect, type Page } from '@playwright/test'
import { call, signIn } from './people'

/** What the tests of the coding room share. */

export type Language = 'cpp' | 'python' | 'javascript'
export const LANGUAGES: Language[] = ['cpp', 'python', 'javascript']
export const NAMES = { cpp: 'C++', python: 'Python', javascript: 'JavaScript' }
const ENDINGS = { cpp: 'cpp', python: 'py', javascript: 'js' }

const PROBLEMS = join(import.meta.dirname, '../../server/content/problems')

export type Coding = { id: string; task: { title: string; version: number } }

/** A short coding interview that is started. The server chooses the problem. */
export async function coding(context: BrowserContext): Promise<Coding> {
  await signIn(context, 'Asha')
  const body = { key: crypto.randomUUID(), type: 'coding', length: 'short', fields: [] }
  const { id } = await call(context, 'POST', '/api/interviews', body)
  return call(context, 'POST', `/api/interviews/${id}/start`)
}

/** The finished program for the problem of this interview. */
export function solution({ task }: Coding, language: Language): string {
  const title = `title = "${task.title}"`
  const name = readdirSync(PROBLEMS).find((one) =>
    readFileSync(join(PROBLEMS, one, 'problem.toml'), 'utf8').includes(title),
  )
  return readFileSync(join(PROBLEMS, name ?? '', `solution.${ENDINGS[language]}`), 'utf8')
}

export const look = (context: BrowserContext, id: string) =>
  call(context, 'GET', `/api/interviews/${id}`)

/** Saves code as another window would. */
export async function put(context: BrowserContext, id: string, language: Language, code: string) {
  const { task } = await look(context, id)
  const body = { version: task.version, language, code }
  await call(context, 'PUT', `/api/interviews/${id}/code`, body)
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true })
export const editor = (page: Page) => page.getByRole('textbox', { name: /^Your code in / })
export const answer = (page: Page) => page.getByLabel('Your answer')

/** Opens the room with the code in front. */
export async function open(page: Page, id: string) {
  await page.goto(`/interviews/${id}`)
  await page.getByRole('tab', { name: 'Code' }).click()
}

/** Writes a program over the one that is there. */
export async function write(page: Page, code: string) {
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.insertText(code)
}

/** Runs the program with its own input, and gives what stands below the editor. */
export async function runOnce(page: Page, seconds = 60): Promise<string> {
  const own = button(page, 'Run with this input')
  if (!(await own.isVisible())) await page.getByText('Run with your own input').click()
  const shown = page.getByTestId('output')
  await own.click()
  await expect(button(page, 'Stop')).toHaveCount(0, { timeout: seconds * 1000 })
  await expect(shown).not.toBeEmpty()
  return shown.innerText()
}
