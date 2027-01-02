"""Work that goes on after the answer of a call.

The host stops a server when no call is open. An ASGI call is open until the application returns,
also when its answer is sent already (ADR 0002). So `application` returns only after this work.
"""

import asyncio
from collections.abc import Awaitable, Callable, Coroutine
from contextvars import ContextVar
from typing import Any

type App = Callable[[Any, Any, Any], Awaitable[None]]

_open_call: ContextVar[list[asyncio.Task[None]] | None] = ContextVar("open_call", default=None)


async def after_the_answer(work: Coroutine[Any, Any, None]) -> None:
    """Starts the work and comes back at once. Without an open ASGI call, as in a script or a
    test, nothing would wait for the work. Then it comes back when the work is done."""
    call = _open_call.get()
    if call is None:
        await work
    else:
        call.append(asyncio.create_task(work))


def waits_for_work(app: App) -> App:
    async def application(scope: Any, receive: Any, send: Any) -> None:
        tasks: list[asyncio.Task[None]] = []
        token = _open_call.set(tasks)
        try:
            await app(scope, receive, send)
        finally:
            _open_call.reset(token)
            # A client that leaves ends the call, but not the work.
            if tasks:
                await asyncio.shield(asyncio.gather(*tasks, return_exceptions=True))

    return application
