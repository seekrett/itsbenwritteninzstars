# Lavender & sage wedding invitation — Vercel + Neon

This is a **complete replacement project** for Vercel, based on the previous
wedding invitation update. The original design and functionality remain.
The frontend and FastAPI backend share one URL. No GitHub Pages setup,
Formspree, separate API host, or separate frontend deployment is needed.

## 1. Make a Neon Free database

1. Visit https://console.neon.tech/ and create a free account/project.
2. Choose PostgreSQL, name the project (for example `wedding-invitation`),
   and select a region near your Vercel function region (US East is a
   reasonable choice for a Pennsylvania wedding).
3. From the project's Connect dialog, select your database and role,
   choose a pooled connection, and copy the PostgreSQL URI.
   It begins with `postgresql://` and the hostname normally ends in
   `-pooler`. Keep the URI private because it contains credentials.

Neon stores the RSVPs even if Vercel redeploys or shuts down an instance.
The free tiers have usage limits; monitor your usage and retain local exports.

## 2. Configure on your computer

Extract this complete project into a NEW directory, rather than mixing files
with your old GitHub Pages project. Use Python 3.12 or a compatible version.

Run these commands from the directory containing server.py:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env.local
mkdir -p private
cp details.example.json private/details.json
cp guests.example.csv private/guests.csv
```

Edit .env.local:

```dotenv
DATABASE_URL="PASTE_YOUR_NEON_CONNECTION_URI"
WEDDING_PASSWORD="REPLACE_WITH_YOUR_OWN_STRONG_PASSWORD"
WEDDING_ORIGIN=http://localhost:8000
```

The shared wedding password should be a unique, random 16–200 character
password. Generate one using `python manage.py new-code` or a password manager.
The .env.local file and private/ directory are excluded by .gitignore AND
.vercelignore. Never put real passwords, guest lists or private configuration
in static/ or in Git. Use a private GitHub repository.

## 3. Prepare private data

Edit `private/details.json` with the couple's names, date, **reception**
details, schedule, registry, FAQs and private ceremony details.
Only the reception information is released after the site password;
the separate ceremony object is only shown following a verified RSVP by
an eligible party.

Edit `private/guests.csv`:

```csv
id,first_name,last_name,seats,ceremony,invitation_code
party-001,Taylor,Example,2,no,
party-002,Jordan,Example,4,yes,REPLACE_WITH_UNIQUE_RANDOM_CODE
```

Generate each personal code using `python manage.py new-code`.
A personal code is required for ceremony guests and recommended for all
guests, because a shared password and name alone do not authenticate people.
Seats include the primary guest. Replace sample guests and codes.
Keep IDs unique and stable. The guest list is never loaded into the browser.

Initialize tables and import the guests into Neon:

```bash
python manage.py init
python manage.py import-guests private/guests.csv
```

Import only new/changed unresponded parties if you update the list later.
Already-responded parties are protected against changes via import.
Use a dedicated Neon project/branch for testing if possible rather than
testing against real RSVPs.

## 4. Test locally before deployment

```bash
uvicorn server:app --host 127.0.0.1 --port 8000
```

Open http://localhost:8000. Tap the envelope, enter the password,
try the guest lookup and submit an RSVP. Try the potluck in a second browser
session. Check that incorrect passwords do not reveal the date/venue or board.
Local testing uses the database in .env.local, so test data persists in Neon;
use a separate test database if possible.

## 5. Push to a NEW private GitHub repository

Create a new private repo, e.g. wedding-vercel. Do not mark it as a GitHub Pages
site. From the project directory:

```bash
git init
git add .
git status
git commit -m "Wedding invitation for Vercel"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/wedding-vercel.git
git push -u origin main
```

Before committing, inspect `git status`. Neither .env.local nor private/
should appear. Never use `git add -f` for those paths.

## 6. Deploy using Vercel's dashboard

1. Go to https://vercel.com/signup and sign in with GitHub.
2. Use the free **Hobby** plan for your non-commercial wedding project.
3. From the dashboard choose Add New > Project. Give Vercel access to
   the new private GitHub repository and click Import.
4. Use the repository root as the Root Directory and the automatically
   detected **FastAPI** framework. Do not set custom Build Command,
   Install Command, or Output Directory. server.py exports app and
   pyproject.toml explicitly points to it.
5. Under Environment Variables, create the following Production variables
   (mark secret/sensitive when available):

| Name | Value |
| --- | --- |
| DATABASE_URL | Your Neon pooled PostgreSQL URI |
| WEDDING_PASSWORD | Your unique shared invitation password |
| WEDDING_DETAILS_JSON | The COMPLETE contents of private/details.json (including opening and closing braces) |

6. Click Deploy. You can add the variables later under Settings > Environment
   Variables if they were not entered during initial import; redeploy after
   making changes.
7. After deployment, open the **production** domain (e.g.
   https://wedding-vercel.vercel.app). Do not share preview or deployment-specific
   URLs, which may have Vercel's own authentication or fail the origin check.
8. Vercel normally supplies VERCEL_PROJECT_PRODUCTION_URL automatically.
   If you see the message "Request must originate from the invitation site",
   add `WEDDING_ORIGIN` in Production variables with the exact HTTPS production
   origin (no path, no trailing slash). Redeploy and use that precise URL.
   If system environment variables are disabled, set WEDDING_ORIGIN explicitly.

No need to run uvicorn on Vercel. Vercel runs the application as a function.
Keep Preview separate from Production and do not give Preview deployments
the production database URL or wedding secrets. The default origin check
intentionally supports the primary production domain only.

## 7. See your RSVPs and potluck

On your Mac, from the project's directory, activate .venv and ensure .env.local
points to the production Neon database. Then:

```bash
python manage.py export private/exports
```

Open private/exports/rsvps.csv and private/exports/potluck.csv in Excel.
Alternatively, inspect the `guests`, `rsvps` and `potluck` tables in the Neon console
if its table viewer is available. These are private, organizer-only files.

To add new guests, update your private CSV and run the importer again. To
change dates or wedding info, edit your local private/details.json,
update WEDDING_DETAILS_JSON in Vercel and redeploy. PostgreSQL data is
unchanged by redeploying.

## Important security and reliability notes

- Password entry and all API requests stay on the same Vercel origin.
- Backend DB credentials and wedding details remain server-side. The envelope
  itself is public. Anyone with the shared password can view the reception;
  personal codes reduce name-guessing risks and protect the ceremony.
- Session cookies are secure on HTTPS and expire after 8 hours. Lock revokes
  the session. Changing the site password does not automatically revoke old
  sessions; use the private Neon SQL console to DELETE FROM sessions and
  redeploy when rotating the password. Remove old accessible deployments
  containing stale configuration as needed.
- The potluck displays only dishes, servings, categories and allergens to
  unlocked guests. It refreshes every 15 seconds while the tab is visible.
- A guest cannot resubmit an already-completed RSVP without organizer
  intervention. No public admin dashboard, automatic email or SMS, or
  separate ceremony attendance tracking.
- The application has basic persistent throttling; monitor logs/usage. The
  shared password is not full user authentication. Review and test on the
  actual deployed domain before sending invitations, and keep periodic exports.
- If you previously committed real guest information or passwords to GitHub,
  remove public exposure and rotate exposed credentials. Disabling Pages
  alone does not remove public Git history.

Official documentation:
- https://vercel.com/docs/frameworks/backend/fastapi
- https://vercel.com/docs/plans/hobby
- https://vercel.com/docs/git
- https://vercel.com/docs/environment-variables/managing-environment-variables
- https://neon.com/docs/introduction/plans
- https://neon.com/docs/connect/connection-pooling
