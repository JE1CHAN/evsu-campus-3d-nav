# EVSU-OC 3D Campus Navigator — Project Defense Guide

This guide explains what the system does, how its main parts work together, and what to say about its technical choices and current limitations. It describes the implementation in this repository; a deployed database or external account may be configured differently.

## 1. Project at a glance

The EVSU-OC 3D Campus Navigator helps students and visitors explore the Ormoc City Campus, find buildings, rooms, offices and services, see campus events, and ask a campus-information chatbot questions.

The browser displays a 3D campus model and the information panels. A Python API supplies the campus data, communicates with optional external services, and stores information in MySQL. Administrators use a protected interface to maintain campus information.

**Main users**

- **Students and visitors:** browse the map and directories, view events, and ask AGILA for campus information.
- **Administrators:** manage directory information, services and events.

## 2. System architecture

```mermaid
flowchart LR
    Visitor["Student / visitor browser<br/>HTML, CSS, JavaScript, Three.js"]
    Admin["Admin browser interface"]
    API["FastAPI application<br/>routers → services → schemas"]
    ORM["SQLAlchemy<br/>per-request database sessions"]
    DB[("MySQL database")]
    Gemini["Gemini API<br/>optional chatbot provider"]
    Calendar["Google Calendar or iCal<br/>optional events source"]
    Trends["Trending-question job<br/>TF-IDF + K-Means"]

    Visitor -- "HTTP JSON API" --> API
    Admin -- "authenticated admin API" --> API
    API --> ORM --> DB
    API -. "generated answers" .-> Gemini
    API -. "read events / optional writes" .-> Calendar
    Trends --> DB
    API --> Visitor
    API --> Admin
```

In the normal deployment, FastAPI serves both the frontend and API from one origin. This keeps browser-to-API requests simple. CORS is relevant when the frontend is instead served from a separate development origin.

### Main layers

| Layer | Responsibility |
|---|---|
| Frontend | Displays the map, directories, services, events and chat; sends HTTP requests to the API. |
| Routers | Define API endpoints, validate/delegate requests and return responses. |
| Services | Implement retrieval, event-provider, calendar and other application logic. |
| Schemas | Pydantic request/response definitions and validation rules. |
| Models and database layer | SQLAlchemy models map application objects to MySQL tables; a database session is opened and closed per request. |
| External providers | Gemini and calendar integrations are optional and configured on the server. |

Useful source files: [`app/main.py`](../app/main.py), [`app/routers/`](../app/routers/), [`app/services/`](../app/services/), [`app/models/entities.py`](../app/models/entities.py), and [`app/schemas/`](../app/schemas/).

## 3. What happens in the main user flows

### A. Selecting a building on the 3D map

1. The browser loads `frontend/models/campus.glb` using Three.js.
2. Clickable model objects use names such as `building_it`.
3. The same object name is stored in the building record as `spline_object_name`.
4. The frontend matches the selected object to campus data and opens its information panel.
5. The panel can show the building's directory rooms, offices and staff.

This shared name is the bridge between a 3D object and its database record. A name mismatch means the model may still render, but the object will not correctly resolve to the building's information. See the [Unity-to-web model guide](UNITY_TO_WEB_GUIDE.md) for asset naming, route exports and checks.

The viewer can load walking-route points exported from the Unity NavMesh. If those routes are unavailable or cannot be aligned with the web model, it can build a fallback route from walkable model surfaces. Routes still need to be checked against real campus paths before being relied on for wayfinding.

### B. Asking AGILA a question

The chatbot uses a **retrieval-augmented generation (RAG)** pattern. In plain terms, the application first looks up relevant campus facts, then gives those facts to the language model to form an answer.

1. The browser sends the question and, when available, the selected building ID to `POST /api/chat`.
2. Pydantic checks the question length, removes extra whitespace and validates the optional building ID.
3. The question is saved in `search_logs` for later trend analysis. A logging failure is recorded, but does not stop the chat.
4. The retrieval service extracts a small set of keywords and ranks campus records from MySQL by how many of those keywords they contain, including buildings, directory rooms, directory offices and staff, faculty, offices, services and guides. Selecting a building breaks ties in its favour.
5. Matching records are returned as sources and are supplied as context to the answer provider.
6. With the `mock` provider, the app forms a basic response from matched records without calling an AI service. With the Gemini provider, the backend sends the prompt to Gemini and returns its answer.
7. If a relevant building is known, the response can include a “show on map” target. The frontend uses its model object name to focus the 3D view.

The Gemini key is read by the backend, not the browser. The model is instructed to answer only from the provided campus context, avoid inventing campus details, and reply in the student's language. This instruction reduces unsupported answers; it does not guarantee that every generated answer is correct.

**Important distinction:** the campus lookup is currently keyword-based matching, not vector search or a model trained on campus data. It is intentionally straightforward and explainable, but may miss synonyms or longer phrasing. A word list covers common Tagalog, Waray and Cebuano terms, and small misspellings of building, office and staff names are corrected.

### C. Viewing an event and locating its building

The events endpoint obtains a feed from the configured source: local database entries, Google Calendar or an iCal feed. Remote feeds are cached for a configured interval. If a configured remote calendar cannot be reached, the app can show saved local events instead.

When an event has a building ID, that ID resolves to the same campus building record used by the map. For imported calendar entries without an ID, the provider attempts to match the location text to a building name or model name. A successful match gives the “show on map” action its target.

The admin event form validates that a new or edited event starts in the future (using Asia/Manila time) and that its end time is not before its start. The calendar write integration can create, edit and delete timed events when Google Calendar is configured and the service account has access.

### D. Browsing offices and services

The services view presents office details, hours, location, offered services and process guides. A service guide can refer to an office and its building, allowing the frontend to show that location on the map.

The service directory is distinct from the building-panel directory:

- `building_directory_offices` and `building_directory_staff` describe offices and people as entries within a building, including staff profile information.
- `offices`, `office_services` and `service_guides` describe what campus service an office provides and how a student completes a process.

They serve related but different user tasks; they are not duplicate representations of the same records.

### E. Updating trending questions

Chat questions are recorded in `search_logs`. At application startup and every five minutes, the in-process job reads recent questions, converts their text to TF-IDF vectors, groups similar questions with K-Means, and stores representative questions and counts in `trending_faqs`. The frontend can display those results as trending prompts.

This is unsupervised grouping: administrators do not have to predefine each question. It finds clusters in the logged questions, but the cluster labels are representative real questions rather than guaranteed editorial FAQ titles. The scheduled job is in the web process, so the current design is intended for a single Uvicorn worker; a multi-worker deployment should move this job to a single dedicated worker or external scheduler.

## 4. Database overview

The database stores campus records and the operational data needed by the application. The checked-in schema is [`database/schema.sql`](../database/schema.sql).

| Table or group | Purpose |
|---|---|
| `buildings` | Campus building names, descriptions and 3D object-name mapping. |
| `building_directory_rooms` | Canonical room list shown in building directories; faculty room assignments refer to these records. |
| `building_directory_offices`, `building_directory_staff` | Building-based office and staff directory entries, including staff profile details. |
| `faculty` | Faculty department and optional room assignment. |
| `offices`, `office_services`, `service_guides` | Campus service catalogue and step-by-step service guidance. |
| `events` | Locally stored events and fallback schedule information. |
| `search_logs` | Chat questions used for trending analysis. |
| `trending_faqs` | Results of the latest trending-question grouping. |

For an existing database, do not assume that changing the SQL schema file updates the database automatically. Review and apply the relevant migration scripts before deploying schema-dependent code. In particular, the room consolidation migration is guarded: it must not be forced through while legacy room records or faculty room assignments still need migration. Back up the database before applying migrations.

## 5. Integrations and technologies

| Technology / integration | How the project uses it |
|---|---|
| FastAPI and Uvicorn | Python HTTP API and application server. FastAPI also provides interactive API documentation at `/docs` when enabled. |
| SQLAlchemy and MySQL | Persistent campus records, event fallback data and search logs. SQLAlchemy manages database sessions and parameterized queries. |
| Pydantic | Validates API input and shapes API output. |
| Three.js and GLB | Runs the interactive 3D campus view in the browser. The model and JavaScript dependencies are served as frontend assets rather than requiring a hosted 3D service. |
| Gemini | Optional language generation for chatbot answers. If unavailable, requests return an explicit service error; the mock provider can be used for local demonstrations. |
| Google Calendar | Optional remote event source. Calendar reads use the configured calendar API access; create/update/delete use a server-side service account with the calendar events scope. |
| iCal | Optional read-only event feed. |
| scikit-learn | TF-IDF vectorization and K-Means clustering for trending questions. |

External integrations require valid server-side configuration and appropriate account permissions. Their presence in the code does not mean that a live account is configured or that a real calendar has granted access.

## 6. Security and privacy

### Controls implemented in the application

- Admin endpoints are protected by a signed, expiring session cookie after login. The cookie is `HttpOnly` and `SameSite=Strict`; the `Secure` flag is enabled when requests use HTTPS.
- Each person has their own account. A main admin adds accounts, turns them off (which signs them out at once), resets passwords and reads the change log. Staff can edit only events, offices, services, the clearance guide and staff lists. The server checks the role on every request.
- The change log records which account made each change, with the values before and after. It is written in the same database transaction as the change. For Google Calendar events it records only the values sent.
- Account passwords are stored as salted PBKDF2 hashes. The built-in `admin` account cannot be turned off from the page, and its password can be reset on the server if nobody can sign in.
- The initial `admin` password comes from server configuration and is checked with a constant-time comparison. After an email reset, the replacement is stored as a salted PBKDF2 hash in the database; it takes precedence over the configured bootstrap password.
- Password recovery emails a 6-digit code to the configured recovery email. The database stores only an HMAC hash, the code expires after 10 minutes, and five failed verification attempts invalidate it. SMTP and an independent `ADMIN_SECRET` must be configured on the server. Resetting the password increments the auth version and invalidates existing sessions.
- A main admin can change the recovery email on the admin page, but only after entering their password again, so an open session alone is not enough. The change is logged and, when email is set up, the old address is warned. The saved address is tied to `ADMIN_SECRET`, so the server reset, which changes that secret, returns to the address in `.env`.
- Five failed login attempts from an IP address trigger a five-minute in-process lockout. Reset requests are limited to three per IP in a 15-minute in-process window.
- Request schemas validate fields and lengths. SQLAlchemy binds query values rather than concatenating user input into SQL.
- The app sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` response headers.
- Gemini and Google Calendar credentials are consumed on the server. They should never be placed in frontend JavaScript or committed to source control.

### Limits and deployment responsibilities

- Chat is a public, unauthenticated endpoint. It accepts 30 questions per minute from one network address, counted in process, and answers 429 above that. This is not a daily cap, so a public deployment should also set a Gemini quota or budget limit and monitor use.
- There is no two-step login and no automatic database backup. The change log shows the old values of a wrong edit, but it does not restore them. The failed-login counter is in memory, so a restart clears it and separate worker processes do not share it.
- The recovery email and SMTP service are operational dependencies. Keep the recovery inbox monitored and SMTP credentials private; the in-process reset-request limit is not shared across workers.
- Email recovery requires the `admin_credentials` and `admin_password_reset_tokens` tables. Apply or rerun `database/add_admin_password_recovery.sql` on an existing database before enabling code verification.
- The application does not itself set HSTS or a Content Security Policy. Use HTTPS at the deployment reverse proxy and configure HSTS there after HTTPS is established; do not claim these headers are already supplied by this app.
- The admin cookie is only marked `Secure` over HTTPS. Production should therefore be served over HTTPS.
- Keep secrets in deployment configuration, restrict access to service-account files, and never include credential values in defense slides, logs or screenshots.

## 7. Testing and operating the project

The API tests use an in-memory SQLite database and a fake Gemini response. That allows tests to exercise API behavior without a running MySQL server or live AI key. Run the existing suite from the repository root:

```powershell
pytest
```

The trending algorithm also has a sample-data mode:

```powershell
python -m app.ml.trending --demo
```

For local development, configure the required database and provider settings outside source control, initialize or migrate the database, then start the application with:

```powershell
uvicorn app.main:app --reload
```

The app starts the trending refresh loop as part of its FastAPI lifespan and cancels that task when it shuts down. Do not run multiple web workers with this in-process job unless it has first been moved to a single scheduler.

## 8. Known limitations and responsible next steps

1. **Keyword retrieval is not semantic search.** Improve it with MySQL full-text search or embeddings and evaluate it against real, approved campus questions in English and local languages.
2. **AI answers depend on maintained source data.** Verify office hours, room assignments, staff profiles, service steps and events with the responsible campus office.
3. **Map quality depends on model/data alignment.** Ensure every mapped building name matches between the GLB and database; validate routes on campus and replace placeholder geometry with an approved production model where applicable.
4. **Calendar availability is external.** Confirm the correct calendar, permission and official schedule with the responsible office. The interface may label an unconfirmed schedule as tentative.
5. **The trend job is single-process.** Use a dedicated scheduler if the web app is deployed with multiple workers or replicas.
6. **Public chat needs operational protection.** The app limits each network address to 30 questions per minute. Add monitoring and cost/quota controls before opening it broadly.
7. **Existing deployments need migrations.** Applying application code alone does not update an existing MySQL schema.

## 9. Suggested defense demonstration

1. Select a building on the 3D map and show its matching directory entries.
2. Open the services directory and demonstrate an office guide and its map location.
3. Ask AGILA a question tied to a known building; explain that the API retrieves database facts before asking Gemini to phrase the answer.
4. Open events, show the event's building link and map action, and explain the configured calendar source and fallback.
5. Show the admin interface and explain how a future event is validated before it is saved.
6. Show trending questions and explain that they are generated from logged queries using TF-IDF and K-Means rather than a hard-coded list.

When presenting, distinguish a feature implemented in code from a live integration that has been configured and tested with the campus account.

## 10. Likely defense questions

**Why use a 3D map instead of a plain list?**  
The map gives visitors a spatial overview and lets them select a building visually. The directory remains available as a practical alternative for searching names and rooms.

**What does RAG mean in this system?**  
The application retrieves campus records first, adds those records to the prompt, then asks the language model to write a concise answer. The model is not the campus database and is not trained on private campus records.

**How does the system know which map building to highlight?**  
The database stores the GLB object's name in `spline_object_name`. The API returns that name as the map target and the frontend focuses the matching Three.js object.

**Are trending questions predetermined?**  
No. They are computed from recent chat logs. TF-IDF represents word importance and K-Means groups questions with similar word patterns. The displayed topic is an actual question chosen to represent a group.

**Why are there two kinds of office data?**  
The building directory answers “who or what is located in this building?” The service catalogue answers “what can I do at this office, and what steps or requirements do I need?” Their data models support different views and workflows.

**What happens if Gemini or the calendar is unavailable?**  
Gemini failures are returned as an explicit service error; the mock chat provider supports development and demos without Gemini. If a remote calendar feed fails, the events provider can serve locally saved events.

**What if a staff member is replaced, hacked or locked out?**  
Replaced: the main admin turns off the old account and adds the new person. Hacked: the main admin turns the account off, which signs it out at once, and the change log shows what it edited. Locked out: the main admin resets the password. If the main admin is locked out, the person in charge of the server resets the built-in `admin` password there.

**What are the main security limitations?**  
Admin has personal accounts and roles but no two-step login, while public chat has no login and can consume AI quota within its per-address limit. Production should use HTTPS, carefully protected server-side credentials, monitoring and a Gemini quota or budget limit.

## 11. Technical terms in plain language

- **API:** a defined way for the browser and server to exchange requests and data.
- **ORM:** a library layer (SQLAlchemy) that maps Python objects to database rows.
- **RAG:** retrieve relevant records, add them to a prompt, then generate an answer from that context.
- **TF-IDF:** a way to give words numerical weights based on how useful they are in a collection of questions.
- **K-Means:** an algorithm that groups similar numerical examples into clusters.
- **GLB:** a compact binary file format for 3D models used by the web viewer.
- **HMAC-signed session:** a token whose signature lets the server detect whether its contents were changed.

## 12. Suggested roles for a five-member team

Use these as role areas, not silos: each member should understand the full project and help test the integrated system. Replace “Member” with your actual names.

| Member | Suggested role | Main responsibilities | Defense presentation focus |
|---|---|---|---|
| 1 | Project coordinator and requirements lead | Organize the work, keep requirements and acceptance criteria clear, coordinate integration checkpoints, maintain the final report and presentation, and prepare the end-to-end demo. | Problem, objectives, intended users, project scope and overall architecture. |
| 2 | Frontend and 3D map developer | Build the browser interface, Three.js campus view, building selection and map highlighting; connect map actions to directory, events and service views. | Frontend structure, 3D model, building-name mapping and visitor workflow. |
| 3 | Backend and chatbot developer | Implement FastAPI endpoints and schemas, campus-data retrieval, mock/Gemini provider flow, chat sources and map-target responses. | API request flow, RAG, Gemini integration, validation and chatbot limitations. |
| 4 | Database and administration developer | Maintain SQLAlchemy models and schema, campus directory data, migrations, admin CRUD workflows, event validation and admin sign-in. | Database relationships, room/office data responsibilities, admin workflow and security controls. |
| 5 | Calendar, analytics and quality lead | Maintain event-provider integrations, trending-question analysis, integration checks, automated tests and deployment/run instructions; coordinate final regression testing. | Google Calendar/iCal behavior, TF-IDF and K-Means, fallback behavior, testing and deployment considerations. |

### Shared handoffs

- Agree on API request/response shapes before frontend and backend work are integrated.
- Member 4 confirms schema changes and migration steps with the team before they are applied to a shared database.
- Members 2 and 3 verify that a chat or event map target matches an actual GLB object and building record.
- Member 5 runs the agreed test checklist after integration; the relevant feature owner fixes failures.
- Member 1 keeps the demo sequence and presentation consistent with the system's actual configuration. Do not present an optional external integration as live unless the team has tested it with the authorized account.
