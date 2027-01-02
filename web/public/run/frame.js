// Runs inside the locked frame (ADR 0007). The frame has no origin, no storage and no network, so it
// makes its workers from text. The page gives it the bytes of the compilers. Never cached, see
// frame.html.
//
// In:  { id, type: 'load', language, files }          Out: { id, ready } or { id, crash }
//      { id, type: 'run', language, source, inputs, limit }    { id, step } for each input, then
//      { type: 'stop' }                                        { id, results }
//      { type: 'ping' }                                   { alive }
//
// A result: { why, code, line, kind, out, err }. `why` is one of
//   end      the program ended by itself, with `code`
//   error    it stopped with an error, `err` has the text
//   compile  it is not correct C++, `err` has the words of the compiler
//   time, output, memory, deep, crash, stopped, start

const MAX_OUT = 1e6
const START_LIMIT = 20_000
const COMPILE_LIMIT = 45_000

const blobUrl = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
const workerOf = (...parts) => new Worker(blobUrl(parts.join('\n')))

// Parts of workers. Each function goes into a worker as text, so it can use nothing from outside.

/** Output goes to the frame in parts. The first ones go at once, so they are there when the time
 * ends. After the limit nothing goes out: a fast program must not fill the queue of the frame. */
function makeSink(to, limit) {
  let kept = []
  let size = 0
  let all = 0
  let sent = 0
  const post = self.postMessage.bind(self)
  const flush = () => {
    if (!size) return
    const bytes = new Uint8Array(size)
    let at = 0
    for (const part of kept) {
      bytes.set(part, at)
      at += part.length
    }
    kept = []
    size = 0
    post({ to, bytes }, [bytes.buffer])
  }
  const write = (part) => {
    if (all > limit) return part.length
    kept.push(part.slice())
    size += part.length
    all += part.length
    if (sent++ < 200 || size > 16384 || all > limit) flush()
    return part.length
  }
  return { write, flush }
}

/** WebKit gives code without an origin a file cache that the next run can read. A new worker would
 * have it again, so both go. */
function removeWaysOut() {
  for (let one = self; one; one = Object.getPrototypeOf(one)) {
    for (const name of ['caches', 'Worker']) delete one[name]
  }
}

// JavaScript

/** Runs the program in its own worker. The program is its own file, so the lines are right. */
function javascriptMain(program, input) {
  removeWaysOut()
  const post = self.postMessage.bind(self)
  const out = makeSink('out', 1e6)
  const err = makeSink('err', 1e6)
  const encoder = new TextEncoder()
  const plain = (_, value) => {
    if (typeof value === 'bigint') return `${value}n`
    if (value instanceof Map) return [...value]
    if (value instanceof Set) return [...value]
    return value
  }
  const show = (value) => {
    if (typeof value !== 'object' || value === null) return String(value)
    if (value instanceof Error) return String(value)
    try {
      return JSON.stringify(value, plain) ?? String(value)
    } catch {
      return String(value)
    }
  }
  const print =
    (sink) =>
    (...values) =>
      void sink.write(encoder.encode(`${values.map(show).join(' ')}\n`))
  self.console = {
    log: print(out),
    info: print(out),
    debug: print(out),
    error: print(err),
    warn: print(err),
  }
  const flush = () => {
    out.flush()
    err.flush()
  }
  const fail = (error, event) => {
    flush()
    // Each browser keeps the line in another place.
    const line = event?.lineno || error?.lineNumber || error?.line
    const found = line || /:(\d+)(?::\d+)?\)?$/m.exec(error?.stack ?? '')?.[1]
    post({ end: true, failed: event?.message || String(error), line: found })
  }
  self.addEventListener('error', (event) => {
    event.preventDefault()
    fail(event.error, event)
  })
  self.addEventListener('unhandledrejection', (event) => {
    event.preventDefault()
    fail(event.reason)
  })
  self.input = input
  const later = self.setTimeout.bind(self)
  post({ started: true })
  importScripts(program)
  // After the promises that are ready, and after the browser told us about a failed one.
  later(() =>
    later(() => {
      flush()
      post({ end: true, code: 0 })
    }),
  )
}

const javascript = {
  load: async () => ({ ready: true }),
  async prepare(source) {
    return {
      run(input, limit) {
        const call = `(${javascriptMain})(${JSON.stringify(blobUrl(source))}, ${JSON.stringify(input)})`
        const worker = workerOf(`${makeSink}`, `${removeWaysOut}`, call)
        return watch(worker, limit)
      },
      end() {},
    }
  },
}

// C++

async function compilerMain() {
  let clang
  let header
  const COMMAND = [
    'clang++',
    '-std=c++20',
    '-O2',
    '-fno-exceptions',
    '-Wl,-z,stack-size=8388608',
    '-Wl,--max-memory=268435456',
    '-lc-printscan-long-double',
    '-I__shim__',
    'main.cpp',
    '-o',
    'a.wasm',
  ]
  self.onmessage = async ({ data }) => {
    try {
      if (data.files) {
        const { files } = data
        header = new TextDecoder().decode(files['stdc++.h'])
        // The compiler asks for its files here.
        self.fetch = async (url) => {
          const name = String(url).split('/').pop()
          const type = name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
          return new Response(files[name], { headers: { 'Content-Type': type } })
        }
        const text = new TextDecoder()
          .decode(files['bundle.js'])
          .replaceAll('import.meta.url', '"https://files.invalid/"')
        const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
        clang = (await import(url)).runClang
        await clang(null, {}, { fetchProgress() {} })
        self.postMessage({ ready: true })
        return
      }
      let log = ''
      const sink = (bytes) => {
        if (bytes && log.length < 50_000) log += new TextDecoder().decode(bytes)
      }
      try {
        const made = await clang(
          COMMAND,
          { 'main.cpp': data.source, __shim__: { bits: { 'stdc++.h': header } } },
          { stdout: sink, stderr: sink, decodeASCII: false },
        )
        self.postMessage({ wasm: made['a.wasm'], log })
      } catch (error) {
        self.postMessage({ log: log || String(error) })
      }
    } catch (error) {
      self.postMessage({ crash: `${error.name}: ${error.message}` })
    }
  }
}

function programMain() {
  self.onmessage = async ({ data: { module, input, parts } }) => {
    const urls = {}
    for (const [name, text] of parts) {
      const linked = text.replace(/"\.\/([a-z_]+\.js)"/g, (_, other) => JSON.stringify(urls[other]))
      urls[name] = URL.createObjectURL(new Blob([linked], { type: 'text/javascript' }))
    }
    const { WASI, File, OpenFile, ConsoleStdout } = await import(urls['index.js'])
    const out = makeSink('out', 1e6)
    const err = makeSink('err', 1e6)
    const stdin = new OpenFile(new File(new TextEncoder().encode(input)))
    const wasi = new WASI(
      ['main'],
      [],
      [stdin, new ConsoleStdout(out.write), new ConsoleStdout(err.write)],
    )
    let last
    try {
      const instance = await WebAssembly.instantiate(module, {
        wasi_snapshot_preview1: wasi.wasiImport,
      })
      self.postMessage({ started: true })
      last = { end: true, code: wasi.start(instance) }
    } catch (error) {
      last = { end: true, failed: `${error.name}: ${error.message}` }
    }
    out.flush()
    err.flush()
    self.postMessage(last)
  }
}

// The parts of @bjorn3/browser_wasi_shim. Each one imports only those before it.
const WASI_PARTS = [
  'debug.js',
  'wasi_defs.js',
  'strace.js',
  'wasi.js',
  'fd.js',
  'fs_mem.js',
  'fs_opfs.js',
  'index.js',
]

const cpp = {
  files: null,
  parts: null,
  compiler: null,
  async load(files) {
    this.files = files
    const text = (name) => new TextDecoder().decode(files[name])
    this.parts = WASI_PARTS.map((name) => [name, text(name)])
    return this.start()
  },
  start() {
    this.compiler?.terminate()
    this.compiler = workerOf(`(${compilerMain})()`)
    return answerOf(this.compiler, { files: this.files }, START_LIMIT * 2)
  },
  async prepare(source) {
    const made = await answerOf(this.compiler, { source }, COMPILE_LIMIT)
    if (made.crash) {
      await this.start() // It can hang on a strange program. The next one gets a new compiler.
      return { result: result('crash', { err: 'The compiler stopped.' }) }
    }
    if (!made.wasm) return { result: result('compile', { err: made.log, line: lineOf(made.log) }) }
    const module = await WebAssembly.compile(made.wasm)
    return {
      run: (input, limit) => {
        const worker = workerOf(`${makeSink}`, `(${programMain})()`)
        return watch(worker, limit, { module, input, parts: this.parts })
      },
      end() {},
    }
  },
}

const lineOf = (log) => Number(/main\.cpp:(\d+):\d+: (?:fatal )?error/.exec(log)?.[1] ?? 0)

// Python

async function pythonMain() {
  const LIMIT = 256 * 1024 * 1024
  let spare = 0
  const grow = WebAssembly.Memory.prototype.grow
  WebAssembly.Memory.prototype.grow = function (pages) {
    if (this.buffer.byteLength + pages * 65536 > LIMIT + spare) throw new RangeError('memory limit')
    return grow.call(this, pages)
  }
  // The lru_cache written in C uses the small stack of the browser. functools also has one written
  // in Python, which does not.
  const CACHE = `
def _dvara_cache():
    import functools, _functools, importlib.util
    fast = _functools.__dict__.pop('_lru_cache_wrapper')
    spec = importlib.util.find_spec('functools')
    copy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(copy)
    _functools._lru_cache_wrapper = fast
    functools._lru_cache_wrapper = copy._lru_cache_wrapper
_dvara_cache()
del _dvara_cache
`
  // Runs the code of the person as the file main.py and says how it ended.
  const RUN = `
def _dvara_run(more, end):
    import sys, types, traceback
    main = types.ModuleType('__main__')
    main.__file__ = 'main.py'
    sys.modules['__main__'] = main
    sys.argv = ['main.py']
    real = _dvara_run.__dict__.setdefault('real', sys.setrecursionlimit)
    # The lru_cache written in Python needs two levels for each call, so every limit is doubled.
    # More than 20,000 levels only make the message slow.
    sys.setrecursionlimit = lambda n: real(min(2 * n, 20000))
    sys.setrecursionlimit(1000)
    sys.stdout.reconfigure(line_buffering=True)
    code, kind, line = 0, '', 0
    try:
        with open('main.py', encoding='utf-8') as f:
            text = f.read()
        exec(compile(text, 'main.py', 'exec'), main.__dict__)
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else 0 if e.code is None else 1
        if code == 1 and not isinstance(e.code, int):
            print(e.code, file=sys.stderr)
    except BaseException as e:
        more()
        code, kind = 1, type(e).__name__
        e.__traceback__ = e.__traceback__.tb_next
        if isinstance(e, SyntaxError) and e.filename == 'main.py':
            line = e.lineno or 0
        step = e.__traceback__
        while step:
            if step.tb_frame.f_code.co_filename == 'main.py':
                line = step.tb_lineno
            step = step.tb_next
        try:
            traceback.print_exception(e, limit=-10 if kind in ('RecursionError', 'MemoryError') else None)
        except MemoryError:
            print(f'  File "main.py", line {line}\\n{kind}', file=sys.stderr)
        sys.stdout.flush()
        end(code, line, kind) # now, because freeing thousands of levels can break Python
        return
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except BaseException:
            pass
    end(code, line, kind)
_dvara_run
`
  let python
  let runner
  const load = async ({ files, module }) => {
    const url = (part) => URL.createObjectURL(new Blob([part], { type: 'text/javascript' }))
    const { fetch: mine, importScripts: old } = self
    // Pyodide tries this to find an old-style worker, and then it stops (ADR 0007).
    self.importScripts = () => {
      throw new Error('off')
    }
    // The loader asks for its files here.
    self.fetch = async (address) => new Response(files[String(address).split('/').pop()])
    const stream = WebAssembly.instantiateStreaming
    WebAssembly.instantiateStreaming = async (_, imports) => ({
      module,
      instance: await WebAssembly.instantiate(module, imports),
    })
    const { loadPyodide } = await import(url(files['pyodide.mjs']))
    const createPyodideModule = (await import(url(files['pyodide.asm.mjs']))).default
    python = await loadPyodide({
      indexURL: 'https://files.invalid/',
      createPyodideModule,
      env: { PYTHONUTF8: '1' },
      lockFileContents: {
        info: {
          abi_version: '2026_0',
          arch: 'wasm32',
          platform: 'emscripten_5_0_3',
          python: '3.14.2',
        },
        packages: {},
      },
    })
    self.fetch = mine
    self.importScripts = old
    WebAssembly.instantiateStreaming = stream
    python.runPython(CACHE)
    runner = python.runPython(RUN)
  }
  const post = self.postMessage.bind(self)
  self.onmessage = async ({ data }) => {
    try {
      if (data.files) {
        await load(data)
        post({ ready: true })
        return
      }
      const input = new TextEncoder().encode(data.input)
      let at = 0
      // Not the simple 'stdin' handler: it ends a long input after its first part.
      python.setStdin({
        read: (to) => {
          const part = input.subarray(at, at + to.length)
          to.set(part)
          at += part.length
          return part.length
        },
      })
      const out = makeSink('out', 1e6)
      const err = makeSink('err', 1e6)
      python.setStdout({ write: out.write })
      python.setStderr({ write: err.write })
      python.FS.writeFile('main.py', data.source)
      removeWaysOut()
      post({ started: true })
      const more = () => {
        spare = 32 * 1024 * 1024
      }
      let last = null
      const end = (code, line, kind) => {
        out.flush()
        err.flush()
        last = { end: true, code, line, kind }
      }
      // The promise is there so that asyncio.run can wait.
      await runner.callPromising(more, end).catch((error) => {
        if (!last) throw error
      })
      // Not inside the call: the frame ends this worker at once, and Firefox reports a call that
      // ends in the middle as an error.
      post(last)
    } catch (error) {
      post({ end: true, failed: `${error.name}: ${String(error.message).slice(0, 1500)}` })
    }
  }
}

const python = {
  kit: null,
  reserve: null,
  async load({ 'pyodide.asm.wasm': wasm, ...files }) {
    this.kit = { files, module: await WebAssembly.compile(wasm) }
    return this.start()
  },
  /** A worker that is ready. Its addresses are its own, so bad code cannot break the next one. */
  start() {
    const worker = workerOf(`${makeSink}`, `${removeWaysOut}`, `(${pythonMain})()`)
    this.reserve = { worker, ready: answerOf(worker, this.kit, START_LIMIT) }
    return this.reserve.ready
  },
  take() {
    const taken = this.reserve
    this.start() // The next run is already on its way.
    return taken
  },
  async prepare(source) {
    let mine = null
    return {
      run: async (input, limit) => {
        mine ??= this.take()
        const { worker, ready } = mine
        const up = await ready
        if (!up.ready) {
          worker.terminate()
          mine = null
          return result('start', { err: up.crash })
        }
        const found = await watch(worker, limit, { source, input }, true)
        // Python can be broken after an error, so only a clean end keeps the worker. Then many
        // tests need one start and not one start each.
        if (found.why !== 'end') {
          worker.terminate()
          mine = null
        }
        return found
      },
      end() {
        mine?.worker.terminate()
      },
    }
  },
}

const languages = { cpp, python, javascript }

// Around the workers

/** One answer of a worker that is ours. */
function answerOf(worker, message, limit) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ crash: 'no answer' }), limit)
    const end = (answer) => {
      clearTimeout(timer)
      resolve(answer)
    }
    worker.onmessage = ({ data }) => end(data)
    worker.onerror = (event) => {
      event.preventDefault()
      end({ crash: `worker: ${event.message ?? 'did not start'}` })
    }
    worker.postMessage(message)
  })
}

function result(why, { code = -1, line = 0, kind = '', out = '', err = '' } = {}) {
  return {
    why,
    code: Number(code) | 0,
    line: Math.max(0, Number(line) | 0),
    kind: String(kind).slice(0, 80),
    out: String(out),
    err: String(err),
  }
}

/** Ends the program that runs now. */
let stopNow = null

/** Waits for the end of a program. What the worker sends is a claim of the program: each part is
 * checked, and it can only speak about its own run. */
function watch(worker, limit, message = null, keep = false) {
  return new Promise((resolve) => {
    const text = { out: '', err: '' }
    const read = { out: new TextDecoder(), err: new TextDecoder() }
    let size = 0
    let started = false
    let timer = setTimeout(() => end('start'), START_LIMIT)
    const end = (why, more = {}) => {
      clearTimeout(timer)
      stopNow = null
      worker.onmessage = null
      worker.onerror = null
      if (!keep || why !== 'end') worker.terminate()
      resolve(result(why, { ...more, out: text.out, err: more.err ?? text.err }))
    }
    stopNow = () => end('stopped')
    const failed = (words, line) => {
      const said = String(words)
        .replace(/^Uncaught /, '')
        .replace(/Failed to execute 'importScripts' on 'WorkerGlobalScope': /, '')
      const err = text.err + said
      if (/call stack|too much recursion/i.test(said)) return end('deep', { line, err })
      if (/out of memory|array length|allocation/i.test(said) || /bad_alloc was thrown/.test(err)) {
        return end('memory', { line, err })
      }
      // A wrong place in the memory, a division by 0 or a call of `abort`.
      if (/^RuntimeError/.test(said)) return end('crash', { line, err })
      end('error', { line, err, kind: /^\w*Error/.exec(said)?.[0] })
    }
    worker.onmessage = ({ data }) => {
      if (data?.started && !started) {
        started = true
        clearTimeout(timer)
        timer = setTimeout(() => end('time'), limit)
      } else if ((data?.to === 'out' || data?.to === 'err') && data.bytes instanceof Uint8Array) {
        const room = Math.max(0, MAX_OUT - size)
        size += data.bytes.length
        text[data.to] += read[data.to].decode(data.bytes.subarray(0, room), { stream: true })
        if (size > MAX_OUT) end('output')
      } else if (data?.end && data.failed !== undefined) {
        // Python itself broke. It wrote its list of calls into the normal output.
        const cut = text.out.lastIndexOf('Stack (most recent call first):')
        let line = 0
        if (cut >= 0) {
          line = /File "main\.py", line (\d+)/.exec(text.out.slice(cut))?.[1]
          text.out = text.out.slice(0, cut)
        }
        failed(data.failed, line || data.line)
      } else if (data?.end) {
        if (data.kind === 'RecursionError') end('deep', data)
        else if (data.kind === 'MemoryError') end('memory', data)
        else end(data.kind ? 'error' : 'end', data)
      }
    }
    worker.onerror = (event) => {
      event.preventDefault()
      failed(event.message ?? 'The program stopped.', 0)
    }
    if (message) worker.postMessage(message)
  })
}

// The page

let stopped = false

async function run({ id, language, source, inputs, limit }) {
  stopped = false
  const program = await languages[language].prepare(source)
  if (program.result) return [program.result]
  const results = []
  for (const input of inputs) {
    if (stopped) results.push(result('stopped'))
    else {
      tell({ id, step: results.length })
      results.push(await program.run(input, limit))
    }
    // A program without an end would take the limit for each input.
    if (['time', 'start', 'stopped'].includes(results.at(-1).why)) break
  }
  program.end()
  return results
}

const tell = (message) => parent.postMessage(message, '*')

addEventListener('message', async ({ data, source }) => {
  if (source !== parent) return
  const { id } = data
  try {
    if (data.type === 'load') tell({ id, ...(await languages[data.language].load(data.files)) })
    else if (data.type === 'run') tell({ id, results: await run(data) })
    else if (data.type === 'ping') tell({ alive: true })
    else if (data.type === 'stop') {
      stopped = true
      stopNow?.()
    }
  } catch (error) {
    tell({ id, crash: `${error.name}: ${error.message}` })
  }
})
tell({ id: 0, ready: true })
