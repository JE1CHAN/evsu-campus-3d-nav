# From the seniors' Unity project to our web page

Goal: one lightweight file, `frontend/models/campus.glb`, whose clickable buildings are named
`building_<code>` and match `buildings.spline_object_name` in MySQL.

> **Before you start:** get the seniors' OK, credit them in the page footer (`#credits` in
> `frontend/index.html`) and in your documentation, and ask your instructor whether reusing
> the model is allowed for the midterm.

You cannot open a Unity project in Blender directly. You export the models out of Unity first.

## Step 1 — Export from Unity (on the machine that has the project)

1. Open the project with the **same Unity version** the seniors used (Unity Hub shows it).
2. Open the campus scene. Duplicate the scene (`Assets > right-click > Duplicate`) so the original stays untouched.
3. Delete or disable everything you do not need: interiors, furniture, the player/controller, UI, audio, cameras, particles, colliders.
4. Install the exporter: `Window > Package Manager > Unity Registry > FBX Exporter`.
5. Select the campus root object in the Hierarchy → `GameObject > Export To FBX…` → save as `campus.fbx`.
   - Alternative: the glTFast or UnityGLTF packages export `.glb` straight from Unity, which skips Blender's FBX import. If one of them works for you, use it and jump to Step 3.
6. Also copy the texture files into a folder next to the FBX, or tick "embed textures" if offered.

Expect: Unity shader materials (URP/HDRP) do **not** carry over. You get geometry and basic textures; colors usually need to be redone in Blender.

## Step 2 — Clean up in Blender (this is where the file gets small)

1. `File > Import > FBX (.fbx)`. If the model is tiny or huge: Import settings → *Scale*, then check the real size with `N` panel → Dimensions (the campus should be roughly 200–500 m across).
2. **Delete what visitors never see:** interiors, hidden rooms, the underside of buildings. Press `Tab`, select faces, `X`.
3. **Merge small stuff:** select all trees/props → `Ctrl+J` (join) into a few objects. Hundreds of tiny objects slow the browser more than a few big ones.
4. **Reduce polygons:** select an object → Modifiers → *Decimate* (Ratio 0.3–0.5) → Apply. Check it still looks right.
5. **Shrink textures:** Shading workspace → Image Texture nodes. Use 1024×1024 (2048 max) and JPEG. Delete textures you do not use (`File > Clean Up > Purge Unused Data`).
6. **Apply transforms:** select all → `Ctrl+A > All Transforms`.
7. **Face the right way:** in Blender the ground is the X/Y plane and Z is up. The glTF exporter converts this for you (keep "+Y Up" ticked).

## Step 3 — Name the buildings (the part the whole website depends on)

In the Outliner, select a building → `F2` → type `building_it`.

| Rule | Why |
|---|---|
| Start with `building_` | the viewer only reacts to these |
| Only **lowercase letters, digits, underscores** | three.js strips dots and spaces, so `building_it.001` becomes `building_it001` and stops matching |
| One object (or one group) per building | a building = one clickable thing. If it is made of many parts, `Ctrl+P` parent them to one empty named `building_it` |
| Unique names | two objects named `building_it` = one of them is ignored |
| Trees, roads, ground: **no** `building_` prefix | clicks on them should do nothing |

Then add the same strings to MySQL, e.g. `UPDATE buildings SET spline_object_name='building_it' WHERE name='IT Building';`

For the map's walking routes, keep the main-gate marker named `entrance` and keep flat walkway
surfaces as separate meshes outside the `building_*` groups. The viewer builds routes from that
geometry; review the routes against the real campus paths before relying on them for wayfinding.

### Export routes from the Unity NavMesh

The Unity project can export its NavMesh-generated route corners for the web map:

1. Open `Assets/Scenes/Main.unity` in Unity 6.4 (`6000.4.11f1`).
2. Select `Tools > E-KLIK > Export Gate Routes`.
3. Check the Console for any destinations that could not be routed. Successful routes are written
   to `frontend/models/campus-routes.unity.json`; the export also includes Unity building landmarks
   to help align the Unity scene with the web model.
4. The web viewer loads `campus-routes.unity.json` automatically. It aligns the Unity and GLB
   coordinate systems using at least three exported building landmarks, then draws the exported
   NavMesh corners. If the file is missing or cannot be aligned, the existing GLB surface fallback
   remains available.

The first corners of every route were edited by hand so that walks start at the pedestrian gate to
the right of the campus sign. A new export starts at the sign again: before exporting, move the
Unity route start to that gate, or redo the edit afterwards. Leave the exported `entrance` point at
the sign, because it helps line up the two coordinate systems.

## Step 4 — Export `.glb` from Blender

`File > Export > glTF 2.0 (.glb/.gltf)`

- Format: **glTF Binary (.glb)**
- Include: tick *Limit to Selected Objects* only if you selected a subset
- Transform: **+Y Up** ticked
- Mesh: *Apply Modifiers* ticked; *Compression* (Draco) ticked — level 6 is fine. The viewer already includes the Draco decoder.
- Save to `frontend/models/campus.glb`

## Step 5 — Check it before you open the browser

```bash
python tools/inspect_glb.py frontend/models/campus.glb
python tools/inspect_glb.py frontend/models/campus.glb --db-names building_it building_library
```

It prints file size, triangle count, the clickable buildings, bad names, and which names are
missing from the database (or the 3D model). Fix anything it flags, re-export, repeat.

## Budgets (what "light enough" means)

| Thing | Target |
|---|---|
| File size | under ~15 MB (under ~5 MB is great on phones) |
| Triangles drawn | under ~500k |
| Textures | 1024 px, few of them |
| Separate objects | hundreds, not thousands |

## Shrinking checklist if it is still slow

1. Draco compression on (Step 4).
2. Decimate more; delete anything not visible from outside.
3. Texture sizes down; fewer materials.
4. Join the trees. Use simple trees (a cone + cylinder).
5. On Netlify/your server, make sure the `.glb` is served compressed (gzip/brotli). Netlify does this automatically for text, but not always for binaries, so keep the file itself small.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Status says "no objects are named building_…" | names not set, or the export lost them: re-check Step 3 and run the inspector |
| Clicking a building does nothing but the status says N clickable | the name in the model differs from `spline_object_name` in MySQL. The panel then says "Not mapped yet" with the exact name it received |
| Whole model is black | no lights in a glTF are used; the viewer adds its own, so check materials are not set to pure black / metallic = 1 |
| Model is tiny or far away | wrong scale on import (Step 2.1); the viewer auto-frames, but extreme sizes can still clip |
| "3D map unavailable (could not load models/campus.glb)" | file missing or wrong path; open `http://127.0.0.1:8000/models/campus.glb` to test |
