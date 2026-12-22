"""Generate the Tally app icon (warm ember tile + cream check)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)

S = 1024  # supersampled canvas


def lerp(a, b, t):
    return int(round(a + (b - a) * t))


def make_icon() -> Image.Image:
    # Diagonal three-stop gradient: apricot -> ember -> coral
    top = (255, 196, 124)
    mid = (255, 148, 96)
    bot = (244, 102, 91)
    grad = Image.new("RGB", (S, S))
    px = grad.load()
    for y in range(S):
        for x in range(S):
            t = (x / S * 0.42 + y / S * 0.58)
            if t < 0.55:
                u = t / 0.55
                c = tuple(lerp(top[i], mid[i], u) for i in range(3))
            else:
                u = (t - 0.55) / 0.45
                c = tuple(lerp(mid[i], bot[i], u) for i in range(3))
            px[x, y] = c

    # Soft glow in the upper-left for a glassy highlight
    glow = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-260, -340, 720, 500), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(130))
    white = Image.new("RGB", (S, S), (255, 244, 226))
    grad = Image.composite(white, grad, glow.point(lambda v: int(v * 0.55)))

    # Rounded square mask
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    radius = 232
    md.rounded_rectangle((24, 24, S - 24, S - 24), radius=radius, fill=255)

    icon = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    icon.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(icon)

    # Inner hairline highlight
    d.rounded_rectangle((46, 46, S - 46, S - 46), radius=radius - 22,
                        outline=(255, 255, 255, 54), width=10)

    # Check mark with rounded caps
    pts = [(296, 540), (452, 696), (742, 366)]
    w = 96
    col = (255, 249, 236, 255)
    # soft shadow under the check
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sp = [(x, y + 16) for x, y in pts]
    sd.line(sp, fill=(107, 35, 20, 110), width=w, joint="curve")
    for x, y in sp:
        sd.ellipse((x - w // 2, y - w // 2, x + w // 2, y + w // 2), fill=(107, 35, 20, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    icon = Image.alpha_composite(icon, shadow)
    d = ImageDraw.Draw(icon)

    d.line(pts, fill=col, width=w, joint="curve")
    r = w // 2
    for x, y in pts:
        d.ellipse((x - r, y - r, x + r, y + r), fill=col)

    # Re-clip to the rounded tile (shadow stays inside)
    clipped = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    clipped.paste(icon, (0, 0), mask)
    return clipped


def main():
    master = make_icon()
    master.save(ASSETS / "icon.png")

    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    frames = []
    for s in sizes:
        frames.append(master.resize((s, s), Image.LANCZOS))
    frames[-1].save(ASSETS / "icon.ico", format="ICO", sizes=[(s, s) for s in sizes],
                    append_images=frames[:-1])
    master.resize((256, 256), Image.LANCZOS).save(ASSETS / "icon-256.png")
    print("icons written to", ASSETS)


if __name__ == "__main__":
    main()
