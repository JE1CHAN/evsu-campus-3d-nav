"""Inspect a .glb before you put it on the website.

    python tools/inspect_glb.py frontend/models/campus.glb
    python tools/inspect_glb.py frontend/models/campus.glb --db-names building_it building_library

Reports:
  * file size (budget: aim for under ~15 MB; under ~5 MB is great on phones)
  * triangle count (aim for under ~500k)
  * every node named building_*  (these are the clickable ones)
  * names that look wrong (dots/spaces that three.js would change)
  * with --db-names: which database names have no matching 3D object, and vice versa

Pure standard library, so it runs anywhere Python runs.
"""
import argparse
import difflib
import json
import re
import struct
import sys
from pathlib import Path

PREFIX = "building_"
GLB_MAGIC = 0x46546C67  # "glTF"
JSON_CHUNK = 0x4E4F534A  # "JSON"


def read_glb_json(path: Path) -> dict:
    data = path.read_bytes()
    if len(data) < 20:
        sys.exit("Not a valid .glb (file too small).")
    magic, _version, _length = struct.unpack_from("<III", data, 0)
    if magic != GLB_MAGIC:
        sys.exit("Not a binary glTF (.glb). If it is a .gltf, export as 'glTF Binary (.glb)'.")
    chunk_length, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != JSON_CHUNK:
        sys.exit("Unexpected .glb layout: first chunk is not JSON.")
    return json.loads(data[20 : 20 + chunk_length])


def count_triangles(gltf: dict) -> int:
    accessors = gltf.get("accessors", [])
    total = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:  # 4 = TRIANGLES; ignore lines/points
                continue
            if "indices" in prim:
                total += accessors[prim["indices"]]["count"] // 3
            elif "POSITION" in prim.get("attributes", {}):
                total += accessors[prim["attributes"]["POSITION"]]["count"] // 3
            # Draco-compressed primitives keep accessor counts too, so the numbers still work.
    return total


def instanced_triangles(gltf: dict) -> int:
    """Triangles actually drawn: a mesh used by 100 nodes (e.g. trees) counts 100 times."""
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])

    def mesh_tris(index: int) -> int:
        n = 0
        for prim in meshes[index].get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            if "indices" in prim:
                n += accessors[prim["indices"]]["count"] // 3
            elif "POSITION" in prim.get("attributes", {}):
                n += accessors[prim["attributes"]["POSITION"]]["count"] // 3
        return n

    return sum(mesh_tris(node["mesh"]) for node in gltf.get("nodes", []) if "mesh" in node)


def mesh_triangles(gltf: dict, index: int) -> int:
    accessors = gltf.get("accessors", [])
    total = 0
    for prim in gltf["meshes"][index].get("primitives", []):
        if prim.get("mode", 4) != 4:
            continue
        if "indices" in prim:
            total += accessors[prim["indices"]]["count"] // 3
        elif "POSITION" in prim.get("attributes", {}):
            total += accessors[prim["attributes"]["POSITION"]]["count"] // 3
    return total


def heaviest_meshes(gltf: dict, names: list[str], top: int) -> list[tuple[int, int, int, str]]:
    """Rank meshes by triangles DRAWN = triangles per copy x number of copies (nodes using it).
    Returns (drawn, per_copy, copies, example_node_name), heaviest first."""
    users: dict[int, list[str]] = {}
    for i, node in enumerate(gltf.get("nodes", [])):
        if "mesh" in node:
            users.setdefault(node["mesh"], []).append(names[i])
    rows = []
    for mesh_index, node_names in users.items():
        per_copy = mesh_triangles(gltf, mesh_index)
        rows.append((per_copy * len(node_names), per_copy, len(node_names), node_names[0]))
    rows.sort(reverse=True)
    return rows[:top]


def image_sizes(gltf: dict) -> list[tuple[str, float]]:
    """(mime type, size in MB) for every image embedded in the .glb."""
    views = gltf.get("bufferViews", [])
    out = []
    for img in gltf.get("images", []):
        if "bufferView" in img:
            out.append((img.get("mimeType", "?"), views[img["bufferView"]]["byteLength"] / 1e6))
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Inspect a campus .glb")
    parser.add_argument("glb", type=Path)
    parser.add_argument("--db-names", nargs="*", default=None,
                        help="spline_object_name values from MySQL, to cross-check")
    parser.add_argument("--top", type=int, default=10,
                        help="how many of the heaviest meshes to list (default 10)")
    args = parser.parse_args()

    gltf = read_glb_json(args.glb)
    size_mb = args.glb.stat().st_size / 1e6
    nodes = gltf.get("nodes", [])
    names = [n.get("name", "") for n in nodes]

    print(f"File size        : {size_mb:.1f} MB", "  <-- big! see the guide's 'shrinking' section" if size_mb > 15 else "")
    print(f"Nodes / meshes   : {len(nodes)} / {len(gltf.get('meshes', []))}")
    print(f"Materials        : {len(gltf.get('materials', []))}")
    print(f"Textures / images: {len(gltf.get('textures', []))} / {len(gltf.get('images', []))}")
    print(f"Triangles (unique): {count_triangles(gltf):,}")
    print(f"Triangles (drawn) : {instanced_triangles(gltf):,}")
    print("Draco compressed : ", "yes" if "KHR_draco_mesh_compression" in gltf.get("extensionsUsed", []) else "no")

    # Where do the megabytes go?
    images = image_sizes(gltf)
    image_mb = sum(mb for _, mb in images)
    print(f"Size breakdown   : images {image_mb:.1f} MB, geometry & the rest {max(size_mb - image_mb, 0):.1f} MB")
    for mime, mb in images:
        print(f"   image: {mime}, {mb:.1f} MB", "<-- try JPEG + 2048 px" if mb > 3 else "")

    if args.top > 0 and gltf.get("meshes"):
        print(f"\nHeaviest meshes (triangles drawn = per copy x copies), top {args.top}:")
        for drawn, per_copy, copies, name in heaviest_meshes(gltf, names, args.top):
            print(f"   {drawn:>9,}  = {per_copy:>7,} x {copies:<4} {name}")
        print("   Decimate/delete the top ones first: that is where the biggest wins are.")

    # Top-level building nodes only (children like building_it_1 are parts of a building).
    parents = {child: i for i, n in enumerate(nodes) for child in n.get("children", [])}

    def has_building_ancestor(i: int) -> bool:
        while i in parents:
            i = parents[i]
            if names[i].startswith(PREFIX):
                return True
        return False

    buildings = [names[i] for i in range(len(nodes)) if names[i].startswith(PREFIX) and not has_building_ancestor(i)]
    print(f"\nClickable buildings ({len(buildings)}):")
    for name in sorted(buildings):
        print("  ", name)
    if not buildings:
        print(f"   NONE. Rename objects in Blender to start with '{PREFIX}' (e.g. {PREFIX}it).")

    bad = [n for n in buildings if not re.fullmatch(r"building_[a-z0-9_]+", n)]
    if bad:
        print("\nNames to fix (use only lowercase letters, digits, underscores):")
        for n in bad:
            print("  ", n)

    dupes = sorted({n for n in buildings if buildings.count(n) > 1})
    if dupes:
        print("\nDuplicate building names (each must be unique):", ", ".join(dupes))

    if args.db_names is not None:
        db = set(args.db_names)
        model = set(buildings)
        missing_in_model = sorted(db - model)
        missing_in_db = sorted(model - db)
        print("\nIn the database but NOT in the 3D model:", missing_in_model or "none")
        print("In the 3D model but NOT in the database :", missing_in_db or "none")
        # Typos are the usual cause: suggest the closest name on the other side.
        for name in missing_in_model:
            close = difflib.get_close_matches(name, missing_in_db, n=1, cutoff=0.8)
            if close:
                print(f"   possible typo: database has '{name}', model has '{close[0]}'")


if __name__ == "__main__":
    main()
