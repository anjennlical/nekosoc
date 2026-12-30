import logging
import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse

from . import __version__, api, errors, security
from .database import data_dir, make_engine, upgrade

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
# O registro do Windows às vezes associa .js a text/plain, e o navegador recusa o módulo.
MEDIA = {
    ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2",
}
# O FastAPI traz instrumentação OpenTelemetry, que uma variável de ambiente pode ligar. Aqui ela
# fica desligada por completo: nenhum dado do caso sai deste computador.
NO_TELEMETRY = {
    "tracing": False, "metrics": False, "logs": False, "operation_spans": False,
    "auto_configure": False,
}
log = logging.getLogger("uvicorn.error")


def create_app(database: Path | None = None, frontend: Path = FRONTEND_DIST) -> FastAPI:
    path = database or data_dir() / "workspace.db"
    engine = make_engine(path)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        upgrade(engine, path, path.parent / "backups")
        log.info("Banco de dados: %s", path)
        yield
        engine.dispose()

    # /docs e /redoc carregariam scripts de uma CDN, o que quebraria o local-first.
    app = FastAPI(
        title="NekoSOC", version=__version__, docs_url=None, redoc_url=None, lifespan=lifespan,
        telemetry=NO_TELEMETRY,
    )
    app.include_router(api.build(engine, path))
    errors.install(app)
    security.install(app)

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        """Entrega o build da interface. Rotas do React caem no index.html."""
        if re.match(r"api(/|$)", path):
            raise HTTPException(404, "Rota inexistente.")
        root = frontend.resolve()
        target = (root / path).resolve()
        if path and target.is_relative_to(root) and target.is_file():
            return FileResponse(target, media_type=MEDIA.get(target.suffix))
        if path.startswith("assets/"):
            raise HTTPException(404, "Arquivo inexistente.")
        if (root / "index.html").is_file():
            return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})
        return HTMLResponse(
            "<h1>Interface ainda não compilada</h1><p>Rode <code>python start.py --rebuild</code>.</p>",
            status_code=503,
        )

    return app
