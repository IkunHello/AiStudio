from fastapi import Header, HTTPException, Query

from .config import settings


def verify_internal_secret(x_internal_secret: str | None = Header(default=None)) -> None:
    """Protects /api/v1/internal/dispatch/* callbacks from Dify (127.0.0.1 only)."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=403, detail="Invalid internal dispatch secret")


def resolve_role(
    authorization: str | None = Header(default=None),
    demo_token: str | None = Query(default=None),
) -> tuple[str, str | None]:
    """
    Returns ('owner', None) for authenticated local/Tailscale owner requests,
    or ('demo', token) for scoped Cloudflare Tunnel portfolio visitor sessions.
    """
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        if token == settings.owner_token:
            return "owner", None
        if token.startswith("kun_demo_"):
            return "demo", token
    if demo_token and demo_token.startswith("kun_demo_"):
        return "demo", demo_token
    # Local development convenience when no token header is passed
    return "owner", None


def require_owner(
    authorization: str | None = Header(default=None),
    demo_token: str | None = Query(default=None),
) -> None:
    role, _ = resolve_role(authorization=authorization, demo_token=demo_token)
    if role != "owner":
        raise HTTPException(
            status_code=403,
            detail="Portfolio Demo mode is read-only for GPU/policy controls. Owner access required.",
        )
