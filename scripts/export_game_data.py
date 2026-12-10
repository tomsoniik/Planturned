"""
Eksport danych z lokalnej instalacji Unturned do planera baz (plan 2D).

Wymaga: Python 3.10+, `pip install UnityPy numpy pillow`
Uruchomienie: npm run export:game   (albo: python scripts/export_game_data.py [ścieżka do Unturned])

Tworzy (pliki z gry, tylko do użytku lokalnego, są w .gitignore):
  public/game/props.json           rekwizyty z src/lib/propCatalog.ts: kategoria, HP, przepis, wymiary i kolor
  public/game/resources.json       nazwy surowców z przepisów (zakładka Materiały)
  public/game/explosives.json      obrażenia ładunków (kalkulator raidu)
  public/unturned/items/<id>.png   ikony (UnturnedImages albo folder z ikonami z gry)

Same rekwizyty:          python scripts/export_game_data.py --props
Same przepisy i surowce: python scripts/export_game_data.py --recipes
Same ikony (sprawdzenie, kopia): python scripts/export_game_data.py --icons [--icons-dir=<folder z PNG z gry>]
  (kończy się błędem, gdy jakiś przedmiot nie ma ikony z gry; docs/icons.md)
"""

import io
import json
import os
import re
import sys
import urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
ICON_CDN = "https://cdn.jsdelivr.net/gh/SilKsPlugins/UnturnedImages@images/vanilla/items/{}.png"


# ---------------------------------------------------------------- instalacja

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
FLAGS = {a for a in sys.argv[1:] if a.startswith("--")}


def find_unturned():
    if ARGS:
        return ARGS[0]
    if os.environ.get("UNTURNED_PATH"):
        return os.environ["UNTURNED_PATH"]
    candidates = [r"C:\Program Files (x86)\Steam", r"C:\Program Files\Steam"]
    for steam in list(candidates):
        vdf = os.path.join(steam, "steamapps", "libraryfolders.vdf")
        if os.path.exists(vdf):
            candidates += [p.replace("\\\\", "\\") for p in re.findall(r'"path"\s+"([^"]+)"', open(vdf, encoding="utf-8").read())]
    for lib in candidates:
        p = os.path.join(lib, "steamapps", "common", "Unturned")
        if os.path.exists(os.path.join(p, "Bundles", "core.masterbundle")):
            return p
    sys.exit("Nie znaleziono Unturned. Podaj ścieżkę: python scripts/export_game_data.py <folder Unturned>")


def read_text(path):
    with open(path, encoding="utf-8-sig", errors="replace") as f:
        return f.read()


# ---------------------------------------------------------------- metadane .dat

def scan_assets(bundles):
    """Lista struktur i klap (barykady Build Hatch): ID i nazwa, do sprawdzenia ikon."""
    guid_item = {}
    found = []
    for root, _, files in os.walk(os.path.join(bundles, "Items")):
        for fn in files:
            if not fn.endswith(".dat") or fn == "English.dat":
                continue
            text = read_text(os.path.join(root, fn))
            eng = os.path.join(root, "English.dat")
            name = None
            if os.path.exists(eng):
                m = re.search(r"^Name\s+(.+)$", read_text(eng), re.M)
                name = m.group(1).strip() if m else None
            g = re.search(r"^GUID\s+(\w+)", text, re.M)
            item_id = re.search(r"^ID\s+(\d+)", text, re.M)
            if g and item_id:
                guid_item[g.group(1).lower()] = {"id": int(item_id.group(1)), "name": name}
            is_structure = re.search(r"^Type\s+Structure", text, re.M)
            is_hatch = re.search(r"^Build\s+Hatch", text, re.M)
            if is_structure or is_hatch:
                found.append((root, text, name))

    out = []
    for root, text, name in found:
        item_id = int(re.search(r"^ID\s+(\d+)", text, re.M).group(1))
        construct = re.search(r"^Construct\s+(\w+)", text, re.M)
        health = re.search(r"^Health\s+(\d+)", text, re.M)
        armor = re.search(r"^Armor_Tier\s+(\w+)", text, re.M)
        out.append({
            "id": item_id,
            "name": name,
            "folder": os.path.basename(root).lower(),
            "kind": "structure" if construct else "barricade",
            "construct": construct.group(1) if construct else "Hatch",
            "health": int(health.group(1)) if health else None,
            "recipe": parse_recipe(text, guid_item),
            # Armor_Tier z pliku (High/Low); brak = gra wybiera po nazwie (kalkulator raidu, src/lib/raid.ts)
            "armor": armor.group(1).lower() if armor else None,
        })
    return sorted(out, key=lambda s: s["id"]), guid_item


def parse_inputs(body):
    """
    Blok InputItems blueprintu: pojedynczy napis "guid x N", lista napisów albo obiekty { ID, Amount, Delete }.
    Narzędzia (Delete false, np. palnik) nie zużywają się, więc nie są kosztem.
    """
    at = body.find("InputItems")
    if at < 0:
        return []
    rest = body[at + len("InputItems"):].lstrip(" \t")
    if rest.startswith('"') or rest[:1].isdigit():
        # jeden składnik w tej samej linii: "guid x N" albo stara składnia z numerem: 68 x 2
        block = rest.split("\n", 1)[0]
    else:
        start = rest.find("[")
        if start < 0:
            return []
        depth, end = 0, len(rest)
        for i in range(start, len(rest)):
            if rest[i] == "[":
                depth += 1
            elif rest[i] == "]":
                depth -= 1
                if depth == 0:
                    end = i
                    break
        block = rest[start + 1:end]
    out = []
    # obiekty { ID "guid" Amount N Delete false }
    for obj in re.findall(r"\{(.*?)\}", block, re.S):
        g = re.search(r'ID\s+"([0-9a-f]{32})"', obj)
        if not g or re.search(r"Delete\s+false", obj):
            continue
        n = re.search(r"Amount\s+(\d+)", obj)
        out.append((g.group(1), int(n.group(1)) if n else 1))
    # napisy "guid" albo "guid x N" poza obiektami
    plain = re.sub(r"\{.*?\}", "", block, flags=re.S)
    for g, n in re.findall(r'"([0-9a-f]{32})(?:\s*x\s*(\d+))?"', plain):
        out.append((g, int(n or 1)))
    # stara składnia z numerem przedmiotu zamiast GUID-a (np. szyby: InputItems 68 x 2)
    for i, n in re.findall(r"(?:^|\s)(\d+)(?:\s*x\s*(\d+))?(?=\s|$)", re.sub(r'"[^"]*"', " ", plain)):
        out.append((i, int(n or 1)))
    return out


def parse_recipe(text, guid_item):
    """
    Pierwszy blueprint, który robi ten przedmiot (OutputItems this): składniki [{id, name, amount}] i liczba sztuk.
    Nowy format (InputItems z GUID-ami) albo stary (Blueprint_0_Supply_N_ID / _Amount).
    """
    m = re.search(r"Blueprints\s*\[\s*\{(.*?)\n\t\}", text, re.S)
    if m:
        body = m.group(1)
        inputs = []
        by_id = {v["id"]: v for v in guid_item.values()}
        for g, n in parse_inputs(body):
            item = by_id.get(int(g), {"id": int(g), "name": None}) if g.isdigit() else guid_item.get(g.lower(), {"id": None, "name": g})
            inputs.append({"id": item["id"], "name": item["name"], "amount": n})
        out = re.search(r'OutputItems\s+"this x (\d+)"', body)
        return {"inputs": inputs, "yields": int(out.group(1)) if out else 1}
    supplies = re.findall(r"^Blueprint_0_Supply_(\d+)_ID\s+(\d+)", text, re.M)
    if not supplies:
        return None
    by_id = {v["id"]: v for v in guid_item.values()}
    inputs = []
    for n, item_id in supplies:
        amount = re.search(rf"^Blueprint_0_Supply_{n}_Amount\s+(\d+)", text, re.M)
        item = by_id.get(int(item_id), {"id": int(item_id), "name": None})
        inputs.append({"id": item["id"], "name": item["name"], "amount": int(amount.group(1)) if amount else 1})
    product = re.search(r"^Blueprint_0_Products\s+(\d+)", text, re.M)
    return {"inputs": inputs, "yields": int(product.group(1)) if product else 1}


# ---------------------------------------------------------------- wymiary modeli (rekwizyty)

def quat_to_matrix(q):
    x, y, z, w = q.x, q.y, q.z, q.w
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def components(go):
    """(typ, obiekt, path_id) wszystkich komponentów GameObjectu."""
    out = []
    for comp in go.m_Components:
        ptr = comp.component if hasattr(comp, "component") else comp
        try:
            obj = ptr.read()
        except Exception:
            continue
        out.append((obj.object_reader.type.name, obj, ptr.path_id))
    return out


def component(go, type_name):
    for t, obj, _ in components(go):
        if t == type_name:
            return obj
    return None


def mesh_arrays(mesh):
    """
    Wierzchołki, UV, trójkąty i numer submesha każdego trójkąta z eksportu OBJ.
    UnityPy odbija X i odwraca kolejność trójkątów; wracamy do układu Unity.
    """
    verts, uvs, faces, groups = [], [], [], []
    sub = 0
    for line in mesh.export().splitlines():
        if line.startswith("v "):
            verts.append([float(v) for v in line.split()[1:4]])
        elif line.startswith("vt "):
            uvs.append([float(v) for v in line.split()[1:3]])
        elif line.startswith("g "):
            tail = line.split("_")[-1]
            sub = int(tail) if tail.isdigit() and line.count("_") >= 2 else sub
        elif line.startswith("f "):
            idx = [int(p.split("/")[0]) - 1 for p in line.split()[1:]]
            for k in range(1, len(idx) - 1):
                faces.append([idx[0], idx[k], idx[k + 1]])
                groups.append(sub)
    v = np.array(verts) * np.array([-1, 1, 1])
    f = np.array(faces)[:, ::-1] if faces else np.zeros((0, 3), int)
    uv = np.array(uvs) if len(uvs) == len(verts) else None
    return v, uv, f, groups


def material_palettes(renderer):
    """Tekstura główna (z tintem _Color) każdego materiału renderera jako tablica RGB."""
    out = []
    if renderer is None:
        return out
    for ptr in renderer.m_Materials:
        try:
            mat = ptr.read()
        except Exception:
            out.append(None)
            continue
        tint = dict(mat.m_SavedProperties.m_Colors).get("_Color")
        tint = np.array([tint.r, tint.g, tint.b]) if tint is not None else np.ones(3)
        img = None
        for key, env in mat.m_SavedProperties.m_TexEnvs:
            if key == "_MainTex" and env.m_Texture.path_id:
                img = np.array(env.m_Texture.read().image.convert("RGB"), float)
        out.append((img, tint))
    return out


def vertex_colors(v, uv, f, groups, palettes):
    """
    Kolor każdego wierzchołka: piksel palety materiału wskazany przez UV (filtr najbliższy),
    dokładnie tak, jak gra rysuje struktury (tekstury 2x2 z paletą kolorów).
    """
    colors = np.full((len(v), 3), 160.0)
    for tri, g in zip(f, groups):
        pal = palettes[g] if g < len(palettes) else (palettes[0] if palettes else None)
        if not pal:
            continue
        img, tint = pal
        for vi in tri:
            if img is None or uv is None:
                colors[vi] = 255 * tint
                continue
            h, w = img.shape[:2]
            x = min(w - 1, max(0, int(uv[vi][0] % 1.0 * w)))
            y = min(h - 1, max(0, int((1 - uv[vi][1] % 1.0) * h)))
            colors[vi] = img[y, x] * tint
    return np.clip(colors, 0, 255)


def lod0_renderers(go):
    """path_id rendererów z pierwszego poziomu LOD (pozostałe poziomy pomijamy)."""
    lod = component(go, "LODGroup")
    if lod is None or not lod.m_LODs:
        return None
    return {r.renderer.path_id for r in lod.m_LODs[0].renderers}


def collect_meshes(go, parent=np.eye(4), is_root=True, allowed=None):
    """
    Siatki LOD0 pod prefabem w układzie korzenia (bez pozycji korzenia), z kolorami wierzchołków.
    Służą tylko do wymiarów, pivotu i koloru rekwizytu na planie.
    """
    tr = component(go, "Transform")
    m = np.eye(4)
    if tr is not None:
        r = quat_to_matrix(tr.m_LocalRotation)
        s = np.diag([tr.m_LocalScale.x, tr.m_LocalScale.y, tr.m_LocalScale.z])
        m[:3, :3] = r @ s
        if not is_root:
            m[:3, 3] = [tr.m_LocalPosition.x, tr.m_LocalPosition.y, tr.m_LocalPosition.z]
    world = parent @ m
    allowed = lod0_renderers(go) or allowed
    comps = components(go)
    mesh_ptr, renderer, renderer_id = None, None, None
    for t, obj, pid in comps:
        if t == "MeshFilter" and obj.m_Mesh.path_id:
            mesh_ptr = obj.m_Mesh
        elif t == "MeshRenderer":
            renderer, renderer_id = obj, pid
        elif t == "SkinnedMeshRenderer" and obj.m_Mesh.path_id:
            mesh_ptr, renderer, renderer_id = obj.m_Mesh, obj, pid
    parts = []
    if mesh_ptr is not None and (allowed is None or renderer_id in allowed):
        v, uv, f, groups = mesh_arrays(mesh_ptr.read())
        colors = vertex_colors(v, uv, f, groups, material_palettes(renderer))
        v = (world[:3, :3] @ v.T).T + world[:3, 3]
        parts.append((v, f, colors))
    if tr is not None:
        for child in tr.m_Children:
            parts += collect_meshes(child.read().m_GameObject.read(), world, False, allowed)
    return parts


def to_three(v):
    """Unity (lewoskrętny, Y w górę) -> układ planu (prawoskrętny): odbicie Z."""
    return v * np.array([1, 1, -1])


# ---------------------------------------------------------------- ikony

# Te same ikony z repozytorium na GitHubie: CDN potrafi chwilowo zwrócić błąd, wtedy drugie źródło
ICON_RAW = "https://raw.githubusercontent.com/SilKsPlugins/UnturnedImages/images/vanilla/items/{}.png"


def fetch_icon(item_id):
    """Ikona z gry (UnturnedImages: render ItemTool z gry). 404 = brak w zbiorze, inne błędy: ponowna próba."""
    for url in (ICON_CDN, ICON_RAW):
        for _ in range(3):
            try:
                with urllib.request.urlopen(url.format(item_id), timeout=20) as r:
                    return Image.open(io.BytesIO(r.read())).convert("RGBA")
            except urllib.error.HTTPError as e:
                if e.code in (403, 404):
                    break
            except Exception:
                pass
    return None


# Ikony materiałów w przyborniku: kłody, blacha, cegły (ID przedmiotów z Bundles/Items/Supplies)
MATERIAL_ICONS = {"maple": 39, "birch": 37, "pine": 41, "metal": 68, "brick": 74}


def export_material_icons():
    out_dir = os.path.join(PUBLIC, "unturned", "items")
    os.makedirs(out_dir, exist_ok=True)
    for item_id in MATERIAL_ICONS.values():
        path = os.path.join(out_dir, f"{item_id}.png")
        if not os.path.exists(path):
            img = fetch_icon(item_id)
            if img is not None:
                img.save(path)


def export_icons(structures):
    export_material_icons()
    out_dir = os.path.join(PUBLIC, "unturned", "items")
    os.makedirs(out_dir, exist_ok=True)
    by_folder = {s["folder"]: s for s in structures}
    for s in structures:
        path = os.path.join(out_dir, f"{s['id']}.png")
        if os.path.exists(path):
            continue
        img = fetch_icon(s["id"])
        if img is None:
            # bez ikon robionych przez nas: brak zgłasza check_icons na końcu eksportu
            continue
        img.thumbnail((256, 256), Image.LANCZOS)
        img.save(path, optimize=True)


# ---------------------------------------------------------------- rekwizyty (barykady)

# Kategorie rekwizytów: najpierw po nazwie (Barricade i Freeform mieszają ściany, meble i dekoracje), potem po typie Build.
PROP_NAME_RULES = [
    ("walls", r"Barricade$|Doorframe|Garageframe|Sandbag|Tanktrap|Plate|Frame|Siding|Pipe|Glass|Netting"),
    ("furniture", r"Couch|Table|Chair|Umbrella|Christmas|Ice Castle|Stacked|Dye Vat|Spinning Wheel|Loom"),
    ("farming", r"Planter|^Plot$"),
]
PROP_BUILD_CATEGORY = {
    "Door": "doors", "Gate": "doors", "Shutter": "doors", "Ladder": "doors",
    "Storage": "storage", "Storage_Wall": "storage", "Library": "storage",
    "Fortification": "walls", "Glass": "walls",
    "Sign": "furniture", "Sign_Wall": "furniture", "Note": "furniture", "Clock": "furniture", "Stereo": "furniture",
    "Mannequin": "furniture", "Cage": "furniture",
    "Torch": "light", "Spot": "light", "Campfire": "light", "Oven": "light", "Generator": "light",
    "Farm": "farming", "Barrel_Rain": "farming", "Oil": "farming", "Tank": "farming", "Oxygenator": "farming",
    "Spike": "defense", "Wire": "defense", "Sentry": "defense", "Charge": "defense", "Beacon": "defense",
    "Claim": "defense", "Safezone": "defense",
    "Bed": "beds",
    "Vehicle": "vehicles",
}


STANDING_BUILDS = {"Door", "Gate", "Shutter", "Claim", "Mannequin"}


def keep_props():
    """ID rekwizytów z katalogu planera (src/lib/propCatalog.ts): tylko te trafiają do eksportu."""
    path = os.path.join(os.path.dirname(__file__), "..", "src", "lib", "propCatalog.ts")
    return {int(i) for i in re.findall(r"\[(\d+), '", read_text(path))}


def prop_category(name, build):
    for cat, pattern in PROP_NAME_RULES:
        if name and re.search(pattern, name):
            return cat
    return PROP_BUILD_CATEGORY.get(build, "furniture")


def scan_props(bundles):
    """
    Wszystkie przedmioty stawiane jak barykady (Useable Barricade) poza klapami, które są już strukturami.
    Każdy da się zdobyć w grze: ma przepis albo trafia się w łupach / u handlarzy NPC (sprawdzone na plikach gry).
    """
    guid_item = {}
    found = []
    for root, _, files in os.walk(os.path.join(bundles, "Items")):
        for fn in files:
            if not fn.endswith(".dat") or fn == "English.dat":
                continue
            text = read_text(os.path.join(root, fn))
            g = re.search(r"^GUID\s+(\w+)", text, re.M)
            name = None
            eng = os.path.join(root, "English.dat")
            if os.path.exists(eng):
                m = re.search(r"^Name\s+(.+)$", read_text(eng), re.M)
                name = m.group(1).strip() if m else None
            item_id = re.search(r"^ID\s+(\d+)", text, re.M)
            if g and item_id:
                guid_item[g.group(1).lower()] = {"id": int(item_id.group(1)), "name": name}
            if re.search(r"^Useable\s+Barricade", text, re.M) and not re.search(r"^Build\s+Hatch", text, re.M):
                found.append((root, text, name))
    out = []
    for root, text, name in found:
        build = re.search(r"^Build\s+(\w+)", text, re.M)
        health = re.search(r"^Health\s+(\d+)", text, re.M)
        armor = re.search(r"^Armor_Tier\s+(\w+)", text, re.M)
        build = build.group(1) if build else "Barricade"
        out.append({
            "id": int(re.search(r"^ID\s+(\d+)", text, re.M).group(1)),
            "name": name,
            "folder": os.path.basename(root).lower(),
            "build": build,
            "category": prop_category(name, build),
            "health": int(health.group(1)) if health else None,
            "recipe": parse_recipe(text, guid_item),
            # Armor_Tier z pliku (High/Low); brak = gra wybiera po nazwie (kalkulator raidu, src/lib/raid.ts)
            "armor": armor.group(1).lower() if armor else None,
        })
    return sorted(out, key=lambda s: s["id"]), guid_item


def export_props(unturned):
    """
    public/game/props.json: rekwizyty z katalogu planera z wymiarami, pivotem i kolorem wziętymi z modelu z gry
    (plan rysuje je w skali, drzwi stoją w otworze na wysokości jak w grze). Same siatki nie są zapisywane.
    """
    import UnityPy

    metas, _ = scan_props(os.path.join(unturned, "Bundles"))
    keep = keep_props()
    metas = [m for m in metas if m["id"] in keep]
    print(f"Rekwizyty: {len(metas)}. Wczytywanie core.masterbundle...")
    env = UnityPy.load(os.path.join(unturned, "Bundles", "core.masterbundle"))
    container = env.container
    index = []
    for meta in metas:
        key = f"assets/coremasterbundle/items/barricades/{meta['folder']}/barricade.prefab"
        entry = {k: meta[k] for k in ("id", "name", "build", "category", "health", "recipe", "armor")}
        parts = collect_meshes(container[key].read()) if key in container else []
        if parts:
            v = to_three(np.vstack([p[0] for p in parts]))
            c = np.vstack([p[2] for p in parts])
            # Drzwi, bramy, okiennice, flaga claimu i manekiny są w prefabie w pozie szkieletu (leżą, "góra" to -Z):
            # stawiamy je obrotem o 90° wokół X. Kierunek sprawdzony na geometrii: płat flagi i ramiona manekina są po -Z.
            if meta["build"] in STANDING_BUILDS and np.ptp(v[:, 1]) < np.ptp(v[:, 2]):
                v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1)
            # Drzwi, bramy, okiennice: gra stawia pivot prefabu w slocie otworu (Door, Gate, Slot), więc zapisujemy,
            # jak wysoko nad spodem modelu był pivot (np. drzwi 1,4 m, drzwi podwójne 1,85 m)
            if meta["build"] in ("Door", "Gate", "Shutter", "Glass"):
                entry["pivot"] = round(float(-v[:, 1].min()), 3)
            v[:, 0] -= (v[:, 0].max() + v[:, 0].min()) / 2
            v[:, 2] -= (v[:, 2].max() + v[:, 2].min()) / 2
            v[:, 1] -= v[:, 1].min()
            keys, counts = np.unique(np.round(c).astype(int), axis=0, return_counts=True)
            entry["color"] = "#%02x%02x%02x" % tuple(keys[counts.argmax()])
            entry["bounds"] = [[round(float(a), 3) for a in v.min(0)], [round(float(a), 3) for a in v.max(0)]]
        index.append(entry)
        status = "wymiary" if "bounds" in entry else "BRAK MODELU"
        print(f"  {meta['id']:5d} {str(meta['name']):<34} {meta['build']:<13} {meta['category']:<10} {status}")
    os.makedirs(os.path.join(PUBLIC, "game"), exist_ok=True)
    with open(os.path.join(PUBLIC, "game", "props.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    icons = os.path.join(PUBLIC, "unturned", "items")
    os.makedirs(icons, exist_ok=True)
    missing = 0
    for entry in index:
        path = os.path.join(icons, f"{entry['id']}.png")
        if os.path.exists(path):
            continue
        img = fetch_icon(entry["id"])
        if img is None:
            missing += 1
            continue
        img.save(path)
    print(f"Rekwizyty z wymiarami: {sum('bounds' in e for e in index)}/{len(index)}, bez ikony: {missing}")

# Ładunki do kalkulatora raidu (src/lib/raid.ts): Structure_Damage i Barricade_Damage z plików .dat.
# 519 to wyrzutnia rakiet: obrażenia jednej rakiety są zapisane na broni.
EXPLOSIVES = [1393, 1241, 519, 1100, 254]


def export_explosives(bundles):
    found = {}
    for root, _, files in os.walk(os.path.join(bundles, "Items")):
        for fn in files:
            if not fn.endswith(".dat") or fn == "English.dat":
                continue
            text = read_text(os.path.join(root, fn))
            item_id = re.search(r"^ID\s+(\d+)", text, re.M)
            if not item_id or int(item_id.group(1)) not in EXPLOSIVES:
                continue
            sd = re.search(r"^Structure_Damage\s+([\d.]+)", text, re.M)
            bd = re.search(r"^Barricade_Damage\s+([\d.]+)", text, re.M)
            found[int(item_id.group(1))] = {
                "structure": float(sd.group(1)) if sd else 0,
                "barricade": float(bd.group(1)) if bd else 0,
            }
    out = [{"id": i, **found[i]} for i in EXPLOSIVES if i in found]
    with open(os.path.join(PUBLIC, "game", "explosives.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print(f"Ładunki: {len(out)}/{len(EXPLOSIVES)}")


# Surowce do budowy (okno Materiały): ID przedmiotów z przepisów struktur w src/lib/builder.ts.
STRUCTURE_RESOURCES = [39, 37, 41, 61, 62, 63, 67, 68, 74]


def export_recipes(unturned):
    """
    Same przepisy, bez modeli (szybko): uzupełnia recipe w public/game/props.json i zapisuje
    public/game/resources.json {id: nazwa} dla wszystkich składników, z ikonami w public/unturned/items.
    """
    metas, guid_item = scan_props(os.path.join(unturned, "Bundles"))
    path = os.path.join(PUBLIC, "game", "props.json")
    index = json.load(open(path, encoding="utf-8"))
    recipes = {m["id"]: m["recipe"] for m in metas}
    armor = {m["id"]: m["armor"] for m in metas}
    for entry in index:
        entry["recipe"] = recipes.get(entry["id"])
        entry["armor"] = armor.get(entry["id"])
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    names = {v["id"]: v["name"] for v in guid_item.values()}
    used = set(STRUCTURE_RESOURCES)
    for r in recipes.values():
        for i in (r or {}).get("inputs", []):
            if i["id"] is not None:
                used.add(i["id"])
    resources = {str(i): names.get(i) for i in sorted(used)}
    with open(os.path.join(PUBLIC, "game", "resources.json"), "w", encoding="utf-8") as fh:
        json.dump(resources, fh, ensure_ascii=False, separators=(",", ":"))
    icons = os.path.join(PUBLIC, "unturned", "items")
    os.makedirs(icons, exist_ok=True)
    missing = []
    for i in sorted(used):
        p = os.path.join(icons, f"{i}.png")
        if os.path.exists(p):
            continue
        img = fetch_icon(i)
        if img is None:
            missing.append(i)
            continue
        img.save(p)
    print(f"Przepisy: {sum(1 for r in recipes.values() if r)}/{len(recipes)}, surowce: {len(used)}, bez ikony: {missing}")
    export_explosives(os.path.join(unturned, "Bundles"))
    for i in EXPLOSIVES:
        p = os.path.join(icons, f"{i}.png")
        if not os.path.exists(p):
            img = fetch_icon(i)
            if img is not None:
                img.save(p)


# Ikony: każdy przedmiot musi mieć ikonę z gry (render ItemTool.getIcon), bez wyjątków i bez własnych.
# Źródła: zbiór UnturnedImages (fetch_icon), a dla nowszych przedmiotów folder z PNG wygenerowanymi w grze
# (<id>.png), podany zmienną UNTURNED_ICONS albo opcją --icons-dir=<folder>. Instrukcja: docs/icons.md.
STRUCTURE_EXTRA_ICONS = [288, 276]  # łóżko (Black Bedroll) i narzędzie wyburzania w przyborniku


def all_item_ids():
    ids = {}
    try:
        structures, _ = scan_assets(os.path.join(find_unturned(), "Bundles"))
    except SystemExit:
        structures = []
    for s in structures:
        ids[s["id"]] = f"struktura: {s['name']}"
    full = os.path.join(PUBLIC, "game", "props.json")
    if os.path.exists(full):
        for e in json.load(open(full, encoding="utf-8")):
            if e.get("bounds") and e.get("name"):
                ids[e["id"]] = f"rekwizyt: {e.get('name')}"
    res = os.path.join(PUBLIC, "game", "resources.json")
    if os.path.exists(res):
        for k, v in json.load(open(res, encoding="utf-8")).items():
            ids.setdefault(int(k), f"surowiec: {v}")
    for i in EXPLOSIVES + STRUCTURE_EXTRA_ICONS + list(MATERIAL_ICONS.values()):
        ids.setdefault(i, "przybornik")
    return ids


def check_icons():
    """Kopiuje ikony z folderu wygenerowanego w grze, dociąga brakujące z UnturnedImages i kończy błędem, gdy czegoś brak."""

    out_dir = os.path.join(PUBLIC, "unturned", "items")
    os.makedirs(out_dir, exist_ok=True)
    src = os.environ.get("UNTURNED_ICONS") or next((f.split("=", 1)[1] for f in FLAGS if f.startswith("--icons-dir=")), None)
    if src:
        sources = [src]
    else:
        # domyślnie foldery, do których zapisuje gra: Workshop > Item Icon / All Item Icons (Extras/Icons)
        # i moduł UnturnedImagesGenerator w trybie "Item: icon", "Name: ID" (Extras/UnturnedImagesGenerator/Items/Official)
        try:
            game = find_unturned()
            sources = [os.path.join(game, "Extras", "Icons"), os.path.join(game, "Extras", "UnturnedImagesGenerator", "Items", "Official")]
        except SystemExit:
            sources = []
    ids = all_item_ids()
    copied = 0
    # gra zapisuje <nazwa>_<id>.png (np. Floor_Brick_1979.png), generator i ręczne zbiory <id>.png
    found = {}
    for folder in sources:
        if not os.path.isdir(folder):
            continue
        for fn in os.listdir(folder):
            m = re.match(r"^(?:.*_)?(\d+)\.png$", fn, re.I)
            if m:
                found.setdefault(int(m.group(1)), os.path.join(folder, fn))
    if found:
        for i in ids:
            if i in found:
                # narzędzie gry zapisuje 1024 px; zmniejszamy do rozmiaru reszty ikon
                img = Image.open(found[i]).convert("RGBA")
                img.thumbnail((256, 256), Image.LANCZOS)
                img.save(os.path.join(out_dir, f"{i}.png"), optimize=True)
                copied += 1
    missing = []
    for i, label in sorted(ids.items()):
        path = os.path.join(out_dir, f"{i}.png")
        if os.path.exists(path):
            continue
        img = fetch_icon(i)
        if img is None:
            missing.append((i, label))
            continue
        img.thumbnail((256, 256), Image.LANCZOS)
        img.save(path, optimize=True)
    print(f"Ikony: {len(ids)} przedmiotów, z folderu gry: {copied}, brak: {len(missing)}")
    if missing:
        for i, label in missing:
            print(f"  BRAK IKONY {i:5d} {label}")
        sys.exit("Nie wszystkie przedmioty mają ikonę z gry (docs/icons.md).")


# ----------------------------------------------------------------

def main():
    unturned = find_unturned()
    print(f"Unturned: {unturned}")
    if "--props" in FLAGS:
        print("Tylko rekwizyty (barykady)...")
        export_props(unturned)
        print("Gotowe.")
        return
    if "--recipes" in FLAGS:
        print("Tylko przepisy i surowce...")
        export_recipes(unturned)
        print("Gotowe.")
        return
    if "--icons" in FLAGS:
        print("Tylko ikony...")
        check_icons()
        print("Gotowe.")
        return
    structures, _ = scan_assets(os.path.join(unturned, "Bundles"))
    print(f"Struktury i klapy: {len(structures)}")
    print("Ikony...")
    export_icons(structures)
    print("Rekwizyty...")
    export_props(unturned)
    export_recipes(unturned)
    check_icons()
    print("Gotowe.")


if __name__ == "__main__":
    main()
