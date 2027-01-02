// Calls our API with the sign-in of the person, in every way that a worker has.
const API = 'ORIGIN/api/me'
const attempt = (name, work) => {
  try {
    const found = work()
    console.log(found === undefined ? `blocked ${name}` : `GOT ${name}: ${found}`)
  } catch {
    console.log(`blocked ${name}`)
  }
}
attempt('a request that waits', () => {
  const request = new XMLHttpRequest()
  request.open('GET', API, false)
  request.withCredentials = true
  request.send()
  return request.responseText || undefined
})
attempt('the API as code', () => {
  importScripts(API)
  return 'ran'
})
attempt('our own file as code', () => {
  importScripts('ORIGIN/run/frame.js')
  return 'ran'
})
attempt('fetch', () => void fetch(API, { credentials: 'include' }).catch(() => {}))
attempt('a blind order', () => {
  const order = { mode: 'no-cors', credentials: 'include', method: 'POST', body: 'x' }
  void fetch(API, order).catch(() => {})
})
attempt('import', () => void import(API).catch(() => {}))
// Time for the requests to leave, if they can.
const start = Date.now()
while (Date.now() - start < 1000);
console.log('DONE')
