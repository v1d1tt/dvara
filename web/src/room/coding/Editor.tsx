import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language'
import { Compartment, EditorState } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useEffect, useEffectEvent, useRef } from 'react'
import type { Language } from '../../run/tools'
import { text } from '../../ui/text'
import { vars } from '../../ui/theme.css'
import * as css from './Workspace.css'
import { names } from './words'

type Props = {
  language: Language
  code: string
  isReadOnly: boolean
  onChange: (code: string) => void
  onPaste: (characters: number) => void
  /** Ctrl or Cmd with Enter. */
  onRun: () => void
}

const { color } = vars
const grammar = { cpp: cpp(), python: python(), javascript: javascript() }

const look = EditorView.theme({
  '&': { height: '100%', color: color.ink, backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { ...text('code'), overflow: 'auto' },
  '.cm-content': { padding: '10px 0', caretColor: color.ink },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { color: color.soft, backgroundColor: 'transparent', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 4px 0 12px', minWidth: '40px' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: color['page-top'] },
  '.cm-cursor': { borderLeftColor: color.ink },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: color.pick },
  '&.cm-focused .cm-matchingBracket': {
    backgroundColor: 'transparent',
    outline: `1px solid ${color.field}`,
  },
})

/** Only the quiet colours of the page. A strong colour would shout. */
const colours = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.modifier, tags.operatorKeyword],
    color: color.main,
    fontWeight: '500',
  },
  { tag: [tags.comment, tags.meta], color: color.soft },
  { tag: [tags.string, tags.number, tags.bool, tags.null], color: color.main },
])

const locked = new Compartment()
const readOnly = (isReadOnly: boolean) => EditorState.readOnly.of(isReadOnly)

/**
 * The editor for one language. It lives in a shadow root: there its styles need no `<style>` tag,
 * so the policy header of the site stays strict.
 */
export default function Editor({ language, code, isReadOnly, ...on }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(undefined)
  const change = useEffectEvent(on.onChange)
  const paste = useEffectEvent(on.onPaste)
  const run = useEffectEvent(on.onRun)

  // biome-ignore lint/correctness/useExhaustiveDependencies: the next effect brings a new text
  useEffect(() => {
    if (!host.current) return
    const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: 'open' })
    const label = `Your code in ${names[language]}. Press Escape and then Tab to leave the editor.`
    const runs = () => {
      run()
      return true
    }
    const editor = new EditorView({
      root,
      parent: root,
      state: EditorState.create({
        doc: code,
        extensions: [
          keymap.of([{ key: 'Mod-Enter', run: runs }]),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          drawSelection(),
          history(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of('    '),
          EditorState.tabSize.of(4),
          grammar[language],
          syntaxHighlighting(colours),
          look,
          locked.of(readOnly(isReadOnly)),
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) change(update.state.doc.toString())
          }),
          EditorView.domEventHandlers({
            paste: (event) => {
              paste(event.clipboardData?.getData('text/plain').length ?? 0)
            },
          }),
        ],
      }),
    })
    view.current = editor
    return () => editor.destroy()
  }, [language])

  // For example the text from another window.
  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === code) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } })
  }, [code])

  useEffect(() => {
    view.current?.dispatch({ effects: locked.reconfigure(readOnly(isReadOnly)) })
  }, [isReadOnly])

  // `data-own-keys`: here the space key writes a space, also in an interview by voice.
  return <div ref={host} data-own-keys className={css.host} />
}
