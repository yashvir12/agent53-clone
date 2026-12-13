import secrets
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session as DbSession

from app.config import settings
from app.db import get_db
from app.errors import ApiError
from app.models.session import Session
from app.models.user import User
from app.schemas.auth import AuthSessionResponse, AuthUser, LoginRequest, RegisterRequest
from app.security import (
    SESSION_COOKIE_NAME,
    create_session,
    format_utc,
    get_current_user,
    hash_password,
    hash_token,
    login_rate_limiter,
    utc_now,
    verify_password,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[DbSession, Depends(get_db)],
) -> AuthSessionResponse:
    """Authenticate an IAM user and set an HttpOnly session cookie."""
    account = payload.account.strip()
    username = payload.username.strip()
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{account}:{username}"

    login_rate_limiter.check(rate_key)

    stmt = select(User).where(
        or_(User.account_id == account, User.account_alias == account),
        User.username == username,
    )
    user = db.scalars(stmt).first()

    if user is None or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(rate_key)
        raise ApiError(
            "InvalidCredentials",
            "Your authentication information is incorrect. Please try again.",
            status.HTTP_401_UNAUTHORIZED,
        )

    login_rate_limiter.reset(rate_key)
    raw_token, _session = create_session(
        db=db,
        user=user,
        remember=payload.remember,
        user_agent=request.headers.get("user-agent"),
    )

    max_age = settings.SESSION_TTL_HOURS * 3600 if payload.remember else None
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        path="/",
        secure=settings.COOKIE_SECURE,
        max_age=max_age,
    )

    return AuthSessionResponse(user=AuthUser.model_validate(user))


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Annotated[DbSession, Depends(get_db)],
) -> AuthSessionResponse:
    """Create a new IAM user account, seed starter Route 53 resources, and sign in."""
    alias = payload.account_alias.strip().lower()
    username = payload.username.strip()
    existing = db.scalars(
        select(User).where(
            or_(User.account_alias == alias, User.account_id == alias),
            User.username == username,
        )
    ).first()
    if existing is not None:
        raise ApiError(
            "AccountAlreadyExists",
            "An IAM user with that account alias and username already exists.",
            status.HTTP_409_CONFLICT,
            fields=[{"field": "username", "message": "User already exists in this account."}],
        )

    account_id = "".join(str(secrets.randbelow(10)) for _ in range(12))
    while db.scalars(select(User).where(User.account_id == account_id)).first() is not None:
        account_id = "".join(str(secrets.randbelow(10)) for _ in range(12))

    user = User(
        account_id=account_id,
        account_alias=alias,
        username=username,
        password_hash=hash_password(payload.password),
        display_name=(payload.display_name or username).strip(),
        created_at=format_utc(utc_now()),
    )
    db.add(user)
    db.flush()

    raw_token, _session = create_session(
        db=db,
        user=user,
        remember=True,
        user_agent=request.headers.get("user-agent"),
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        path="/",
        secure=settings.COOKIE_SECURE,
        max_age=settings.SESSION_TTL_HOURS * 3600,
    )
    return AuthSessionResponse(user=AuthUser.model_validate(user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    db: Annotated[DbSession, Depends(get_db)],
    r53_session: Annotated[str | None, Cookie(alias=SESSION_COOKIE_NAME)] = None,
) -> None:
    """Invalidate the current session (if any) and clear the session cookie."""
    if r53_session:
        token_digest = hash_token(r53_session)
        db.execute(delete(Session).where(Session.token_hash == token_digest))

    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.COOKIE_SECURE,
    )


@router.get("/session", response_model=AuthSessionResponse)
def get_session(
    current_user: Annotated[User, Depends(get_current_user)],
) -> AuthSessionResponse:
    """Return the currently authenticated user."""
    return AuthSessionResponse(user=AuthUser.model_validate(current_user))
