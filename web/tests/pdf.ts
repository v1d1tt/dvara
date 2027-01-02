/** Small made-up PDFs for the tests. No page of a real person is in this repo. */

type Kind = { pages?: string[][]; isLocked?: boolean }

const plain = (text: string) => text.replace(/[\\()]/g, (sign) => `\\${sign}`)

export function pdf({ pages = [['']], isLocked = false }: Kind): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, n) => `${4 + n * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  pages.forEach((lines, n) => {
    const text = lines.map((line) => `(${plain(line)}) Tj T*`).join(' ')
    // A page without lines is a scan: it shows only a shape.
    const drawn = lines.join('') ? `BT /F1 11 Tf 14 TL 50 780 Td ${text} ET` : '50 50 400 600 re f'
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + n * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
      `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
    )
  })
  if (isLocked) {
    const key = `<${'5a'.repeat(32)}>`
    objects.push(`<< /Filter /Standard /V 1 /R 2 /Length 40 /P -4 /O ${key} /U ${key} >>`)
  }
  let body = '%PDF-1.4\n'
  const places = objects.map((object, n) => {
    const place = body.length
    body += `${n + 1} 0 obj\n${object}\nendobj\n`
    return `${String(place).padStart(10, '0')} 00000 n \n`
  })
  const lock = isLocked ? ` /Encrypt ${objects.length} 0 R /ID [<00> <00>]` : ''
  const size = objects.length + 1
  return Buffer.from(
    `${body}xref\n0 ${size}\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size ${size} /Root 1 0 R${lock} >>\nstartxref\n${body.length}\n%%EOF\n`,
    'latin1',
  )
}
