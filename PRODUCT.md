# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Existing codebase, kept as is: FastAPI (Python) backend, MySQL, and a plain HTML/CSS/vanilla-JS frontend using three.js, served by FastAPI. The brief mentions React / Next.js / React Three Fiber; the user confirmed the project stays on Python, so those parts are translated to vanilla JS + a FastAPI route, not adopted.

## Users
Students, parents, and campus visitors at Eastern Visayas State University - Ormoc Campus, standing at a large touchscreen kiosk (arm's length) and, secondarily, on phones. Their job: find a building, room, or office in seconds and know how to get there.

## Product Purpose
An interactive 3D map of the real campus plus a campus assistant ("AGILA") that answers where things are. Success: a first-time visitor finds the place they came for without asking a person.

## Positioning
The map is the actual EVSU-OC campus model, and the assistant answers from the campus's own database rather than general knowledge.

## Operating Context
Unattended public touchscreen in landscape, left rail navigation, idle reset after about 90 seconds (close panels and chat, reset camera, show welcome screen again). Must also work on phones. Server and database run on Python/MySQL.

## Capabilities and Constraints
- 16 clickable buildings (`building_*` objects in `frontend/models/campus.glb`), matched to the `buildings` table.
- Chat endpoint `POST /api/chat` already retrieves campus records and calls Gemini; a provider switch (`CHAT_PROVIDER=mock | gemini`) is requested so the UI works before the Gemini key is connected. The Gemini key stays server-side.
- The 3D model is currently ~18 MB; load time matters, so loading must show real progress.
- One search bar over the map covers buildings, rooms, offices, staff, services, guides and upcoming events. It works without the AI.
- Left rail sections: Map, Buildings, Offices, Facilities, Events, Services, Help.
- The Services directory contains searchable office details, requirements checklists, live Manila-time hours, and an ordered clearance guide with map stops.
- Undecided / missing: real data for facilities; building descriptions; rooms and faculty. Office and service records are seeded locally and still need campus confirmation.
- School name: Eastern Visayas State University - Ormoc Campus. Assistant name: AGILA.

## Brand Commitments
Volunteered by the user as binding for this redesign: secondary maroon `#7B292B`, accent gold `#F5C400` (fills, pins, outlines only; dark text on gold), main off-white `#FAF7F2` / dark `#141110`; Source Serif 4 for headings and Public Sans for body; 60/30/10 color proportions.

## Evidence on Hand
Real: the campus 3D model (derived from the seniors' Unity project; permission and credit still to confirm), the 16 building names. Not available: testimonials, usage numbers, official school logo or crest file, `web-design-rules.md` (referenced by the brief but not received).

## Product Principles
1. The map is the product; everything else frames it.
2. A visitor should reach an answer in two taps.
3. Never present guessed campus facts as real; say when information is missing.
4. Work without hover, without a keyboard, and without the AI being online.

## Accessibility & Inclusion
WCAG AA contrast, tap targets at least 48 px, body text at least 18 px, visible focus, semantic HTML, reduced-motion alternatives for every animation, status shown with icon plus text.
