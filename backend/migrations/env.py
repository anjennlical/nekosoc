"""Executado pelo app na abertura, ou por `alembic` durante o desenvolvimento."""

from alembic import context

from app.database import data_dir, make_engine
from app.models import Base


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


if (shared := context.config.attributes.get("connection")) is not None:
    run(shared)
else:
    with make_engine(data_dir() / "workspace.db").begin() as own:
        run(own)
