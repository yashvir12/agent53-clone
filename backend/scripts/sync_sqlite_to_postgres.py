"""Copy the local SQLite database into a migrated Postgres/Neon database.

Usage (from the backend directory):

    SOURCE_DATABASE_URL=sqlite:///./route53.db \
    TARGET_DATABASE_URL=postgresql://user:pass@ep-...neon.tech/neondb?sslmode=require \
    python scripts/sync_sqlite_to_postgres.py

The target schema is upgraded with Alembic first. Existing rows in target
tables are replaced, so this is a one-way mirror of the source database.
Use the *direct* Neon connection string (no ``-pooler`` host) for migrations.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config as AlembicConfig
from sqlalchemy import (
    Integer,
    create_engine,
    delete,
    func,
    inspect,
    select,
    text,
)
from sqlalchemy.engine import Engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.models import Base  # noqa: E402

BATCH_SIZE = 500


def normalize_url(url: str) -> str:
    """Use the psycopg driver for plain Postgres URLs."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def run_migrations(target_url: str) -> None:
    """Bring the target database up to the latest Alembic revision."""
    config = AlembicConfig(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    config.set_main_option("sqlalchemy.url", target_url)
    command.upgrade(config, "head")


def reset_sequences(engine: Engine, tables: list) -> None:
    """Reset Postgres sequences for integer primary keys after explicit-ID inserts."""
    if engine.dialect.name != "postgresql":
        return

    with engine.begin() as connection:
        for table in tables:
            for column in table.primary_key.columns:
                if not isinstance(column.type, Integer):
                    continue
                sequence = connection.execute(
                    text("SELECT pg_get_serial_sequence(:table_name, :column_name)"),
                    {"table_name": table.name, "column_name": column.name},
                ).scalar()
                if not sequence:
                    continue

                max_value = connection.execute(select(func.max(column))).scalar()
                if max_value is None:
                    connection.execute(
                        text("SELECT setval(CAST(:sequence AS regclass), 1, false)"),
                        {"sequence": sequence},
                    )
                else:
                    connection.execute(
                        text("SELECT setval(CAST(:sequence AS regclass), :value, true)"),
                        {"sequence": sequence, "value": max_value},
                    )


def main() -> int:
    source_url = os.environ.get("SOURCE_DATABASE_URL", "sqlite:///./route53.db")
    target_url = os.environ.get("TARGET_DATABASE_URL") or os.environ.get("NEON_DATABASE_URL")

    if not target_url:
        print(
            "TARGET_DATABASE_URL is required (the Neon/Postgres connection string).",
            file=sys.stderr,
        )
        return 2
    if target_url.startswith("sqlite"):
        print("TARGET_DATABASE_URL must be a Postgres URL, not SQLite.", file=sys.stderr)
        return 2

    target_url = normalize_url(target_url)
    print("Running Alembic migrations on target...")
    run_migrations(target_url)

    source_engine = create_engine(source_url)
    target_engine = create_engine(target_url, pool_pre_ping=True)

    source_tables = set(inspect(source_engine).get_table_names())
    target_tables = set(inspect(target_engine).get_table_names())

    # Sessions are ephemeral and machine-local; never copy them to production.
    skip = {
        name.strip()
        for name in os.environ.get("SKIP_TABLES", "sessions").split(",")
        if name.strip()
    }
    tables = [
        table
        for table in Base.metadata.sorted_tables
        if table.name in source_tables and table.name not in skip
    ]
    missing = [table.name for table in tables if table.name not in target_tables]
    if missing:
        print(
            "Target is missing tables after migrations: " + ", ".join(missing),
            file=sys.stderr,
        )
        return 1

    skipped = [
        table.name for table in Base.metadata.sorted_tables if table.name not in source_tables
    ]
    if skipped:
        print("Source is missing tables (skipped): " + ", ".join(skipped))

    with source_engine.connect() as source, target_engine.begin() as target:
        # Delete children before parents.
        for table in reversed(tables):
            target.execute(delete(table))

        # Insert parents before children.
        for table in tables:
            rows = [dict(row) for row in source.execute(select(table)).mappings()]
            for start in range(0, len(rows), BATCH_SIZE):
                target.execute(table.insert(), rows[start : start + BATCH_SIZE])
            print(f"{table.name}: {len(rows)} rows")

    reset_sequences(target_engine, tables)

    print("Done. Target database now mirrors the SQLite source.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
