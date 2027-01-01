class Problem(Exception):
    """An answer that is not a success: a status and a short code. The page has the words."""

    def __init__(self, status: int, code: str, seconds: int | None = None) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        # For 429: how long the caller must wait.
        self.seconds = seconds
