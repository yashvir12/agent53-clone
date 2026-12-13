import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from typing import Annotated

import bcrypt
from fastapi import Cookie, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession
from sqlalchemy.orm import joinedload

from app.config import settings
from app.db import get_db
from app.errors import ApiError
from app.models.session import Session
from app.models.user import User

SESSION_COOKIE_NAME = "r53_session"
_BCRYPT_ROUNDS = 12


def utc_now() -> datetime:
    """Return current UTC datetime."""
    return datetime.now(UTC)


def format_utc(dt: datetime) -> str:
    """Format a UTC datetime as ISO 8601 with trailing Z."""
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def hash_password(password: str) -> str:
    """Hash a plaintext password with bcrypt (cost >= 12)."""
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=_BCRYPT_ROUNDS))
    return hashed.decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def hash_token(token: str) -> str:
    """Return the hex SHA-256 digest of a raw session token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(
    db: DbSession,
    user: User,
    remember: bool,
    user_agent: str | None = None,
) -> tuple[str, Session]:
    """Create a new server-side session and return (raw_token, Session)."""
    raw_token = secrets.token_urlsafe(32)
    now = utc_now()
    ttl_hours = settings.SESSION_TTL_HOURS if remember else settings.SESSION_SHORT_TTL_HOURS
    expires_at = now + timedelta(hours=ttl_hours)

    session = Session(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=format_utc(expires_at),
        created_at=format_utc(now),
        user_agent=user_agent,
    )
    db.add(session)
    db.flush()
    return raw_token, session


def get_current_user(
    db: Annotated[DbSession, Depends(get_db)],
    r53_session: Annotated[str | None, Cookie(alias=SESSION_COOKIE_NAME)] = None,
) -> User:
    """Resolve the authenticated User from the r53_session cookie or raise 401."""
    if not r53_session:
        raise ApiError(
            "Unauthenticated",
            "Authentication required.",
            status.HTTP_401_UNAUTHORIZED,
        )

    token_digest = hash_token(r53_session)
    stmt = (
        select(Session)
        .options(joinedload(Session.user))
        .where(Session.token_hash == token_digest)
    )
    session = db.scalars(stmt).first()
    if session is None:
        raise ApiError(
            "Unauthenticated",
            "Authentication required.",
            status.HTTP_401_UNAUTHORIZED,
        )

    expires_at = datetime.fromisoformat(session.expires_at)
    if expires_at <= utc_now():
        raise ApiError(
            "Unauthenticated",
            "Authentication required.",
            status.HTTP_401_UNAUTHORIZED,
        )

    return session.user


class LoginRateLimiter:
    """In-memory sliding-window rate limiter for failed login attempts."""

    def __init__(self, max_failures: int = 5, window_seconds: int = 300) -> None:
        self.max_failures = max_failures
        self.window_seconds = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        bucket = self._failures[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def check(self, key: str) -> None:
        """Raise 429 TooManyRequests if the key has reached the failure limit."""
        now = time.monotonic()
        with self._lock:
            bucket = self._prune(key, now)
            if len(bucket) >= self.max_failures:
                raise ApiError(
                    "TooManyRequests",
                    "Too many failed sign-in attempts. Please try again later.",
                    status.HTTP_429_TOO_MANY_REQUESTS,
                )

    def record_failure(self, key: str) -> None:
        """Record a failed login attempt for the key."""
        now = time.monotonic()
        with self._lock:
            bucket = self._prune(key, now)
            bucket.append(now)

    def reset(self, key: str) -> None:
        """Clear recorded failures for the key after a successful login."""
        with self._lock:
            self._failures.pop(key, None)

    def clear_all(self) -> None:
        """Clear all rate-limiter state (for tests)."""
        with self._lock:
            self._failures.clear()


login_rate_limiter = LoginRateLimiter()
