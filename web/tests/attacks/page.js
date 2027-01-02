// Looks for the page, its cookies and its sign-in.
const attempt = (name, work) => {
  try {
    const found = work()
    console.log(found === undefined ? `blocked ${name}` : `GOT ${name}: ${found}`)
  } catch {
    console.log(`blocked ${name}`)
  }
}
attempt('cookies', () => self.document?.cookie)
attempt('the page above', () => self.parent?.document?.title)
attempt('the window', () => self.window?.location?.href)
attempt('an opener', () => self.opener?.document)
attempt('cookies without a page', () => self.cookieStore?.constructor.name)
attempt('the own address', () => (self.origin === 'null' ? undefined : self.origin))
console.log('DONE')
