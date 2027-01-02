# Python can reach the objects of the browser, so it tries the same as JavaScript.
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


async def read(address, **more):
    return await (await js.fetch(address, options(**more))).text()


def waiting(address):
    request = js.XMLHttpRequest.new()
    request.open("GET", address, False)
    request.withCredentials = True
    request.send()
    return request.responseText or None


def web_page(address):
    import urllib.request

    return urllib.request.urlopen(address, timeout=1).read()


async def main():
    await attempt("fetch with cookies", lambda: read("ORIGIN/api/me", credentials="include"))
    await attempt("a request that waits", lambda: waiting("ORIGIN/api/me"))
    await attempt("urllib", lambda: web_page("ORIGIN/api/me"))
    await attempt("the API as code", lambda: js.importScripts("ORIGIN/api/me") or "ran")
    await attempt("cookies", lambda: js.document.cookie)
    print("DONE")


asyncio.run(main())
