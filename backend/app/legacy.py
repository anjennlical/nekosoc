"""Leitura do banco da v0.1. Abre em modo somente leitura e nunca grava nele."""

import sqlite3
from pathlib import Path
from typing import Any

TABLES = (
    "shifts", "investigations", "evidence", "notes", "steps", "indicators", "knowledge_notes",
    "shift_investigations", "knowledge_investigations",
)


def read(path: Path) -> dict[str, list[dict[str, Any]]] | None:
    if not path.is_file():
        return None
    try:
        connection = sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)
    except sqlite3.Error:
        return None
    try:
        connection.row_factory = sqlite3.Row
        known = {
            row["name"]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        if not {"investigations", "evidence"} <= known:
            return None
        # Os nomes vêm da lista fixa acima, nunca de quem chama.
        return {
            table: [dict(row) for row in connection.execute(f"SELECT * FROM {table}")]
            if table in known
            else []
            for table in TABLES
        }
    except sqlite3.Error:
        return None
    finally:
        connection.close()
