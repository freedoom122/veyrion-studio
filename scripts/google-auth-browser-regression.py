"""Offline integrated Google provider gate and callback smoke test; all network is mocked."""
import base64
import hashlib
import http.server
import os
from pathlib import Path
import threading
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1] / "client"
class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(root),**kwargs)
    def do_GET(self):
        path=urlparse(self.path).path
        if path != "/" and "." not in Path(path).name and root.joinpath(path.lstrip("/")+".html").is_file():
            self.path=path+".html"
        super().do_GET()
    def log_message(self,*_):
        pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("BROWSER_EXECUTABLE") or None)
        for scenario in ("disabled","missing","settings-error","success","cancel","exchange-error"):
            ctx=browser.new_context(viewport={"width":390,"height":900},reduced_motion="reduce")
            authorize=[]
            exchanges=[]
            def intercept(route):
                url=urlparse(route.request.url)
                if f"{url.scheme}://{url.netloc}" == base:
                    return route.continue_()
                if url.hostname == "dhqtzbagyvsoooyjqauh.supabase.co":
                    if url.path == "/auth/v1/settings":
                        if scenario == "settings-error":
                            return route.abort()
                        settings={} if scenario=="missing" else {"external":{"google":scenario!="disabled","github":True}}
                        return route.fulfill(json=settings)
                    if url.path == "/auth/v1/authorize":
                        authorize.append(parse_qs(url.query))
                        suffix="#error=access_denied" if scenario=="cancel" else "?code=synthetic-code"
                        # Never contact Google/Supabase. Return local synthetic authorization callback.
                        return route.fulfill(status=302,headers={"location":base+"/account"+suffix})
                    if url.path == "/auth/v1/token":
                        assert parse_qs(url.query)=={"grant_type":["pkce"]}
                        exchanges.append(route.request.post_data_json)
                        if scenario=="exchange-error":
                            return route.fulfill(status=400,json={"message":"mock failure"})
                        return route.fulfill(json={"access_token":"synthetic-access","refresh_token":"synthetic-refresh","expires_in":3600})
                    if url.path=="/auth/v1/user":
                        return route.fulfill(json={"id":"synthetic-id","email":"synthetic@example.test","user_metadata":{}})
                return route.abort()
            ctx.route("**/*",intercept)
            ctx.add_init_script("localStorage.setItem('veyrion.siteTerms',JSON.stringify({version:'2026-12-13',choice:'accepted'}))")
            page=ctx.new_page()
            page.goto(base+("/contact" if scenario=="success" else "/account"))
            page.wait_for_function("window.__veyrionAuthReady === true")
            page.evaluate("window.veyrionOpenAuth('login')")
            expect(page.locator("#auth-email")).to_be_visible()
            expect(page.locator("#auth-forgot-password")).to_be_visible()
            if scenario in ("disabled","missing","settings-error"):
                page.wait_for_timeout(350)
                expect(page.locator("#auth-social-options button")).to_have_count(0)
                assert not authorize and not exchanges
            else:
                button=page.locator("#auth-social-options button")
                expect(button).to_have_count(1)
                expect(button).to_have_text("Google")
                button.click()
                if scenario=="success":
                    page.wait_for_url(base+"/contact")
                    page.wait_for_function("JSON.parse(sessionStorage.getItem('veyrion.auth.session.v1')||'null')?.access_token==='synthetic-access'")
                else:
                    expect(page.locator("#auth-login-error")).to_contain_text("continue with email")
                    assert page.url==base+"/account",page.url
                    expect(page.locator("#auth-email")).to_be_visible()
                    expect(page.locator("#auth-forgot-password")).to_be_visible()
                    if scenario=="exchange-error":
                        expect(page.locator("#auth-social-options button")).to_be_enabled()
                assert len(authorize)==1
                request=authorize[0]
                assert request["provider"]==["google"]
                assert request["redirect_to"]==[base+"/account"]
                if scenario!="cancel":
                    assert len(exchanges)==1
                    verifier=exchanges[0]["code_verifier"]
                    assert exchanges[0]["auth_code"]=="synthetic-code"
                    challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
                    assert request["code_challenge"]==[challenge]
                else:
                    assert not exchanges
                assert page.evaluate("sessionStorage.getItem('veyrion.auth.pkce.v1')") is None
                page.reload()
                page.wait_for_function("window.__veyrionAuthReady === true")
                assert not ("code=" in page.url or "#error=" in page.url)
                assert len(exchanges)==(0 if scenario=="cancel" else 1)
            ctx.close()
            print("PASS",scenario)
        browser.close()
finally:
    server.shutdown()
    server.server_close()
