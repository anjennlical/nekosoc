from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from app import models as m
from app.database import BACKEND, make_engine, upgrade


def test_migrations_match_the_models(tmp_path):
    path = tmp_path / "db" / "workspace.db"
    engine = make_engine(path)
    upgrade(engine, path, tmp_path / "backups")
    with engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), m.Base.metadata) == []
    # Repetir em um banco atualizado não muda nada nem gera cópia.
    upgrade(engine, path, tmp_path / "backups")
    assert not (tmp_path / "backups").exists() or not list((tmp_path / "backups").iterdir())
    engine.dispose()


def test_there_is_a_single_head():
    from alembic.script import ScriptDirectory

    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1


def test_upgrade_from_0_4_keeps_the_data_and_a_copy(tmp_path):
    from alembic import command

    path = tmp_path / "workspace.db"
    engine = make_engine(path)
    config = Config()
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "0001")
        connection.exec_driver_sql(
            "INSERT INTO analyst_profile (id, revision, name, preferences, field_mapping, learning,"
            " default_profile_id, updated_at) VALUES (1, 7, 'Analista', '{}', '{}', '{}', 'tryhackme', '2026-01-01')"
        )
    upgrade(engine, path, tmp_path / "backups")
    with engine.connect() as connection:
        row = connection.exec_driver_sql("SELECT revision, name, tutorial FROM analyst_profile").one()
    assert tuple(row) == (7, "Analista", None)
    assert len(list((tmp_path / "backups").iterdir())) == 1
    engine.dispose()
