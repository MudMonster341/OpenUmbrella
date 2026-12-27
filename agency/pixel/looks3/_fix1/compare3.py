"""compare3.py - key stills, 1:1 crops (face, a shadow area), face sheets and compare.png (L2, L3 from look test 2 beside M1, M2, M3).
Reads agency/workspace/looks3/_M{1,2,3}_f{frame}_full.png (written by the runs) and M{1,2,3}_checks.json (face centre per frame)."""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import outio3 as O

OUT = O.OUT
L2 = O.ROOT / "agency" / "workspace" / "looks2"
SC = {"M1": 4, "M2": 6, "M3": 4}
LAB = {"L2": "L2 (look test 2)  2D 180x320 (6x)", "L3": "L3 (look test 2)  3D 216x384 (5x)", "M1": "M1  2D 270x480 (4x)", "M2": "M2  2D 180x320 (6x)", "M3": "M3  3D 270x480 (4x)"}
SHADOW_C = {"M1": (470, 1400), "M2": (470, 1400), "M3": (470, 1400)}


def face_centres(name):
    d = json.loads((OUT / f"{name}_checks.json").read_text())
    return {r["f"]: (r["cx"], r["cy"]) for r in d["face"]}


def crop(im, cx, cy, w, h):
    x0 = int(min(max(cx - w // 2, 0), im.width - w)); y0 = int(min(max(cy - h // 2, 0), im.height - h))
    return im.crop((x0, y0, x0 + w, y0 + h))


def main():
    for name in ("M2", "M3"):
        sc = SC[name]
        fc = face_centres(name)
        land = Image.open(OUT / f"_{name}_f{O.LAND_F}_full.png").convert("RGB")
        look = Image.open(OUT / f"_{name}_f{O.LOOK_F}_full.png").convert("RGB")
        land.save(OUT / f"{name}_key_landing.png"); look.save(OUT / f"{name}_key_look.png")
        cx, cy = fc[O.LOOK_F]
        crop(look, cx * sc, (cy + 4) * sc, 360, 360).save(OUT / f"{name}_crop_face.png")
        crop(land, *SHADOW_C[name], 360, 360).save(OUT / f"{name}_crop_shadow.png")
        # face sheet: every expression at 1:1 (each art pixel = sc x sc output pixels)
        tw, th = 320, 220
        tiles = []
        for lab, f in O.SHEET:
            im = Image.open(OUT / f"_{name}_f{f}_full.png").convert("RGB")
            cx, cy = fc[f]
            t = crop(im, cx * sc, (cy + 3) * sc, tw, th)
            tiles.append((f"{lab}  (f{f})", t))
        cols = 4
        rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * (tw + 8) + 8, rows * (th + 26) + 8), (24, 24, 32))
        d = ImageDraw.Draw(sheet)
        for i, (lab, t) in enumerate(tiles):
            x = 8 + (i % cols) * (tw + 8); y = 8 + (i // cols) * (th + 26)
            d.text((x, y + 2), lab, fill=(255, 255, 255)); sheet.paste(t, (x, y + 16))
        sheet.save(OUT / f"{name}_face_sheet.png")
    # compare.png: landing frame; compare_look.png: the look to the camera
    for kind, srcs in (("compare", {"L2": L2 / "L2_key.png", "L3": L2 / "L3_key.png", **{n: OUT / f"{n}_key_landing.png" for n in ("M2", "M3")}}),
                       ("compare_look", {"L2": L2 / "L2_face_full.png", "L3": L2 / "L3_face_full.png", **{n: OUT / f"{n}_key_look.png" for n in ("M2", "M3")}})):
        Hh = 900
        tiles = []
        for k in ("L2", "L3", "M2", "M3"):
            im = Image.open(srcs[k]).convert("RGB")
            tiles.append((k, im.resize((int(im.width * Hh / im.height), Hh), Image.LANCZOS)))
        pad, top = 12, 36
        sheet = Image.new("RGB", (sum(t.width for _, t in tiles) + pad * 6, Hh + top + pad), (24, 24, 32))
        d = ImageDraw.Draw(sheet)
        x = pad
        for k, t in tiles:
            sheet.paste(t, (x, top)); d.text((x + 4, 12), LAB[k], fill=(255, 255, 255)); x += t.width + pad
        sheet.save(OUT / f"{kind}.png")
    print("ok")


if __name__ == "__main__":
    main()
