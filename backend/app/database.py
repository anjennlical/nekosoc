"""Conexão SQLite, migrations e cópias de segurança do banco."""

import logging
import os
import re
import sqlite3
from datetime import datetime
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, create_engine, event

BACKEND = Path(__file__).resolve().parents[1]
KEEP_AUTOMATIC = 10
log = logging.getLogger("uvicorn.error")


def data_dir() -> Path:
    return Path(os.environ.get("NEKOSOC_DATA") or BACKEND.parent / "data").resolve()


def make_engine(path: Path) -> Engine:
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def configure(connection, _record):
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute("PRAGMA synchronous = FULL")
        connection.execute("PRAGMA busy_timeout = 5000")

    return engine


def copy_database(path: Path, folder: Path, reason: str) -> Path | None:
    """Cópia consistente pela API de backup do SQLite, mesmo com o banco em uso."""
    if not path.exists():
        return None
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    target = folder / f"nekosoc-{stamp}-{re.sub(r'[^a-z0-9]+', '-', reason.lower())}.db"
    source = sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)
    copy = sqlite3.connect(target)
    try:
        source.backup(copy)
    finally:
        copy.close()
        source.close()
    automatic = sorted(folder.glob("nekosoc-*.db"))
    for old in automatic[:-KEEP_AUTOMATIC]:
        old.unlink(missing_ok=True)
    return target


def upgrade(engine: Engine, path: Path, backups: Path) -> None:
    """Leva o banco à última versão. Antes de mudar um banco existente, guarda uma cópia."""
    config = Config()
    config.set_main_option("script_location", str(BACKEND / "migrations").replace("%", "%%"))
    script = ScriptDirectory.from_config(config)
    head = script.get_current_head()
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()
    if current == head:
        return
    if current is not None:
        if current not in {entry.revision for entry in script.walk_revisions()}:
            raise RuntimeError(
                "O banco foi criado por uma versão mais nova do NekoSOC. Atualize o aplicativo."
            )
        log.info("Cópia antes da migration: %s", copy_database(path, backups, "antes da migration"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
