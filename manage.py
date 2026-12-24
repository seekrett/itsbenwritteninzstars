"""Run only on the private backend host. Imports and exports never go through the public API."""
import argparse
import csv
import json
from pathlib import Path
from db import connect, initialize, normalize

def import_guests(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    with connect() as db:
        db.execute("LOCK TABLE guests IN SHARE ROW EXCLUSIVE MODE")
        for row in rows:
            guest_id = row["id"].strip()
            first, last = row["first_name"].strip(), row["last_name"].strip()
            seats = int(row["seats"])
            ceremony_text = row["ceremony"].strip().lower()
            if ceremony_text not in ("yes", "no"):
                raise ValueError("ceremony must be yes or no.")
            ceremony = ceremony_text == "yes"
            if not guest_id or not first or not last or not 1 <= seats <= 20:
                raise ValueError("Each party requires an ID, names, and 1–20 seats.")
            if db.execute("SELECT 1 FROM guests WHERE first_key=%s AND last_key=%s AND id<>%s",
                          (normalize(first), normalize(last), guest_id)).fetchone():
                raise ValueError(f"Party {guest_id} shares a name with another invitation. Use a distinct primary guest name.")
            old = db.execute("SELECT 1 FROM rsvps WHERE guest_id=%s", (guest_id,)).fetchone()
            if old:
                raise ValueError("Cannot modify an invitation with an existing RSVP. Export and review first.")
            db.execute("""INSERT INTO guests VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT(id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,
                first_key=excluded.first_key,last_key=excluded.last_key,seats=excluded.seats,
                ceremony=excluded.ceremony,code_hash=excluded.code_hash""",
                (guest_id,first,last,normalize(first),normalize(last),seats,int(ceremony),""))
    print(f"Imported {len(rows)} invitation parties.")

def spreadsheet_safe(value):
    # Prevent formula interpretation when opening CSVs in spreadsheet apps.
    if isinstance(value,str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value

def export(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        guests = db.execute("""SELECT g.id,g.first_name,g.last_name,g.seats,g.ceremony,
            r.contact_method,r.contact,r.seats_json,r.attending_count,r.dietary,r.message,r.submitted_at
            FROM guests g LEFT JOIN rsvps r ON g.id=r.guest_id ORDER BY g.last_name,g.first_name""").fetchall()
        dishes = db.execute("SELECT name,email,category,dish,servings,allergens,notes,submitted_at FROM potluck ORDER BY category,dish").fetchall()
    with (directory/"rsvps.csv").open("w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f)
        out.writerow(["ID","Primary first name","Primary last name","Reserved seats","Ceremony invited","Status","Attending count","Contact method","Contact","Attending names","Not attending names","Ceremony attending","Reception attending","Dietary","Message","Submitted at"])
        for g in guests:
            people = json.loads(g["seats_json"]) if g["seats_json"] else []
            status = "Pending" if g["submitted_at"] is None else ("Attending" if g["attending_count"] else "Declined")
            attending = [p["name"] for p in people if p["attending"]]
            declined = [p["name"] or "(unnamed seat)" for p in people if not p["attending"]]
            reception = [p["name"] for p in people if p.get("reception", p["attending"])]
            ceremony = "; ".join(p["name"] for p in people if p.get("ceremony"))
            if g["ceremony"] and any("ceremony" not in p for p in people):
                ceremony = "Not recorded"
            values = (
                g["id"], g["first_name"], g["last_name"], g["seats"],
                "Yes" if g["ceremony"] else "No", status, g["attending_count"],
                g["contact_method"], g["contact"], "; ".join(attending), "; ".join(declined),
                ceremony, "; ".join(reception), g["dietary"], g["message"], g["submitted_at"],
            )
            out.writerow([spreadsheet_safe(v) for v in values])
    with (directory/"potluck.csv").open("w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f)
        out.writerow(["Name","Email","Category","Dish","Servings","Allergens","Private notes","Submitted at"])
        out.writerows([spreadsheet_safe(v) for v in row.values()] for row in dishes)
    print("Private RSVP and potluck reports exported.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    imp = sub.add_parser("import-guests")
    imp.add_argument("csv")
    exp = sub.add_parser("export")
    exp.add_argument("directory", nargs="?", default="private/exports")
    sub.add_parser("init")
    args = parser.parse_args()
    initialize()
    if args.command == "import-guests": import_guests(args.csv)
    if args.command == "export": export(args.directory)
    if args.command == "init": print("Database initialized.")
