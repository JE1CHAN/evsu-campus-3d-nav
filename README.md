# EVSU-OC 3D Campus Navigator & Smart AI Assistant

FastAPI + MySQL + Gemini (RAG) + scikit-learn (K-Means) + three.js 3D map (.glb model).

## Quick start

```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt

mysql -u root -p < database/schema.sql                # create tables (Bash/CMD)
mysql -u root -p evsu_navigator < database/seed.sql   # sample data; safe to rerun (Bash/CMD)
# Optional: load real Unity building names and building-panel directory data.
# WARNING: deletes existing buildings, rooms, and faculty; preserves search logs and trending FAQs.
mysql -u root -p evsu_navigator < database/seed_real_buildings.sql
mysql -u root -p evsu_navigator < database/seed_descriptions.sql
mysql -u root -p evsu_navigator < database/seed_events.sql # tentative offline bulletin sample
mysql -u root -p evsu_navigator < database/seed_services.sql # office directory and clearance guide

cp .env.example .env                                  # then fill in DATABASE_URL + GEMINI_API_KEY
uvicorn app.main:app --reload                         # http://127.0.0.1:8000  (API docs: /docs)

pytest                                                # tests run without MySQL or an API key
python -m app.ml.trending --demo                      # ML demo without a database
python -m app.ml.trending --days 30 --clusters 5      # real run: search_logs -> trending_faqs
```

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
# Seed events after choosing the building data they should link to.
cmd /c "mysql -u root -p evsu_navigator < database\seed_events.sql"  # tentative offline bulletin sample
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
│   │   └── services.py      # Pydantic: office directory and guide responses
│   ├── routers/             # HTTP layer only — thin, no business logic
│   │   ├── chat.py          # POST /api/chat           (RAG endpoint)
│   │   ├── buildings.py     # GET  /api/buildings...   (3D map data)
│   │   ├── events.py        # GET  /api/events         (local / SASO bulletin)
│   │   ├── services.py      # GET  /api/services       (offices and guides)
│   │   └── faqs.py          # GET  /api/faqs/trending
│   ├── services/            # Business logic, reusable and testable
│   │   ├── retrieval.py     # R: query MySQL for relevant records
│   │   ├── llm.py           # A+G: build prompt, call Gemini
│   │   └── events_provider.py # local fallback and optional SASO calendar feeds
│   └── ml/
│       └── trending.py      # TF-IDF + K-Means job (CLI script, run on a schedule)
├── database/
│   ├── schema.sql           # CREATE TABLE statements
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
├── requirements.txt
└── .env.example
```

**Layering rule:** `routers` call `services`, `services` call `models`. Routers never write SQL; services never import FastAPI.

## API summary

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/chat` | RAG chatbot. Body: `{"question": "...", "building_id": 1}` (`building_id` optional) |
| GET | `/api/buildings` | List buildings |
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

## Connecting the 3D model to the database

1. Name each clickable building object in the model `building_<code>` (e.g. `building_it`). Use only lowercase letters, digits and underscores.
2. Put the identical string in `buildings.spline_object_name` (the column name is a leftover from the Spline plan; it now means "name of the 3D object").
3. Export the model as `frontend/models/campus.glb` and check it: `python tools/inspect_glb.py frontend/models/campus.glb`
4. Run the server and open http://127.0.0.1:8000. Click a building.

Full workflow from the seniors' Unity project: `docs/UNITY_TO_WEB_GUIDE.md`.
The placeholder `campus.glb` is just a few named boxes so you can test the click bridge; replace it.
The building buttons under the map call the same code path, so they work even without WebGL.

## Things to verify / decide as a team

- **Sample data is placeholder.** Building, room and faculty names in `seed.sql` are invented. Replace them with real EVSU-OC data.
- **Gemini model name** is set in `.env` (`GEMINI_MODEL`). Model names change; check the Gemini docs before demo day.
- **Model credits & permission.** If you reuse the seniors' Unity model or OpenStreetMap-based data, get permission, credit them in the `#credits` footer of `index.html`, and check with your instructor.
- **Model size.** Keep `campus.glb` under ~15 MB (the inspector warns you). Slow loading was the problem with the Unity build.
- `spline_object_name` is an extra column on `buildings` beyond the five you listed; it is what links the 3D scene to the data.
- The retrieval is keyword-based (SQL `LIKE`). It will miss synonyms and Waray/Tagalog phrasing; upgrading to MySQL FULLTEXT or embeddings is a good stretch goal.
- Chat retrieval also includes matching office services and service-guide steps from the campus directory.
- Chat endpoint has no rate limiting or auth. Add both before exposing it publicly (an open endpoint can burn your Gemini quota).

## Suggested 8-week plan

| Weeks | Focus |
|---|---|
| 1 | Run this scaffold; collect real building/room/faculty data; start the 3D model (SketchUp/TopoExport or Unity export -> Blender) |
| 2–3 | Finish DB seed with real data; CRUD/admin endpoints; name 3D objects `building_*` to match the DB |
| 4 | Export `campus.glb`; check it with `tools/inspect_glb.py`; polish the UI |
| 5 | Tune the RAG prompt and retrieval; collect test questions (English/Tagalog/Waray) |
| 6 | Run the ML job on real logs and tune k for trending chat and Help suggestions |
| 7 | Rate limiting, error handling, more tests, deployment |
| 8 | Documentation, demo script, buffer |

## Chat provider (AGILA)

`CHAT_PROVIDER` in `.env` decides who answers `/api/chat`:

- `mock` (default): rule-based answers from MySQL. No key, no internet.
- `gemini`: Google Gemini. Add `GEMINI_API_KEY=...` to `.env` (server only, never in frontend code) and set `CHAT_PROVIDER=gemini`, then restart uvicorn.

The browser code does not change either way.

## Kiosk testing

`http://127.0.0.1:8000/?idle=10` resets after 10 s instead of 90 s. `?dev` turns off the kiosk lock-down (text selection, right-click, zoom shortcuts).
