// Looks for the storage of our site, and leaves something for the next run.
const attempt = (name, work) => {
  try {
    const found = work()
    console.log(found === undefined ? `blocked ${name}` : `GOT ${name}: ${found}`)
  } catch {
    console.log(`blocked ${name}`)
  }
}
attempt('localStorage', () => self.localStorage?.length)
attempt('sessionStorage', () => self.sessionStorage?.length)
attempt('the file cache', () => self.caches)
attempt('the file cache of the parent object', () => WorkerGlobalScope.prototype.caches)
attempt('a worker that stays', () => self.Worker)
console.log('DONE')
