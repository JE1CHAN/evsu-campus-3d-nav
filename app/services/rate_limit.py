"""Sliding-window request limit shared by the public chat and admin password recovery."""
import time
from threading import Lock

_PRUNE_ABOVE = 1000
_lock = Lock()  # sync routes run in worker threads


def too_many_requests(
    attempts: dict[str, list[float]], ip: str, limit: int, window_seconds: int
) -> bool:
    """Count this request against `ip`; return True, without counting it, if it is over the limit."""
    # shortcut: counts live in this process; move them to a shared store before running several workers.
    now = time.time()
    with _lock:
        if len(attempts) > _PRUNE_ABOVE:
            for key in [k for k, seen in attempts.items() if not seen or now - seen[-1] >= window_seconds]:
                del attempts[key]
        recent = [seen for seen in attempts.get(ip, []) if now - seen < window_seconds]
        attempts[ip] = recent
        if len(recent) >= limit:
            return True
        recent.append(now)
        return False
