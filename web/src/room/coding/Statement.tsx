import * as page from '../../ui/Page.css'

/** The text of a problem. An empty line starts a paragraph, and lines with '- ' are a list. */
export function Statement({ text }: { text: string }) {
  return text
    .trim()
    .split(/\n\s*\n|\n(?=- )(?<!\n- .*\n)/)
    .map((part) =>
      part.startsWith('- ') ? (
        <ul key={part} className={page.list}>
          {part.split('\n').map((line) => (
            <li key={line}>{line.slice(2)}</li>
          ))}
        </ul>
      ) : (
        <p key={part}>{part}</p>
      ),
    )
}
