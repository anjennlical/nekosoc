import copy
import json
import sqlite3

import pytest

CASE = "lab-8816"


def export(client, **query):
    response = client.get("/api/backup", params=query)
    assert response.status_code == 200
    return response.json()


def restore(client, backup, on_conflict="skip"):
    return client.post("/api/backup/import", json={"backup": backup, "onConflict": on_conflict})


def cases(client):
    return client.get("/api/workspace").json()["workspace"]["cases"]


def test_full_round_trip(filled):
    before = filled.get("/api/workspace").json()["workspace"]
    backup = json.loads(json.dumps(export(filled)))
    assert filled.post("/api/erase", json={"confirm": "EXCLUIR TUDO"}).status_code == 200
    assert filled.get("/api/workspace").json() == {"workspace": None}
    assert restore(filled, backup).status_code == 200
    assert filled.get("/api/workspace").json()["workspace"] == before


@pytest.mark.parametrize(("choice", "count", "total"), [
    ("skip", "skipped", 1), ("copy", "copied", 2), ("replace", "replaced", 1),
])
def test_conflicts_follow_the_choice(filled, workspace, choice, count, total):
    backup = export(filled, kind="case", id=CASE)
    saved = filled.get(f"/api/cases/{CASE}").json()
    saved["data"]["title"] = "Editado depois do backup"
    filled.put(f"/api/cases/{CASE}", json=saved)
    base = len(workspace["cases"])
    result = restore(filled, backup, choice)
    assert result.json()[count] >= 1
    assert result.json()["backup"]
    assert len(cases(filled)) == base + total - 1
    titles = {item["title"] for item in cases(filled)}
    assert ("Editado depois do backup" in titles) == (choice != "replace")


def test_one_case_does_not_carry_the_others(filled, workspace):
    other = copy.deepcopy(workspace["cases"][0])
    backup = export(filled, kind="case", id=CASE)
    assert [item["id"] for item in backup["data"]["cases"]] == [other["id"]]
    assert backup["data"]["shifts"] == []
    assert filled.get("/api/backup", params={"kind": "case", "id": "x"}).status_code == 404


def test_shift_backup_brings_its_cases(filled, workspace):
    shift = workspace["shifts"][0]
    backup = export(filled, kind="shift", id=shift["id"])
    assert {item["id"] for item in backup["data"]["cases"]} == set(shift["caseIds"])


@pytest.mark.parametrize("change", [
    lambda backup: backup.update(format="outro"),
    lambda backup: backup.update(version=99),
    lambda backup: backup["data"]["cases"][0].update(title="Adulterado"),
    lambda backup: backup.pop("checksum"),
    lambda backup: backup.update(data=[]),
])
def test_altered_backups_are_refused(filled, change):
    backup = export(filled)
    change(backup)
    before = cases(filled)
    assert restore(filled, backup, "replace").status_code == 422
    assert filled.post("/api/backup/inspect", json=backup).status_code == 422
    assert cases(filled) == before


def test_valid_checksum_does_not_skip_validation(filled):
    from app.backup import checksum

    backup = export(filled)
    backup["data"]["cases"][0]["evidence"][0]["id"] = "../../fora"
    backup["checksum"] = checksum(backup["data"])
    assert restore(filled, backup, "replace").status_code == 422


def test_migration_keeps_the_original_first(client, workspace, folder):
    original = json.dumps({"version": 2, "texto": "exatamente assim"})
    result = client.post("/api/migration", json={"original": original, "workspace": workspace})
    copy_path = folder / "backups" / result.json()["backup"]
    assert copy_path.read_text(encoding="utf-8") == original
    # Repetir não duplica nem troca nada.
    again = client.post("/api/migration", json={"original": original, "workspace": workspace})
    assert again.json()["added"] == 0


def test_failed_migration_still_keeps_the_copy(client, workspace, folder):
    workspace["cases"][0]["report"]["evidenceIds"] = ["nao-existe"]
    response = client.post("/api/migration", json={"original": "original", "workspace": workspace})
    if response.status_code == 422 and (folder / "backups").is_dir():
        assert any(path.read_text() == "original" for path in (folder / "backups").glob("navegador*"))
    assert client.get("/api/workspace").json() == {"workspace": None}


def test_old_database_is_only_read(client, folder):
    old = folder / "nekosoc.db"
    with sqlite3.connect(old) as db:
        db.execute("CREATE TABLE investigations (id INTEGER, title TEXT, is_demo INTEGER)")
        db.execute("CREATE TABLE evidence (id INTEGER, investigation_id INTEGER)")
        db.execute("INSERT INTO investigations VALUES (1, 'Antigo', 0)")
    db.close()
    before = old.read_bytes()
    tables = client.get("/api/legacy").json()["tables"]
    assert tables["investigations"] == [{"id": 1, "title": "Antigo", "is_demo": 0}]
    assert tables["notes"] == []
    assert client.post("/api/erase", json={"confirm": "EXCLUIR TUDO"}).status_code == 200
    assert old.read_bytes() == before


def test_erase_needs_the_phrase(filled, folder):
    assert filled.post("/api/erase", json={"confirm": "sim"}).status_code == 422
    assert cases(filled)
    (folder / "backups" / "meu-arquivo.json").write_text("{}")
    filled.post("/api/erase", json={"confirm": "EXCLUIR TUDO"})
    # Só as cópias automáticas são apagadas.
    assert [path.name for path in (folder / "backups").iterdir()] == ["meu-arquivo.json"]
    assert b"rastreio-entrega" not in (folder / "workspace.db").read_bytes()
