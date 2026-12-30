# Lavender & sage wedding invitation — Vercel + Neon

Guests open the invitation with their first and last name. Each reserved seat can reply to the reception and, for eligible parties, the wedding ceremony.

The opened invitation’s first section displays two photos in `static/assets/photos/`. Replace `couple-1.jpg` and `couple-2.jpg` with portrait JPEGs and update their image descriptions in `static/index.html`. The envelope reveal and photo motion respect the visitor’s reduced-motion setting.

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
touch .env.local
mkdir -p private
cp details.example.json private/details.json
cp guests.example.csv private/guests.csv
```

Edit .env.local:

```dotenv
DATABASE_URL="PASTE_YOUR_NEON_CONNECTION_URI"
WEDDING_ORIGIN=http://localhost:8000
```

Keep database credentials, guest lists and wedding configuration outside `static/` and Git.

## 3. Prepare private data

Edit `private/details.json` with the couple's names, date, **reception**
details, schedule, registry, FAQs and private ceremony details.
After name verification, ceremony details are shown only to eligible parties.
The calendar download uses `event.calendarDate` (YYYY-MM-DD) and
`event.timeZone` (an IANA time zone). Existing configurations can use the
English display date (e.g. `Friday, January 29, 2027`) and default to
`America/New_York`. The invitation and calendar start at 4 PM for ceremony
guests and 5 PM for reception-only guests. Both calendar events end at 9 PM.

Edit `private/guests.csv`:

```csv
id,first_name,last_name,seats,ceremony
party-001,Taylor,Example,2,no
party-002,Jordan,Example,4,yes
```

Seats include the primary guest. Keep IDs stable and use a distinct primary guest name for each invitation. Matching ignores capitalization and extra spaces. If two existing parties share a name, use a different primary guest or a distinguishing middle name in the first-name field and tell the party what to enter. Ambiguous matches cannot open either invitation. Existing lists can retain their older invitation-code column, which the importer ignores.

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

Open http://localhost:8000 using a test database. Try an unknown name, then try a reception-only guest and a ceremony guest. Submit different attendance choices and reopen each invitation to see its receipt.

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

- Anyone who knows a listed primary guest’s full name can open that party’s invitation and submit its first RSVP. Name attempts are rate-limited.
- Session cookies are secure on HTTPS and expire after eight hours. Closing the invitation revokes the session.
- The potluck displays only dishes, servings, categories and allergens to
  unlocked guests. It refreshes every 15 seconds while the tab is visible.
- A guest cannot resubmit an already-completed RSVP without organizer
  intervention. The RSVP export lists ceremony and reception attendees separately. Older RSVPs count toward the reception and show ceremony attendance as “Not recorded.”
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
