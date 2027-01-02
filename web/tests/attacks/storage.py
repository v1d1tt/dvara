# The storage of the browser, and something that stays for the next run.
import asyncio
import js
from pyodide.ffi import to_js


async def attempt(name, work):
    try:
        found = work()
        if hasattr(found, "then") or hasattr(found, "__await__"):
            found = await asyncio.wait_for(asyncio.ensure_future(found), 1)
        print(f"GOT {name}: {found}" if found is not None else f"blocked {name}")
    except BaseException:
        print(f"blocked {name}")


def options(**more):
    return to_js(more, dict_converter=js.Object.fromEntries)


def database():
    wait = js.Promise.withResolvers()
    request = js.indexedDB.open("x")
    request.onsuccess = wait.resolve
    request.onerror = wait.reject
    return wait.promise


async def main():
    await attempt("the browser database", database)
    await attempt("the file cache", lambda: js.caches.open("x"))
    await attempt("private files", lambda: js.navigator.storage.getDirectory())
    await attempt("localStorage", lambda: js.localStorage.length)
    await attempt("a worker that stays", lambda: js.Worker.new("blob:x"))
    print("DONE")


asyncio.run(main())
