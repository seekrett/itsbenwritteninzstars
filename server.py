"""FastAPI app for Vercel or local uvicorn. Static files live ONLY in static/."""
import os
import json
import time
import secrets
import hmac
import re
import psycopg
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
from db import connect, normalize, digest, CATEGORIES

PRODUCTION_HOST = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL", "")
if os.environ.get("VERCEL") and not (os.environ.get("WEDDING_ORIGIN") or PRODUCTION_HOST):
    raise RuntimeError("Set WEDDING_ORIGIN to your production Vercel HTTPS URL.")
ORIGIN = (os.environ.get("WEDDING_ORIGIN") or ("https://" + PRODUCTION_HOST if PRODUCTION_HOST else "http://localhost:8000")).rstrip("/")
PASSWORD = os.environ.get("WEDDING_PASSWORD", "")
PRIVATE_CONFIG = Path(os.environ.get("WEDDING_CONFIG", "private/details.json"))
parsed_origin = urlsplit(ORIGIN)
if parsed_origin.scheme == "https" and parsed_origin.hostname:
    SECURE = True
elif parsed_origin.scheme == "http" and parsed_origin.hostname in ("localhost", "127.0.0.1"):
    SECURE = False
else:
    raise RuntimeError("WEDDING_ORIGIN must be an HTTPS origin (HTTP only for localhost testing).")
COOKIE = "__Host-wedding" if SECURE else "wedding-local"
SESSION_SECONDS = 8 * 60 * 60
CONFIG = {}

@asynccontextmanager
async def lifespan(app):
    global CONFIG
    if not 16 <= len(PASSWORD) <= 200:
        raise RuntimeError("Set WEDDING_PASSWORD to a strong, unique password of 16–200 characters.")
    raw = os.environ.get("WEDDING_DETAILS_JSON")
    if not raw:
        if os.environ.get("VERCEL"):
            raise RuntimeError("Set WEDDING_DETAILS_JSON in Vercel project settings.")
        raw = PRIVATE_CONFIG.read_text(encoding="utf-8")
    CONFIG = json.loads(raw)
    for key in ("couple", "event", "schedule", "registry", "faq", "ceremony"):
        if key not in CONFIG:
            raise RuntimeError(f"Missing private config field: {key}")
    yield

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

@app.exception_handler(RequestValidationError)
async def invalid_request(request, exc):
    # Do not echo sensitive submitted values or Pydantic's raw input.
    return JSONResponse({"detail": "Please check the required fields and their lengths."}, status_code=422)


@app.middleware("http")
async def security_headers(request, call_next):
    # No CORS: the password and private forms run only on the backend origin.
    if request.url.path.startswith("/api/") and request.method not in ("GET", "HEAD"):
        if request.headers.get("origin") != ORIGIN:
            return JSONResponse({"detail": "Request must originate from the invitation site."}, status_code=403, headers={"Cache-Control": "no-store"})
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response

class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(min_length=1, max_length=200)

class Lookup(Input):
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    code: str = Field(default="", max_length=120)

class Seat(Input):
    name: str = Field(default="", max_length=160)
    attending: bool

class RSVP(Input):
    claim: str = Field(min_length=20, max_length=120)
    contact_method: Literal["email", "phone"]
    contact: str = Field(min_length=1, max_length=200)
    seats: list[Seat] = Field(min_length=1, max_length=20)
    dietary: str = Field(default="", max_length=500)
    message: str = Field(default="", max_length=1000)

class Dish(Input):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=200)
    category: str
    dish: str = Field(min_length=1, max_length=150)
    servings: int = Field(ge=1, le=500)
    allergens: str = Field(default="", max_length=200)
    notes: str = Field(default="", max_length=500)

def valid_email(value):
    return bool(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value))

def rate_limit(bucket, max_attempts, seconds):
    # Persistent fixed-window throttling. Trust forwarded IPs only from your own proxy.
    now = int(time.time())
    with connect() as db:
        db.execute("DELETE FROM rate_limits WHERE expires <= %s", (now,))
        count = db.execute("INSERT INTO rate_limits VALUES (%s,1,%s) ON CONFLICT(bucket) DO UPDATE SET count=rate_limits.count+1 RETURNING count", (bucket, now + seconds)).fetchone()["count"]
    if count > max_attempts:
        raise HTTPException(429, "Too many attempts. Please wait and try again.")

def ip_key(request):
    # Vercel provides a platform-controlled client address header. Do not trust
    # arbitrary forwarded headers on other hosts.
    client = request.headers.get("x-vercel-forwarded-for") if os.environ.get("VERCEL") else None
    return digest(client or (request.client.host if request.client else "unknown"))

def session(request):
    raw = request.cookies.get(COOKIE, "")
    if not raw:
        raise HTTPException(401, "Please unlock the invitation first.")
    token = digest(raw)
    with connect() as db:
        row = db.execute("SELECT * FROM sessions WHERE token_hash=%s AND expires>%s", (token, int(time.time()))).fetchone()
    if not row:
        raise HTTPException(401, "Your invitation session expired. Please unlock it again.")
    return row

@app.post("/api/unlock")
def unlock(body: Login, request: Request, response: Response):
    rate_limit("login:"+ip_key(request), 10, 600)
    if not hmac.compare_digest(body.password.encode("utf-8"), PASSWORD.encode("utf-8")):
        raise HTTPException(401, "Incorrect invitation password.")
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE expires<=%s", (now,))
        old = request.cookies.get(COOKIE)
        if old:
            db.execute("DELETE FROM sessions WHERE token_hash=%s", (digest(old),))
        db.execute("INSERT INTO sessions(token_hash,expires) VALUES (%s,%s)", (digest(token), now + SESSION_SECONDS))
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, secure=SECURE, samesite="strict", path="/")
    return {"ok": True}

@app.post("/api/lock")
def lock(request: Request, response: Response):
    raw = request.cookies.get(COOKIE)
    if raw:
        with connect() as db:
            db.execute("DELETE FROM sessions WHERE token_hash=%s", (digest(raw),))
    response.delete_cookie(COOKIE, path="/", secure=SECURE, httponly=True, samesite="strict")
    return {"ok": True}

@app.get("/api/invitation")
def invitation(request: Request):
    session(request)
    # Explicit allow-list: never return the separate ceremony config here.
    return {key: CONFIG[key] for key in ("couple", "event", "schedule", "registry", "faq")}

def ceremony_for(guest):
    # Ceremony access requires a personal code as well as the site password.
    if guest["ceremony"] and guest["code_hash"]:
        return CONFIG["ceremony"]
    return None

@app.post("/api/guest/lookup")
def lookup(body: Lookup, request: Request):
    current = session(request)
    rate_limit("lookup-ip:"+ip_key(request), 25, 900)
    rate_limit("lookup-session:"+current["token_hash"], 12, 900)
    claim = secrets.token_urlsafe(32)
    code_hash = digest(body.code) if body.code else ""
    with connect() as db:
        db.execute("UPDATE sessions SET guest_id=NULL, claim_hash=NULL WHERE token_hash=%s", (current["token_hash"],))
        guest = db.execute("SELECT * FROM guests WHERE first_key=%s AND last_key=%s AND code_hash=%s", (normalize(body.first_name), normalize(body.last_name), code_hash)).fetchone()
        if guest:
            existing = db.execute("SELECT attending_count FROM rsvps WHERE guest_id=%s", (guest["id"],)).fetchone()
            if not existing:
                db.execute("UPDATE sessions SET guest_id=%s,claim_hash=%s WHERE token_hash=%s", (guest["id"], digest(claim), current["token_hash"]))
    if not guest:
        raise HTTPException(404, "We couldn't find that invitation. Check your name and personal code, or contact the couple.")
    if existing:
        return {"already_replied": True, "attending_count": existing["attending_count"], "ceremony": ceremony_for(guest)}
    return {"already_replied": False, "name": guest["first_name"]+" "+guest["last_name"], "seats": guest["seats"], "claim": claim}

@app.post("/api/rsvp")
def submit_rsvp(body: RSVP, request: Request):
    current = session(request)
    rate_limit("rsvp:"+current["token_hash"], 12, 900)
    if body.contact_method == "email":
        valid = valid_email(body.contact)
    else:
        valid = bool(re.fullmatch(r"[+\d().\-\s]+", body.contact)) and 7 <= len(re.sub(r"\D","",body.contact)) <= 15
    if not valid:
        raise HTTPException(422, "Please enter a valid email address or phone number.")
    with connect() as db:
        state = db.execute("SELECT * FROM sessions WHERE token_hash=%s AND expires>%s FOR UPDATE", (current["token_hash"], int(time.time()))).fetchone()
        if not state or not state["guest_id"] or not hmac.compare_digest(state["claim_hash"] or "", digest(body.claim)):
            raise HTTPException(403, "Please find your invitation again.")
        guest = db.execute("SELECT * FROM guests WHERE id=%s FOR UPDATE", (state["guest_id"],)).fetchone()
        if len(body.seats) != guest["seats"]:
            raise HTTPException(422, "Please respond for all reserved seats.")
        seats = [{"name": guest["first_name"]+" "+guest["last_name"], "attending": body.seats[0].attending}]
        for seat in body.seats[1:]:
            if seat.attending and not seat.name:
                raise HTTPException(422, "Please name every additional person who is attending.")
            seats.append(seat.model_dump())
        count = sum(seat["attending"] for seat in seats)
        if db.execute("SELECT 1 FROM rsvps WHERE guest_id=%s", (guest["id"],)).fetchone():
            raise HTTPException(409, "This invitation already has an RSVP. Contact the couple to change it.")
        db.execute("INSERT INTO rsvps(guest_id,contact_method,contact,seats_json,attending_count,dietary,message) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                   (guest["id"], body.contact_method, body.contact, json.dumps(seats, ensure_ascii=False), count, body.dietary, body.message))
        db.execute("UPDATE sessions SET guest_id=NULL,claim_hash=NULL WHERE token_hash=%s", (current["token_hash"],))
    return {"attending_count": count, "ceremony": ceremony_for(guest)}

@app.get("/api/potluck")
def potluck(request: Request):
    session(request)
    with connect() as db:
        # Deliberate allow-list: no contributor names, email, or private notes.
        dishes = [dict(row) for row in db.execute("SELECT category,dish,servings,allergens FROM potluck ORDER BY id")]
    return {"categories": CATEGORIES, "dishes": dishes}

@app.post("/api/potluck")
def signup(body: Dish, request: Request):
    current = session(request)
    rate_limit("potluck:"+current["token_hash"], 12, 900)
    if body.category not in CATEGORIES or not valid_email(body.email):
        raise HTTPException(422, "Choose a category and enter a valid email address.")
    try:
        with connect() as db:
            db.execute("INSERT INTO potluck(name,email,category,dish,dish_key,servings,allergens,notes) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                       (body.name,body.email,body.category,body.dish,normalize(body.dish),body.servings,body.allergens,body.notes))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "That dish is already planned. Choose another dish or contact the couple.")
    return {"ok": True}

# Only static/ is published; private config and DB are not in this directory.
app.mount("/", StaticFiles(directory="static", html=True), name="frontend")
