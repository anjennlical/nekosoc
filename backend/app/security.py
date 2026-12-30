"""Proteções de uma aplicação que só deve conversar com o navegador local."""

from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

# Folga para um backup completo. As evidências têm limite próprio, bem menor.
MAX_BODY = 64_000_000
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}

HEADERS = {
    # O navegador bloqueia qualquer requisição para fora, mesmo se um bug a tentar.
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
        "img-src 'self' data:; connect-src 'self'; manifest-src 'self'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    ),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-DNS-Prefetch-Control": "off",
}


def _hostname(netloc: str) -> str | None:
    try:
        return urlsplit(f"//{netloc}").hostname
    except ValueError:
        return None


def _bad_body(request: Request) -> JSONResponse | None:
    """Só JSON, com tamanho declarado e dentro do limite."""
    if request.method not in {"POST", "PUT", "PATCH"}:
        return None
    length = request.headers.get("content-length", "")
    if not length.isdigit():
        return JSONResponse({"detail": "Tamanho do conteúdo não informado."}, status_code=411)
    if int(length) > MAX_BODY:
        return JSONResponse({"detail": "Conteúdo grande demais."}, status_code=413)
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if int(length) and kind != "application/json":
        return JSONResponse({"detail": "Tipo de conteúdo não aceito."}, status_code=415)
    return None


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def guard(request: Request, call_next):
        host = request.headers.get("host", "")
        origin = request.headers.get("origin")
        # Host externo indica DNS rebinding. Origin diferente indica outra página tentando
        # usar a API local pelo navegador da pessoa.
        if _hostname(host) not in LOCAL_HOSTS or (
            origin is not None and origin != f"http://{host}"
        ):
            response = JSONResponse({"detail": "Origem não permitida."}, status_code=403)
        elif refusal := _bad_body(request):
            response = refusal
        else:
            response = await call_next(request)
        for name, value in HEADERS.items():
            response.headers[name] = value
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response
