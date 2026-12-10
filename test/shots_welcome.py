from pathlib import Path
from playwright.sync_api import sync_playwright
EXT = Path(__file__).parent.parent / "ext"
stub_tpl = """window.chrome={storage:{local:{get:async()=>({lang:"%s"}),set:async()=>{}}},tabs:{query:async()=>[{id:1}],sendMessage:async(id,m)=>m.type==='stats'?{tweets:184,authors:23}:true},runtime:{}};"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for lang, suf in [("es", ""), ("en", "_en")]:
        pg = b.new_page(viewport={"width": 640, "height": 900}, device_scale_factor=2)
        pg.add_init_script(stub_tpl % lang)
        pg.goto((EXT / "welcome.html").as_uri()); pg.wait_for_timeout(300)
        pg.screenshot(path=f"6_bienvenida{suf}.png", full_page=True)
        pg = b.new_page(viewport={"width": 290, "height": 230}, device_scale_factor=2)
        pg.add_init_script(stub_tpl % lang)
        pg.goto((EXT / "popup.html").as_uri()); pg.wait_for_timeout(300)
        pg.screenshot(path=f"7_popup{suf}.png", full_page=True)
    b.close()
