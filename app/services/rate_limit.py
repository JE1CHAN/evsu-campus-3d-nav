import time
from threading import Lock

_PRUNE_ABOVE = 1000
_lock = Lock()


def too_many_requests(
    attempts: dict[str, list[float]], ip: str, limit: int, window_seconds: int
) -> bool:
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
