import json, shutil, random
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
NOW = datetime.now(timezone.utc)
fmt = lambda d: d.strftime("%a %b %d %H:%M:%S +0000 %Y")
nid = iter(range(10**18, 10**18 + 10**6))

def tw(author, name, text, likes, rts, replies, quotes, bm, views, hours, color, uid, acc_days=2500, reply=None, verified=True):
    i = str(next(nid))
    return dict(id=i, conversationId=reply or i, author=author, name=name, authorId=uid, color=color,
                authorCreatedAt=fmt(NOW - timedelta(days=acc_days + hours / 24)), followers=12000, verified=verified,
                createdAt=fmt(NOW - timedelta(hours=hours)), text=text, replies=replies, retweets=rts, quotes=quotes,
                likes=likes, bookmarks=bm, views=views, inReplyTo=reply, isRetweet=False, isQuote=False,
                limitedReplies=False, edited=False, communityNote=False, lang="es")

def baseline(uid, n=12):
    random.seed(uid)
    import math
    out = {}
    for k in range(n):
        l = random.randint(500, 1500); r = int(l * random.uniform(0.04, 0.12)); rt = int(l * 0.15); q = int(rt * random.uniform(0.1, 0.3))
        out[str(900 + k)] = {"r": 0.6 * math.log((r + 1) / (l + 5)) + 0.4 * math.log((q + 1) / (rt + 5)), "rl": r / l, "qr": q / max(rt, 1)}
    return out

timeline = [
    tw("diario_ribera", "Diario de la Ribera", "Mañana corte de agua en el centro de 9:00 a 14:00 por obras en la red. Calles afectadas en el enlace 👇",
       820, 410, 35, 12, 140, 96000, 3, "#1d9bf0", "101"),
    tw("opinador_x", "Opinador Profesional", "Opinión impopular: la tortilla sin cebolla es objetivamente superior y quien diga lo contrario no ha probado una buena.",
       900, 120, 2400, 650, 40, 410000, 9, "#f91880", "102"),
    tw("dev_tips_es", "Dev Tips", "Hilo 🧵: 10 atajos de VS Code que uso a diario y casi nadie conoce.",
       3100, 800, 60, 40, 2900, 380000, 20, "#00ba7c", "103"),
    tw("club_ciclista", "Club Ciclista Ribera", "Desde el 1 de enero la salida de los domingos pasa a las 8:00 en vez de a las 9:00. Lo votamos en la asamblea.",
       150, 20, 40, 9, 5, 21000, 30, "#ff7a00", "106"),
    tw("actualidad_88412", "Actualidad Ya", "La subida del IVA de la luz entra en vigor el lunes y nadie lo está contando. Comparte antes de que lo borren.",
       600, 80, 400, 90, 15, 150000, 6, "#ffd400", "104", acc_days=20, verified=False),
    tw("maria_lee", "María Lee", "Terminado el libro de este mes. Recomendaciones para el siguiente?",
       12, 0, 9, 0, 1, 900, 1.5, "#7856ff", "105"),
]
tl_baselines = {"102": baseline("102"), "103": baseline("103"), "106": baseline("106")}

focal = tw("opinador_x", "Opinador Profesional", timeline[1]["text"], 900, 120, 2400, 650, 40, 410000, 9, "#f91880", "102")
focal["id"] = timeline[1]["id"]
replies = []
dup = "Esto es MENTIRA y lo sabes. Borra el tweet ya!!"
for k in range(18):
    new = k < 9
    replies.append(tw(f"user{k}_{random.randint(1000,9999)}", f"Usuario {k}", ("@opinador_x " + dup) if k < 7 else f"Pues yo con cebolla de toda la vida, argumento {k}",
                      random.randint(0, 40), 0, random.randint(0, 5), 0, 0, random.randint(200, 3000), 8 - k * 0.3, "#536471",
                      f"20{k:02d}", acc_days=15 if new else 1800, reply=focal["id"], verified=k % 3 == 0))

def write(data, show, bl, focal_id=None, title=None, reply_name=None, lang="es"):
    (HERE / "data.js").write_text(
        f"window.__all={json.dumps(data, ensure_ascii=False)};window.__show={json.dumps(show, ensure_ascii=False)};"
        f"window.__baselines={json.dumps(bl)};window.__focal={json.dumps(focal_id)};window.__title={json.dumps(title)};"
        f"window.__replyToName={json.dumps(reply_name)};window.__lang={json.dumps(lang)};", encoding="utf-8")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--allow-file-access-from-files"])
    pg = b.new_page(viewport={"width": 600, "height": 900}, device_scale_factor=2)
    url = (HERE / "mock.html").as_uri()

    write(timeline, timeline, tl_baselines)
    pg.goto(url); pg.wait_for_timeout(400)
    print("niveles:", pg.eval_on_selector_all(".xc-badge", "bs => bs.map(b => b.textContent)"))
    pg.screenshot(path=str(HERE / "1_timeline.png"), full_page=True)

    pg.click(f'.xc-badge[data-id="{timeline[1]["id"]}"]'); pg.wait_for_timeout(150)
    pg.screenshot(path=str(HERE / "2_popover_ratio.png"), clip={"x": 0, "y": 0, "width": 600, "height": 820})

    pg.click("header"); pg.click(f'.xc-badge[data-id="{timeline[4]["id"]}"]'); pg.wait_for_timeout(150)
    box = pg.eval_on_selector(f'article:nth-child(5)', "e => e.getBoundingClientRect().top + scrollY")
    pg.screenshot(path=str(HERE / "3_popover_cuenta_nueva.png"), clip={"x": 0, "y": max(box - 20, 0), "width": 600, "height": 560}, full_page=True)

    write([focal] + replies, [focal] + replies[:6], tl_baselines, focal_id=focal["id"], title="Post", reply_name="opinador_x")
    pg.goto(url); pg.wait_for_timeout(400)
    pg.click(f'.xc-badge[data-id="{focal["id"]}"]'); pg.wait_for_timeout(150)
    pg.screenshot(path=str(HERE / "4_detalle_respuestas.png"), clip={"x": 0, "y": 0, "width": 600, "height": 820})

    write(timeline, timeline, tl_baselines)
    pg.goto(url); pg.wait_for_timeout(400)
    pg.click(f'.xc-badge[data-id="{timeline[3]["id"]}"]'); pg.wait_for_timeout(150)
    box = pg.eval_on_selector('article:nth-child(4)', "e => e.getBoundingClientRect().top + scrollY")
    pg.screenshot(path=str(HERE / "5_discutido.png"), clip={"x": 0, "y": max(box - 20, 0), "width": 600, "height": 520}, full_page=True)
    write(timeline, timeline, tl_baselines, title="For you", lang="en")
    pg.goto(url); pg.wait_for_timeout(400)
    pg.click(f'.xc-badge[data-id="{timeline[1]["id"]}"]'); pg.wait_for_timeout(150)
    pg.screenshot(path=str(HERE / "8_en_popover.png"), clip={"x": 0, "y": 0, "width": 600, "height": 820})
    b.close()
