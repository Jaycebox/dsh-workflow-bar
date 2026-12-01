"""Render the storefront assets for dsh-workflow-bar.

Produces:
  assets/icon-256.png          – 256x256 raster icon mirroring icon.svg (the market
                                 only accepts raster tiles).
  assets/panel-illustration.png – a rendered depiction of the Workflow library page,
                                 used as the market screenshot. It is drawn, not
                                 captured, so it must be labelled as an illustration
                                 until a real window capture replaces it.

Run with the bundled runtime:
  <python> scripts/render-assets.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)

CJK = "C:/Windows/Fonts/msyh.ttc"
CJK_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
MONO = "C:/Windows/Fonts/consola.ttf"
MONO_BOLD = "C:/Windows/Fonts/consolab.ttf"


def font(path, size):
    return ImageFont.truetype(path, size, index=0)


def rr(draw, x, y, w, h, radius, fill):
    """Rounded rectangle by top-left corner and size."""
    draw.rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=radius, fill=fill)


# --------------------------------------------------------------------------- icon
def render_icon():
    size = 256
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    rr(draw, 0, 0, size, size, 60, (23, 35, 58))

    rail = (143, 211, 244)
    width = 13
    draw.line([(76, 68), (76, 188)], fill=rail, width=width)
    draw.line([(76, 68), (112, 68)], fill=rail, width=width)
    draw.line([(76, 128), (136, 128)], fill=rail, width=width)
    draw.line([(76, 188), (112, 188)], fill=rail, width=width)
    for cy in (68, 128, 188):
        draw.ellipse([76 - 15, cy - 15, 76 + 15, cy + 15], fill=rail)

    rr(draw, 128, 53, 61, 30, 14, (244, 248, 255))
    rr(draw, 128, 172, 61, 30, 14, (244, 248, 255))
    rr(draw, 152, 113, 53, 30, 14, (74, 140, 247))

    image.save(ASSETS / "icon-256.png")
    print("wrote assets/icon-256.png", image.size)


# ----------------------------------------------------------------------- preview
W, H = 1280, 760
SIDEBAR = 236
LIST_W = 344

BG = (248, 250, 252)
PANEL = (255, 255, 255)
SIDEBAR_BG = (243, 246, 250)
LINE = (226, 232, 240)
TEXT = (15, 23, 42)
MUTED = (100, 116, 139)
FAINT = (148, 163, 184)
ACCENT = (37, 99, 235)
ACCENT_SOFT = (232, 239, 251)
CODE_BG = (15, 27, 45)
CODE_FG = (125, 170, 226)


def render_preview():
    image = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(image)

    f_title = font(CJK_BOLD, 24)
    f_body = font(CJK, 17)
    f_small = font(CJK, 14)
    f_tiny = font(CJK, 13)
    f_mono = font(MONO, 17)
    f_mono_big = font(MONO_BOLD, 26)
    f_mono_small = font(MONO, 14)

    # Left sidebar
    draw.rectangle([0, 0, SIDEBAR, H], fill=SIDEBAR_BG)
    draw.rounded_rectangle([18, 20, 34, 36], radius=5, fill=(23, 35, 58))
    draw.text((44, 20), "DeepSeek Harness", font=f_small, fill=MUTED)
    rr(draw, 16, 56, SIDEBAR - 32, 40, 10, (226, 234, 246))
    draw.text((32, 66), "＋  新建会话", font=f_body, fill=(51, 65, 85))
    draw.text((32, 116), "会话", font=f_tiny, fill=FAINT)
    for index, label in enumerate(("会话 A", "会话 B")):
        draw.text((32, 142 + index * 34), label, font=f_small, fill=MUTED)
    # Sidebar navigation rows, with Workflow 库 selected
    nav = [("Plugins", 520), ("MCP 服务器", 566), ("Workflow 库", 612), ("Automation tasks", 658)]
    for label, y in nav:
        selected = label == "Workflow 库"
        if selected:
            rr(draw, 12, y - 8, SIDEBAR - 24, 40, 9, ACCENT_SOFT)
            rr(draw, 12, y - 8, 4, 40, 2, ACCENT)
        draw.text((36, y), label, font=f_body, fill=TEXT if selected else MUTED)
    draw.text((20, H - 42), "Settings", font=f_small, fill=MUTED)
    draw.line([(SIDEBAR, 0), (SIDEBAR, H)], fill=LINE, width=1)

    # List column
    list_x = SIDEBAR + 1
    draw.rectangle([list_x, 0, list_x + LIST_W, H], fill=PANEL)
    draw.line([(list_x + LIST_W, 0), (list_x + LIST_W, H)], fill=LINE, width=1)

    title = "Workflow 库"
    title_width = draw.textlength(title, font=f_title)
    draw.text((list_x + 24, 24), title, font=f_title, fill=TEXT)
    draw.text((list_x + 24 + title_width + 14, 34), "2 个", font=f_small, fill=FAINT)
    refresh_x = list_x + LIST_W - 24 - 50 - 8 - 50
    draw.rounded_rectangle([refresh_x, 24, refresh_x + 49, 51], radius=8, outline=LINE)
    draw.text((refresh_x + 13, 30), "刷新", font=f_tiny, fill=TEXT)
    new_x = list_x + LIST_W - 24 - 50
    rr(draw, new_x, 24, 50, 28, 8, (23, 35, 58))
    draw.text((new_x + 13, 30), "新建", font=f_tiny, fill=(255, 255, 255))

    rr(draw, list_x + 20, 72, LIST_W - 40, 34, 9, (241, 245, 249))
    draw.text((list_x + 34, 80), "过滤名称或描述", font=f_small, fill=FAINT)

    rows = (
        ("dual-engine-search", "并行调用两个子代理，双源检索后去重", False),
        ("open-bilibili", "用现有 Chrome 配置打开 bilibili 目标页", True),
    )
    y = 122
    for name, description, selected in rows:
        if selected:
            rr(draw, list_x + 12, y - 8, LIST_W - 24, 62, 10, ACCENT_SOFT)
        draw.text((list_x + 26, y), name, font=f_mono_small, fill=TEXT)
        draw.text((list_x + 26, y + 24), description, font=f_tiny, fill=MUTED)
        y += 78

    # Detail column
    detail_x = list_x + LIST_W + 1
    draw.text((detail_x + 32, 24), "open-bilibili", font=f_mono_big, fill=TEXT)
    draw.text((detail_x + 32, 64), "用现有 Chrome 配置打开 bilibili 目标页（首页/搜索/视频）。", font=f_body, fill=MUTED)
    draw.text((detail_x + 32, 96), "适用时机：", font=f_small, fill=TEXT)
    draw.text((detail_x + 108, 96), "想一键在已登录的 Chrome 里打开 bilibili 时。", font=f_small, fill=MUTED)
    draw.text((detail_x + 32, 122), "输入：", font=f_small, fill=TEXT)
    draw.text((detail_x + 80, 122), "首页、搜索关键词、BV 号或完整 URL", font=f_small, fill=MUTED)
    draw.text((detail_x + 32, 148), "更新时间：", font=f_small, fill=TEXT)
    draw.text((detail_x + 108, 148), "2026/12/2 01:28:53", font=f_small, fill=MUTED)

    draw.text((detail_x + 32, 190), "运行", font=f_tiny, fill=FAINT)
    rr(draw, detail_x + 32, 212, 420, 44, 9, (241, 245, 249))
    draw.text((detail_x + 46, 224), "/workflow open-bilibili <input>", font=f_mono_small, fill=(71, 85, 105))
    rr(draw, detail_x + 466, 212, 62, 44, 9, (23, 35, 58))
    draw.text((detail_x + 484, 224), "复制", font=f_tiny, fill=(255, 255, 255))

    draw.text((detail_x + 32, 276), "脚本", font=f_tiny, fill=FAINT)
    rr(draw, detail_x + 32, 298, 600, 300, 10, CODE_BG)
    code = (
        'const raw = String((args && args.input) || "").trim();',
        'if (!raw) throw new Error("args.input is required");',
        "",
        "const target = toUrl(raw);",
        'phase("open bilibili");',
        "const [launched, reached] = await parallel([",
        "  () => agent(launchPrompt, { schema: LAUNCH_SCHEMA }),",
        "  () => agent(reachPrompt, { schema: REACH_SCHEMA })",
        "]);",
    )
    for index, line in enumerate(code):
        draw.text((detail_x + 50, 318 + index * 26), line, font=f_mono_small, fill=CODE_FG)

    rr(draw, detail_x + 32, 620, 74, 38, 9, (23, 35, 58))
    draw.text((detail_x + 56, 630), "编辑", font=f_tiny, fill=(255, 255, 255))
    rr(draw, detail_x + 118, 620, 74, 38, 9, PANEL)
    draw.rectangle([detail_x + 118, 620, detail_x + 191, 657], outline=(252, 165, 165))
    draw.text((detail_x + 142, 630), "删除", font=f_tiny, fill=(220, 38, 38))

    image.save(ASSETS / "panel-illustration.png")
    print("wrote assets/panel-illustration.png", image.size)


if __name__ == "__main__":
    render_icon()
    render_preview()
