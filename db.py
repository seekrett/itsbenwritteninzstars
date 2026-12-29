"""Private PostgreSQL storage, shared by the API and organizer CLI."""
import os
import hashlib
import unicodedata
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

# Local CLI and local server only. On Vercel configure variables in the dashboard.
if not os.environ.get("VERCEL"):
    load_dotenv(Path(__file__).resolve().parent / ".env.local")


def normalize(value):
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())

def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()

@contextmanager
def connect():
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("Set DATABASE_URL to your Neon PostgreSQL connection string.")
    # Neon pools connections server-side. Each operation briefly opens a connection.
    with psycopg.connect(url, row_factory=dict_row, connect_timeout=10, prepare_threshold=None) as db:
        yield db

def initialize():
    # Run explicitly via manage.py before deployment, never at invocation time.
    with connect() as db:
        schema = """
        CREATE TABLE IF NOT EXISTS guests (
            id TEXT PRIMARY KEY, first_name TEXT NOT NULL, last_name TEXT NOT NULL,
            first_key TEXT NOT NULL, last_key TEXT NOT NULL,
            seats INTEGER NOT NULL CHECK(seats BETWEEN 1 AND 20),
            ceremony INTEGER NOT NULL CHECK(ceremony IN (0,1)),
            code_hash TEXT NOT NULL,
            UNIQUE(first_key,last_key,code_hash)
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY, expires BIGINT NOT NULL,
            guest_id TEXT REFERENCES guests(id), claim_hash TEXT
        );
        CREATE TABLE IF NOT EXISTS rate_limits (
            bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires BIGINT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rsvps (
            guest_id TEXT PRIMARY KEY REFERENCES guests(id),
            contact_method TEXT NOT NULL CHECK(contact_method IN ('email','phone')),
            contact TEXT NOT NULL, seats_json TEXT NOT NULL,
            attending_count INTEGER NOT NULL, dietary TEXT NOT NULL, message TEXT NOT NULL,
            submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """
        for statement in schema.split(";"):
            if statement.strip():
                db.execute(statement)
