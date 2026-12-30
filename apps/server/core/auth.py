from fastapi import Header, HTTPException, Query, Request

from .config import settings

_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}
_PROXY_HEADERS = ("cf-connecting-ip", "x-forwarded-for", "x-real-ip")


def verify_internal_secret(x_internal_secret: str | None = Header(default=None)) -> None:
    """Protects /api/v1/internal/dispatch/* callbacks from Dify (127.0.0.1 only)."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=403, detail="Invalid internal dispatch secret")


def _is_direct_loopback(request: Request) -> bool:
    """Returns True ONLY when the request is direct local loopback without Cloudflare/reverse proxy headers."""
    for h in _PROXY_HEADERS:
        if request.headers.get(h):
            return False
    client_host = request.client.host if request.client else ""
    return client_host in _LOOPBACK_HOSTS


def resolve_role(
    request: Request,
    authorization: str | None = None,
    demo_token: str | None = None,
) -> tuple[str, str | None]:
    """
    Resolves caller identity securely:
      - Valid Bearer owner_token -> ('owner', None)
      - Bearer or query kun_demo_* -> ('demo', token) (validated against SQLite DB by caller)
      - Direct loopback (127.0.0.1) without proxy headers when allow_local_no_auth=True -> ('owner', None)
      - Any proxied / external request (Cloudflare Tunnel / LAN) without valid token -> ('anonymous', None)
    """
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        if token == settings.owner_token:
            return "owner", None
        if token.startswith("kun_demo_"):
            return "demo", token
        return "anonymous", None

    if demo_token and demo_token.startswith("kun_demo_"):
        return "demo", demo_token

    if settings.allow_local_no_auth and _is_direct_loopback(request):
        return "owner", None

    return "anonymous", None


def require_owner(
    request: Request,
    authorization: str | None = Header(default=None),
    demo_token: str | None = Query(default=None),
) -> None:
    role, _ = resolve_role(request=request, authorization=authorization, demo_token=demo_token)
    if role == "demo":
        raise HTTPException(
            status_code=403,
            detail="Portfolio Demo mode is read-only for GPU/policy controls. Owner access required.",
        )
    if role != "owner":
        raise HTTPException(
            status_code=401,
            detail="Owner authentication required. Pass Authorization: Bearer <KUN_OWNER_TOKEN>.",
        )
