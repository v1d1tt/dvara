/** Reads the text of a PDF in this browser. The file never leaves it: only the text, and only
 * after the person looked at it. */

export const MOST_PAGES = 30
const MOST_BYTES = 20 * 1024 * 1024

export type PdfTrouble =
  'not_pdf' | 'password' | 'too_many_pages' | 'too_large' | 'no_text' | 'broken'

export class PdfProblem extends Error {
  constructor(readonly trouble: PdfTrouble) {
    super(`The PDF is ${trouble}`)
  }
}

/** The library is large, so it comes only now. Its worker comes from our own site. */
async function library() {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  return pdf
}

const troubles: Record<string, PdfTrouble> = {
  PasswordException: 'password',
  InvalidPDFException: 'broken',
}

export async function textOf(file: File): Promise<string> {
  if (file.size > MOST_BYTES) throw new PdfProblem('too_large')
  const data = new Uint8Array(await file.arrayBuffer())
  // The mark can stand a little later in the file.
  const start = new TextDecoder('latin1').decode(data.subarray(0, 1024))
  if (!start.includes('%PDF-')) throw new PdfProblem('not_pdf')
  const { getDocument } = await library()
  const task = getDocument({ data })
  try {
    const pdf = await task.promise
    if (pdf.numPages > MOST_PAGES) throw new PdfProblem('too_many_pages')
    const pages: string[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const { items } = await (await pdf.getPage(number)).getTextContent()
      pages.push(
        items.map((one) => ('str' in one ? one.str + (one.hasEOL ? '\n' : '') : '')).join(''),
      )
    }
    const text = tidy(pages.join('\n\n'))
    // A scan is a picture. Sometimes a page number stands in it as text.
    if ((text.match(/\p{L}/gu)?.length ?? 0) < 40) throw new PdfProblem('no_text')
    return text
  } catch (error) {
    if (error instanceof PdfProblem) throw error
    throw new PdfProblem(troubles[(error as Error)?.name] ?? 'broken')
  } finally {
    await task.destroy()
  }
}

export const tidy = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
