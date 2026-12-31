"""Offline browser regression for keyboard accessibility (no real authentication).

Run: python scripts/auth-keyboard-regression.py
Requires Python playwright and a locally installed Chromium (set BROWSER_EXECUTABLE
if using a system browser). The test starts an ephemeral loopback static server.
"""
import http.server
import os
from pathlib import Path
import threading
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "client"

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)
    def do_GET(self):
        path = urlparse(self.path).path
        if path != "/" and "." not in Path(path).name:
            candidate = root.joinpath(path.lstrip("/") + ".html")
            if candidate.is_file():
                self.path = path + ".html"
        super().do_GET()
    def log_message(self, *_):
        pass

def focus_id(page):
    return page.evaluate("document.activeElement?.id || ''")

def wrap(page):
    modal = page.locator("#auth-modal")
    assert modal.is_visible()
    controls = page.evaluate("""() => [...document.querySelectorAll('#auth-modal button,#auth-modal a[href],#auth-modal input,#auth-modal select,#auth-modal textarea,#auth-modal [tabindex]')].filter(e => e.tabIndex >= 0 && !e.disabled && !e.closest('[hidden],[inert]') && e.getClientRects().length && getComputedStyle(e).visibility === 'visible').map(e => e.id || e.className)""")
    assert len(controls)>=3, controls
    page.evaluate("""() => {let e=[...document.querySelectorAll('#auth-modal button,#auth-modal a[href],#auth-modal input,#auth-modal select,#auth-modal textarea,#auth-modal [tabindex]')].filter(e=>e.tabIndex>=0&&!e.disabled&&!e.closest('[hidden],[inert]')&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'); e[e.length-1].focus()}""")
    page.keyboard.press("Tab")
    assert page.evaluate("document.activeElement.id || document.activeElement.className") == controls[0], "Tab did not cycle to first"
    page.keyboard.press("Shift+Tab")
    assert page.evaluate("document.activeElement.id || document.activeElement.className") == controls[-1], "Shift+Tab did not cycle to last"

server = http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        opts={"headless":True}
        if os.environ.get("BROWSER_EXECUTABLE"):
            opts["executable_path"]=os.environ["BROWSER_EXECUTABLE"]
        browser=p.chromium.launch(**opts)
        results=[]
        for width in (1440,390):
            ctx=browser.new_context(viewport={"width":width,"height":900},reduced_motion="reduce")
            ctx.route("**/*",lambda route:route.continue_() if route.request.url.startswith(base+"/") else route.abort())
            # Synthetic local-only accepted state, neither real account nor real terms acceptance.
            ctx.add_init_script("localStorage.setItem('veyrion.siteTerms',JSON.stringify({version:'2026-12-13',choice:'accepted'}))")
            page=ctx.new_page()
            for route in ("/","/account","/contact","/fixproof"):
                page.goto(base+route)
                page.wait_for_function("window.__veyrionAuthReady === true")
                assert page.locator("main#main").count()==1, route
                skip=page.locator("a.skip-link")
                assert skip.count()==1, route
                skip.focus()
                page.keyboard.press("Enter")
                assert page.evaluate("document.activeElement.id")=="main", (route,width,"skip focus",focus_id(page))
                assert page.url==base+route+"#main",(route,page.url)
                if route in ("/contact","/fixproof"):
                    active=page.locator(".header__nav a[aria-current='page']")
                    assert active.count()==1, (route,"clean URL active nav",active.count())
                    assert active.get_attribute("href") == route.lstrip("/")+".html", route
                if route=="/contact":
                    anchor=page.locator("a[data-anchor-focus][href='#contact-form']")
                    anchor.focus()
                    page.keyboard.press("Enter")
                    assert focus_id(page)=="contact-form"
                    assert page.locator("#contact-form").get_attribute("action")=="/api/v1/contact"
                if route=="/account":
                    opener=page.locator("button[data-auth-open]").first
                    opener.focus()
                    opener.press("Enter")
                else:
                    # Use the actual public opener function with a real, visible origin element.
                    target=page.locator("a.skip-link")
                    target.focus()
                    page.evaluate("window.veyrionOpenAuth('login')")
                page.wait_for_function("document.activeElement.id==='auth-email'")
                assert page.locator("#auth-forgot-password").is_visible()
                wrap(page)
                page.locator("#auth-switch").click()
                page.wait_for_function("document.activeElement.id==='auth-name'")
                wrap(page)
                page.keyboard.press("Escape")
                assert not page.locator("#auth-modal").is_visible()
                assert page.evaluate("document.activeElement.matches('button[data-auth-open]' )" if route=="/account" else "document.activeElement.matches('a.skip-link')"), (route,width,"focus restore")
                # Close before initial focus timer has fired: delayed callback must not steal focus.
                page.evaluate("window.veyrionOpenAuth('login'); document.querySelector('#auth-modal [data-auth-close]').click()")
                page.wait_for_timeout(80)
                assert not page.locator("#auth-modal").is_visible()
                assert page.evaluate("!document.activeElement.closest('#auth-modal')")
                results.append(f"{route} {width}px")
            ctx.close()
        browser.close()
        print("PASS offline keyboard focus, Tab wrap, Escape restoration, fast-close, skip links, clean routes and enquiry anchor:",", ".join(results))
finally:
    server.shutdown()
    server.server_close()
