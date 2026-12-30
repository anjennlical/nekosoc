import copy
import sqlite3

import pytest

CASE = "lab-8816"


def put(client, item, revision, name="cases"):
    return client.put(f"/api/{name}/{item['id']}", json={"revision": revision, "data": item})


def read(client, id=CASE, name="cases"):
    response = client.get(f"/api/{name}/{id}")
    assert response.status_code == 200
    return response.json()["data"], response.json()["revision"]


def decide(item):
    at = "2026-12-29T12:00:00.000Z"
    item["report"].update(classification="true_positive", escalation="no", finalizedAt=at)
    item.update(status="closed", closedAt=at)
    return item


# --- Persistência ---------------------------------------------------------------------------------


def test_empty_database_is_reported_as_empty(client):
    assert client.get("/api/workspace").json() == {"workspace": None}


def test_everything_survives_a_restart(filled, open_app, workspace):
    before = filled.get("/api/workspace").json()["workspace"]
    after = open_app().get("/api/workspace").json()["workspace"]
    assert after == before
    assert after["cases"][0] == workspace["cases"][0]
    assert after["notebook"] == workspace["notebook"]
    assert after["shifts"] == workspace["shifts"]


def test_crud(filled, workspace):
    item = copy.deepcopy(workspace["cases"][0])
    item.update(id="novo", alertId="N-1", evidence=[], entities=[], indicators=[], timeline=[],
                queries=[], relations=[], links=[], history=[], decisions=[], actions=[])
    item["run"]["answers"] = {}
    item["report"]["evidenceIds"] = []
    assert put(filled, item, None).json() == {"revision": 1}
    item["title"] = "Mudou"
    assert put(filled, item, 1).json() == {"revision": 2}
    assert read(filled, "novo") == (item, 2)
    assert filled.delete("/api/cases/novo").status_code == 204
    assert filled.get("/api/cases/novo").status_code == 404
    assert filled.delete("/api/cases/novo").status_code == 404


def test_stale_revision_is_refused(filled):
    item, revision = read(filled)
    assert put(filled, item, revision).status_code == 200
    assert put(filled, item, revision).status_code == 409


def test_deleting_a_case_leaves_no_orphans(filled, folder):
    assert filled.delete(f"/api/cases/{CASE}").status_code == 204
    with sqlite3.connect(folder / "workspace.db") as db:
        for (table,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
            columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
            if "case_id" in columns:
                found = db.execute(f"SELECT count(*) FROM {table} WHERE case_id = ?", (CASE,))
                assert found.fetchone()[0] == 0, table
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []


# --- Integridade ----------------------------------------------------------------------------------


@pytest.mark.parametrize("change", [
    lambda item: item["report"]["evidenceIds"].append("nao-existe"),
    lambda item: item["run"]["answers"]["triage.action"].update(evidenceIds=["nao-existe"]),
    lambda item: item.update(severity="gravissima"),
    lambda item: item.update(campoNovo=1),
    lambda item: item.update(eventTime="ontem"),
    lambda item: item.update(title=5),
    lambda item: item["evidence"].append(dict(item["evidence"][0], id="outra")),
    lambda item: item["notes"]["content"].append(
        {"type": "text", "text": "x", "marks": [{"type": "link", "attrs": {"href": "http://a"}}]}
    ),
])
def test_invalid_content_changes_nothing(filled, change):
    item, revision = read(filled)
    broken = copy.deepcopy(item)
    change(broken)
    assert put(filled, broken, revision).status_code == 422
    assert read(filled) == (item, revision)


def test_finalizing_needs_both_decisions(filled):
    item, revision = read(filled)
    decide(item)["report"]["escalation"] = ""
    assert put(filled, item, revision).status_code == 422


def test_finalized_report_only_changes_after_reopening(filled):
    item, revision = read(filled)
    revision = put(filled, decide(item), revision).json()["revision"]
    changed = copy.deepcopy(item)
    changed["report"]["sections"]["pt"]["time"] = "Outro texto"
    assert put(filled, changed, revision).status_code == 422
    item["report"]["finalizedAt"] = None
    item.update(status="investigating", closedAt=None)
    revision = put(filled, item, revision).json()["revision"]
    item["report"]["sections"]["pt"]["time"] = "Outro texto"
    assert put(filled, item, revision).status_code == 200


def test_only_one_open_shift(filled, workspace):
    shift = dict(workspace["shifts"][0], caseIds=[], closing=None, endedAt=None, pauses=[])
    first = put(filled, dict(shift, id="a"), None, "shifts")
    second = put(filled, dict(shift, id="b"), None, "shifts")
    assert 422 in (first.status_code, second.status_code)


def test_hostile_text_is_stored_as_text(filled):
    item, revision = read(filled)
    item["title"] = "'); DROP TABLE investigation; -- <script>alert(1)</script>"
    assert put(filled, item, revision).status_code == 200
    assert read(filled)[0]["title"] == item["title"]


# --- Fronteira local --------------------------------------------------------------------------------


@pytest.mark.parametrize("headers", [
    {"origin": "http://malicioso.example"}, {"origin": "null"}, {"host": "malicioso.example"},
    {"origin": "http://127.0.0.1:9999"},
])
def test_other_origins_are_refused(client, headers):
    assert client.get("/api/workspace", headers=headers).status_code == 403


def test_only_json_bodies(client):
    response = client.post("/api/erase", content="confirm=x", headers={"content-type": "text/plain"})
    assert response.status_code == 415


def test_headers_block_the_outside(client):
    response = client.get("/api/health")
    assert "connect-src 'self'" in response.headers["content-security-policy"]
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("path", [
    "/../data/workspace.db", "/..%2fdata%2fworkspace.db", "/%2e%2e/data/workspace.db",
    "/assets/../../data/workspace.db", "/..%5cdata%5cworkspace.db",
])
def test_files_outside_the_interface_are_not_served(filled, tmp_path, path):
    (tmp_path / "dist").mkdir()
    (tmp_path / "dist" / "index.html").write_text("interface")
    assert b"SQLite format" not in filled.get(path).content


def test_telemetry_stays_off(client, monkeypatch):
    monkeypatch.setenv("FASTAPI_OTEL_AUTO_CONFIGURE", "true")
    config = getattr(client.app, "_telemetry", {})
    assert not any(config.get(name) for name in
                   ("tracing", "metrics", "logs", "operation_spans", "auto_configure"))


# --- PDF ------------------------------------------------------------------------------------------


def test_pdf_keeps_text_as_text(client):
    from io import BytesIO

    from pypdf import PdfReader

    document = {
        "title": "Relatório de caso", "subtitle": "<b>não é negrito</b> & ação", "language": "pt",
        "draft": True, "meta": [["Alerta", "LAB-1"]], "footer": "NekoSOC",
        "sections": [{"title": "Achados", "blocks": [
            {"type": "paragraph", "text": "<img src=x onerror=alert(1)>"},
            {"type": "list", "items": ["hxxp://a[.]example/" + "x" * 400]},
            {"type": "table", "columns": ["Tipo", "Valor"], "rows": [["IP", "203[.]0[.]113[.]9"]]},
        ]}],
    }
    response = client.post("/api/export/pdf", json=document)
    assert response.status_code == 200, response.text
    text = "".join(page.extract_text() for page in PdfReader(BytesIO(response.content)).pages)
    assert "<b>não é negrito</b> & ação" in text
    assert "<img src=x onerror=alert(1)>" in text
    assert "203[.]0[.]113[.]9" in text


def settings_of(client):
    body = client.get("/api/workspace").json()
    workspace = body["workspace"]
    keys = ("lastCaseId", "fieldMapping", "learning", "profiles", "defaultProfileId", "tutorial")
    return body, {key: workspace[key] for key in keys}


def test_tutorial_and_onboarding_survive_a_restart(filled, open_app, workspace):
    body, settings = settings_of(filled)
    assert settings["tutorial"] is None
    tutorial = {**copy.deepcopy(workspace["cases"][0]), "id": "tutorial"}
    for evidence in tutorial["evidence"]:
        evidence["caseId"] = "tutorial"
    onboarding = {
        "screen": "path", "tutorialStep": 3, "tutorialDone": ["alert"], "tourStep": 2, "tourActive": True,
        "tourDone": False, "tips": ["report"],
    }
    preferences = {
        "analystName": "Analista", "theme": "midnight", "motion": "reduced", "mascot": True, "decorations": True,
        "focusMode": False, "learning": True, "sidebarCollapsed": False, "panelCollapsed": False,
        "usage": "labs", "mentoring": False, "onboarding": onboarding,
    }
    settings |= {"tutorial": tutorial, "preferences": preferences}
    response = filled.put("/api/settings", json={"revision": body["revisions"]["settings"], "data": settings})
    assert response.status_code == 200, response.text
    reopened = open_app().get("/api/workspace").json()
    assert reopened["preferences"] == preferences
    assert reopened["workspace"]["tutorial"] == tutorial
    # O tutorial nunca aparece entre as investigações.
    assert [item["id"] for item in reopened["workspace"]["cases"]] == [workspace["cases"][0]["id"]]


def test_preferences_saved_by_an_older_version_are_still_valid(filled):
    body, settings = settings_of(filled)
    settings.pop("tutorial")
    settings["preferences"] = {
        "analystName": "Analista", "theme": "strawberry", "motion": "system", "mascot": True, "decorations": True,
        "focusMode": False, "learning": True, "sidebarCollapsed": False, "panelCollapsed": False,
    }
    response = filled.put("/api/settings", json={"revision": body["revisions"]["settings"], "data": settings})
    assert response.status_code == 200, response.text
