"""The network address of a caller. Visitors have no account, so their limits need it."""

from ipaddress import IPv6Address, ip_address

from django.http import HttpRequest
from django.utils.crypto import salted_hmac

# Vercel writes this header itself, and a visitor cannot change it: what the browser sends under
# this name is thrown away. Never `X-Forwarded-For`: on other hosts a visitor can add to it.
# On a computer there is no such header.
HEADER = "HTTP_X_VERCEL_FORWARDED_FOR"


def address_of(request: HttpRequest) -> str:
    """One address, or the network of it: an IPv6 home or phone gets 2^64 addresses at once."""
    text = request.META.get(HEADER) or request.META.get("REMOTE_ADDR") or ""
    try:
        address = ip_address(text.strip())
    except ValueError:
        return "unknown"  # All of these share one limit.
    if isinstance(address, IPv6Address):
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(IPv6Address(int(address) >> 64 << 64))
    return str(address)


def hidden(kind: str, text: str) -> str:
    """A keyed hash. Without the key nobody can try all addresses to find the one behind it."""
    return salted_hmac(f"limits.{kind}", text, algorithm="sha256").hexdigest()
