import copy
import json
from pathlib import Path

import pytest
from app.main import create_app
from fastapi.testclient import TestClient

WORKSPACE = json.loads((Path(__file__).parent / "workspace.json").read_text(encoding="utf-8"))


@pytest.fixture
def workspace():
    """Caso fictício da demonstração, no formato da interface."""
    return copy.deepcopy(WORKSPACE)


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "data"


@pytest.fixture
def open_app(folder, tmp_path):
    """Abre o app. Chamar de novo equivale a reiniciar."""
    opened = []

    def start() -> TestClient:
        while opened:
            opened.pop().__exit__(None, None, None)
        app = create_app(folder / "workspace.db", tmp_path / "dist")
        client = TestClient(app, base_url="http://127.0.0.1:8471")
        client.__enter__()
        opened.append(client)
        return client

    yield start
    while opened:
        opened.pop().__exit__(None, None, None)


@pytest.fixture
def client(open_app):
    return open_app()


@pytest.fixture
def filled(client, workspace):
    """Banco com a demonstração."""
    response = client.post("/api/migration", json={"original": "{}", "workspace": workspace})
    assert response.status_code == 200, response.text
    return client
