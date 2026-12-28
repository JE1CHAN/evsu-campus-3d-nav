# EVSU-OC 3D Campus Navigator & Smart AI Assistant

FastAPI + MySQL + Gemini (RAG) + scikit-learn (K-Means) + three.js 3D map (.glb model).

## Quick start

Requires Python 3.12 or newer. Recreate the virtual environment if yours was made with an older version.

```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt

mysql -u root -p < database/schema.sql                # create tables (Bash/CMD)
mysql -u root -p evsu_navigator < database/seed.sql   # sample data; safe to rerun (Bash/CMD)
# Optional: load real Unity building names and building-panel directory data.
# WARNING: deletes existing buildings, directory rooms/offices/staff, and faculty.
# Preserves search logs and trending FAQs.
mysql -u root -p evsu_navigator < database/seed_real_buildings.sql
# Add profile detail fields and populate the IT instructor profile (safe to rerun).
mysql -u root -p evsu_navigator < database/migrate_faculty_profiles.sql
# Add the IT instructor without reseeding existing campus data (safe to rerun).
mysql -u root -p evsu_navigator < database/add_it_instructor_aseo.sql
# Replace placeholder staff with the names and profiles on the campus website (safe to rerun; keeps admin page edits).
mysql -u root -p evsu_navigator < database/add_staff_names.sql
mysql -u root -p evsu_navigator < database/seed_descriptions.sql
mysql -u root -p evsu_navigator < database/seed_events.sql # tentative offline bulletin sample
# Existing databases only: let offices close at half past, e.g. 4:30 PM (safe to rerun).
mysql -u root -p evsu_navigator < database/migrate_office_half_hours.sql
# Existing databases only: rename the Library building to LGU Building, with the Library on its 2nd floor (safe to rerun).
mysql -u root -p evsu_navigator < database/rename_library_to_lgu_building.sql
mysql -u root -p evsu_navigator < database/seed_services.sql # office directory and clearance guide

cp .env.example .env                                  # then fill in DATABASE_URL + GEMINI_API_KEY
uvicorn app.main:app --reload                         # http://127.0.0.1:8000  (API docs: /docs)

pytest                                                # tests run without MySQL or an API key
python -m app.ml.trending --demo                      # ML demo without a database
python -m app.ml.trending --days 30 --clusters 5      # refresh trends from real chat logs
```

The running FastAPI app refreshes trends from real `search_logs` at startup and every 5 minutes.
No sample search questions are seeded. The built-in scheduler runs once per app process, so use
one Uvicorn worker; for multi-worker production deployments, run the refresh job in only one
dedicated process.

### PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# PowerShell does not support < for input redirection, so run these through cmd.
# Re-run schema.sql after pulling schema updates; it creates newly added tables
# without dropping existing data.
cmd /c "mysql -u root -p < database\schema.sql"
cmd /c "mysql -u root -p evsu_navigator < database\seed.sql"  # safe to rerun

# Optional: load real Unity building names and building-panel directory data.
# WARNING: deletes existing buildings, rooms, and faculty; preserves search logs and trending FAQs.
cmd /c "mysql -u root -p evsu_navigator < database\seed_real_buildings.sql"
# Add profile detail fields and populate the IT instructor profile (safe to rerun).
cmd /c "mysql -u root -p evsu_navigator < database\migrate_faculty_profiles.sql"
# Add the IT instructor without reseeding existing campus data (safe to rerun).
cmd /c "mysql -u root -p evsu_navigator < database\add_it_instructor_aseo.sql"
# Replace placeholder staff with the names and profiles on the campus website (safe to rerun; keeps admin page edits).
cmd /c "mysql -u root -p evsu_navigator < database\add_staff_names.sql"
# Fill missing descriptions and refresh the confirmed IT/Admin building descriptions.
cmd /c "mysql -u root -p evsu_navigator < database\seed_descriptions.sql"
# Seed events after choosing the building data they should link to.
cmd /c "mysql -u root -p evsu_navigator < database\seed_events.sql"  # tentative offline bulletin sample
# Existing databases only: let offices close at half past, e.g. 4:30 PM (safe to rerun).
cmd /c "mysql -u root -p evsu_navigator < database\migrate_office_half_hours.sql"
# Existing databases only: rename the Library building to LGU Building, with the Library on its 2nd floor (safe to rerun).
cmd /c "mysql -u root -p evsu_navigator < database\rename_library_to_lgu_building.sql"
# Seed offices and services after buildings; confirm hours and procedures before kiosk use.
cmd /c "mysql -u root -p evsu_navigator < database\seed_services.sql"

Copy-Item .env.example .env  # then fill in DATABASE_URL + GEMINI_API_KEY
uvicorn app.main:app --reload

pytest
python -m app.ml.trending --demo
python -m app.ml.trending --days 30 --clusters 5
```

## GitHub security checks

Pull requests run the test suite, audit Python dependencies with `pip-audit`, and review dependency changes. Dependabot checks Python packages and GitHub Actions weekly. Workflows use read-only repository permissions by default. Enable the dependency graph in the repository's GitHub security settings for dependency review to work.

The app adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` to API and frontend responses. Configure HSTS at the HTTPS deployment proxy; a Content Security Policy needs separate validation against the frontend's inline scripts and assets before enabling it.

Protect `main` in GitHub under **Settings → Rules → Rulesets** (or **Branches**): require pull requests and successful status checks `CI and security / tests`, `CI and security / dependency-audit`, and `CI and security / dependency-review`. The repository's branch-protection state is managed in GitHub and cannot be set by these files.

## Project structure

```
evsu-campus-navigator/
├── app/
│   ├── main.py              # FastAPI app, CORS, router registration, serves /frontend
│   ├── config.py            # Settings from .env (pydantic-settings)
│   ├── database.py          # SQLAlchemy engine + get_db() dependency
│   ├── models/
│   │   └── entities.py      # SQLAlchemy tables (buildings, events, services, etc.)
│   ├── schemas/
│   │   ├── chat.py          # Pydantic: ChatRequest / ChatResponse
│   │   ├── campus.py        # Pydantic: building / room / faculty / FAQ responses
│   │   ├── events.py        # Pydantic: bulletin feed responses
│   │   ├── search.py        # Pydantic: search bar results
│   │   ├── admin.py         # Pydantic: staff editing requests and responses
│   │   └── services.py      # Pydantic: office directory and guide responses
│   ├── routers/             # HTTP layer only — thin, no business logic
│   │   ├── chat.py          # POST /api/chat           (RAG endpoint)
│   │   ├── buildings.py     # GET  /api/buildings...   (3D map data)
│   │   ├── admin.py         # password-protected staff editing API
│   │   ├── admin_auth.py    # signed admin sessions, roles and login lockout
│   │   ├── events.py        # GET  /api/events         (local / SASO bulletin)
│   │   ├── services.py      # GET  /api/services       (offices and guides)
│   │   ├── search.py        # GET  /api/search?q=      (search bar: everything but events)
│   │   └── faqs.py          # GET  /api/faqs/trending
│   ├── services/            # Business logic, reusable and testable
│   │   ├── retrieval.py     # R: query MySQL for relevant records
│   │   ├── local_words.py   # Tagalog, Waray and Cebuano words AGILA understands
│   │   ├── llm.py           # A+G: build prompt, call Gemini
│   │   ├── change_log.py    # who changed what on the admin page
│   │   ├── rate_limit.py    # per-address limit for chat and admin password recovery
│   │   └── events_provider.py # local fallback and optional SASO calendar feeds
│   └── ml/
│       └── trending.py      # TF-IDF + K-Means job (CLI script, run on a schedule)
├── database/
│   ├── schema.sql           # CREATE TABLE statements
│   ├── admin.sql            # safe migration for existing databases
│   ├── seed.sql             # sample data
│   ├── seed_events.sql      # tentative offline bulletin sample
│   └── seed_services.sql    # office directory, service requirements, and clearance guide
├── frontend/
│   ├── index.html           # import map -> local three.js (no CDN needed)
│   ├── css/
│   │   ├── style.css
│   │   ├── transitions.css
│   │   ├── events-bulletin.css
│   │   └── services-directory.css
│   ├── admin/               # password-protected staff editing page
│   ├── models/campus.glb    # the 3D campus (PLACEHOLDER boxes until you export the real one)
│   ├── vendor/              # three.js + loaders + Draco decoder, copied in (works offline)
│   └── js/
│       ├── main.js          # entry point: building list first, then loads the 3D viewer
│       ├── campus-viewer.js # three.js: load .glb, orbit, click a building -> name
│       ├── building-panel.js# building details and map-linked office shortcuts
│       ├── events-bulletin.js # SASO bulletin, filters, and map focus
│       ├── services-directory.js # searchable offices, checklists, and clearance guide
│       └── chat.js          # chat widget + trending FAQ buttons
├── tools/inspect_glb.py     # checks size, triangles, building names, DB match of a .glb
├── docs/UNITY_TO_WEB_GUIDE.md  # Unity -> Blender -> campus.glb, step by step
├── tests/test_api.py
├── tests/test_admin.py
├── requirements.txt
└── .env.example
```

**Layering rule:** `routers` call `services`, `services` call `models`. Routers never write SQL; services never import FastAPI.

## API summary

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/chat` | RAG chatbot. Body: `{"question": "...", "building_id": 1}` (`building_id` optional) |
| GET | `/api/buildings` | List buildings |
| GET | `/api/buildings/offices` | Every office inside the buildings, with its floor and building |
| GET | `/api/buildings/by-object/{object_name}` | Building + rooms, faculty, and building-panel directory data, looked up by 3D object name |
| GET | `/api/buildings/{id}` | Same, by database id |
| GET | `/api/events?category=event` | Bulletin feed; optional `event` or `announcement` filter |
| GET | `/api/services` | Office directory and guides; optional `category` and `q` filters |
| GET | `/api/services/guides/{slug}` | One ordered multi-office service guide |
| GET | `/api/faqs/trending?limit=5` | ML-generated question suggestions for AGILA chat and Help |
| GET | `/api/health` | Liveness check |

Events use the local database by default. After SASO confirms access, set `EVENTS_SOURCE`
to `google_calendar` (with the calendar ID and API key) or `ical` (with a public feed URL)
in `.env`. Keep `SASO_CALENDAR_CONFIRMED=false` until the office confirms the schedule.
To add or edit timed Google Calendar events from `/admin`, set `GOOGLE_SERVICE_ACCOUNT_FILE`
to the server-side service-account JSON key and share the calendar with that service account
as an editor. Google Calendar events can be deleted from `/admin` after a confirmation prompt.
Edit all-day event details in Google Calendar. The API key remains read-only; iCal events are
read-only in the admin.

## Connecting the 3D model to the database

1. Name each clickable building object in the model `building_<code>` (e.g. `building_it`). Use only lowercase letters, digits and underscores.
2. Put the identical string in `buildings.spline_object_name` (the column name is a leftover from the Spline plan; it now means "name of the 3D object").
3. Export the model as `frontend/models/campus.glb` and check it: `python tools/inspect_glb.py frontend/models/campus.glb`
4. Run the server and open http://127.0.0.1:8000. Click a building.

Full workflow from the seniors' Unity project: `docs/UNITY_TO_WEB_GUIDE.md`.
The placeholder `campus.glb` is just a few named boxes so you can test the click bridge; replace it.
The building buttons under the map call the same code path, so they work even without WebGL.

## Credits

**E-KLIK: Knowledge and Location Information Kiosk**
Eastern Visayas State University, Ormoc Campus — 2026

The 3D campus model builds on the original EVSU 3D model created by Gabriel S. Magdadaro,
Bermilyn S. Codinera, and Jerwin Jr. P. Pernito, our 4th year BSIT seniors. Used with their
permission.

Built by Matres, Torres, Opsimar, Jugar, and Ara.

## Things to verify / decide as a team

- **Sample data is placeholder.** Building, room and faculty names in `seed.sql` are invented. Replace them with real EVSU-OC data.
- **Gemini model name** is set in `.env` (`GEMINI_MODEL`). Model names change; check the Gemini docs before demo day.
- **Model credits & permission.** The original EVSU campus model is credited in the kiosk's About & credits screen and above. Confirm any additional reused data has permission.
- **Model size.** Keep `campus.glb` under ~15 MB (the inspector warns you). Slow loading was the problem with the Unity build.
- `spline_object_name` is an extra column on `buildings` beyond the five you listed; it is what links the 3D scene to the data.
- The retrieval is keyword-based. Tagalog, Waray and Cebuano words live in `app/services/local_words.py` (have native speakers check them), and small misspellings of names are corrected. It will miss words not listed there; upgrading to MySQL FULLTEXT or embeddings is a good stretch goal.
- Chat retrieval also includes matching office services and service-guide steps from the campus directory.
- Chat has no login. It accepts 30 questions per minute from one network address (`MAX_QUESTIONS` in `app/routers/chat.py`), which slows abuse but is not a daily cap. Set a quota or budget limit on the Gemini key as well.
- Behind a reverse proxy, start Uvicorn with `--forwarded-allow-ips <proxy address>`. Otherwise all visitors can appear to share the proxy's address, and so one chat limit.

## Suggested 8-week plan

| Weeks | Focus |
|---|---|
| 1 | Run this scaffold; collect real building/room/faculty data; start the 3D model (SketchUp/TopoExport or Unity export -> Blender) |
| 2–3 | Finish DB seed with real data; CRUD/admin endpoints; name 3D objects `building_*` to match the DB |
| 4 | Export `campus.glb`; check it with `tools/inspect_glb.py`; polish the UI |
| 5 | Tune the RAG prompt and retrieval; collect test questions (English/Tagalog/Waray) |
| 6 | Run the ML job on real logs and tune k for trending chat and Help suggestions |
| 7 | Error handling, more tests, deployment |
| 8 | Documentation, demo script, buffer |

## Chat provider (AGILA)

`CHAT_PROVIDER` in `.env` decides who answers `/api/chat`:

- `mock` (default): rule-based answers from MySQL. No key, no internet.
- `gemini`: Google Gemini. Add `GEMINI_API_KEY=...` to `.env` (server only, never in frontend code) and set `CHAT_PROVIDER=gemini`, then restart uvicorn.

The browser code does not change either way.

## Kiosk testing

`http://127.0.0.1:8000/?idle=10` resets after 10 s instead of 90 s. `?dev` turns off the kiosk lock-down (text selection, right-click, zoom shortcuts).

## Admin page (`/admin/`)

The staff admin page can add, edit, hide, and delete local events; manage timed Google Calendar
events when configured; manage the canonical building-panel room listings and listed faculty;
manage kiosk offices and listed office staff; move entries
between buildings; and rename buildings or edit their descriptions. Room transfers keep faculty
assigned to their directory rooms. Building names can change without breaking the map because
`spline_object_name` remains unchanged.
Rooms and Offices tabs each have one Add button for their active section. Faculty room
assignments now point to the canonical building-panel room listings.
Services are grouped into office tabs so staff can focus on one office at a time. Staff can add,
edit and delete services there, and edit each office's hours and location. The hours text on the
kiosk is built from the chosen days and times. Opening times are whole hours; closing times can be
half past. The Clearance guide section edits the guide's title, summary and steps.
Directory faculty and staff profiles are clickable in the building panel; admins can edit
specializations and educational background as separate lists.

### Accounts, roles and the change log

- **`admin` (built in):** a main admin whose password is `ADMIN_PASSWORD`, or the one saved later from
  the page. It cannot be turned off, so there is always a way in. Keep it with the office in charge.
- **Main admin:** edits everything, adds accounts, turns them off or on, resets passwords and reads the change log.
- **Staff:** edit events, offices, services, the clearance guide and staff lists. They can see rooms
  and buildings but not change them.

Turning an account off or resetting its password signs it out at once. Everyone can change their own
password with the Password button. The change log keeps the values before and after each edit; for
Google Calendar events it keeps only the values sent, or the event ID for a deletion.

**Recovery email:** a main admin changes it with the Recovery email button on the Accounts page, after
entering their own password. The saved address replaces `ADMIN_RECOVERY_EMAIL`, cancels any code
already sent, is written to the change log, and the old address gets a warning email if the mail
server is set up. It is tied to `ADMIN_SECRET`: changing that secret brings back the address in `.env`.

**Upgrading from the shared password:** back up the database, set `ADMIN_SECRET` in `.env` if it is
empty, run `database/add_admin_accounts.sql` (it adds three tables and changes no existing data; rerun it if you ran an earlier copy), and
restart. Sign in as `admin` with the password you already use, add an account for each person, then
change the `admin` password, because everyone who knew the shared one could still use it.

**Locked out of `admin`:** set a new `ADMIN_PASSWORD` and `ADMIN_SECRET` and the right
`ADMIN_RECOVERY_EMAIL` in `.env`, run
`DELETE FROM admin_credentials; DELETE FROM admin_password_reset_tokens;`, and restart. This signs
everyone out and keeps the other accounts. After a break-in, also turn off any account you do not recognize.

### Setup

1. For a new database, run `database/schema.sql`. For an existing database, run
   `database/admin.sql` to add the event visibility column (safe to rerun).
   Before deploying this version to an existing database, back it up and run
   `database/migrate_rooms_to_building_directory_rooms.sql`. It stops if `rooms` contains data
   or faculty room assignments exist. If either check fails, stop and prepare a data-specific
   migration instead of dropping those records. Existing databases must also run
   `database/migrate_faculty_profiles.sql` to add the profile-detail columns before deployment.
   Run or rerun `database/add_admin_password_recovery.sql` to add the recovery tables and code
   attempt counter (safe to rerun). Run `database/add_admin_accounts.sql` to add the account,
   change log and recovery email tables (safe to rerun).
2. Set `ADMIN_PASSWORD` in `.env` to a long, unique bootstrap password. The admin API remains
   disabled when it is empty and no reset password has been saved. Set `ADMIN_SECRET` to a long,
   random secret to independently sign session cookies; it is required for email recovery and
   for adding accounts.
   Every new visit to `/admin` asks for the password; refreshing the page does not. A page left
   open is signed out after `ADMIN_SESSION_HOURS` (8 by default).
3. To enable **Forgot password?**, configure `ADMIN_RECOVERY_EMAIL`, `ADMIN_SMTP_HOST` and
   `ADMIN_SMTP_FROM_EMAIL`. Set SMTP credentials if the mail server needs them; port 587 with
   `ADMIN_SMTP_STARTTLS=true` is the default. Keep SMTP credentials in server configuration,
   never frontend code. The app emails a 6-digit code; it expires after 10 minutes and allows
   five verification attempts. After a successful reset, the new
   password is stored as a hash in `admin_credentials` and takes precedence over `ADMIN_PASSWORD`.
   Keep `ADMIN_SECRET` configured afterward; the admin API will reject saved credentials without it.
   To return to the bootstrap password after a recovery, back up the database and delete the
   singleton row from `admin_credentials`.
4. Start the server and open `http://127.0.0.1:8000/admin/`. The page is not linked from the kiosk.

After five incorrect password attempts from the same IP, login is blocked for five minutes.
Password-reset requests are limited to three per IP in a 15-minute window.
Use HTTPS outside local development so the session cookie is marked secure. The admin edits local
events in the existing `events` table. With Google Calendar active, timed Google Calendar events
can also be added and edited from the admin when the service-account key is configured and the
calendar is shared with that account as an editor. Google Calendar events can be deleted from the
admin after confirmation; edit all-day event details in Google Calendar.
iCal events are read-only. New events can select a campus building and enter a room or venue;
the admin rejects start times in the past using Asia/Manila time.
