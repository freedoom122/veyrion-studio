"""Offline admin URL and form regression. Run with Python Playwright and BROWSER_EXECUTABLE for Chrome."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1] / "server/admin"
PASSWORD = "SyntheticPass-123!"
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/admin/"):
            self.path = self.path[len("/admin"):]
        return super().do_GET()
    def log_message(self, *_):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("BROWSER_EXECUTABLE") or None)
        for scenario in ("invalid", "expired", "network-error", "success", "refresh"):
            context = browser.new_context()
            submitted = []
            token = f"synthetic-{scenario}"
            def route_request(route):
                url = urlsplit(route.request.url)
                if f"{url.scheme}://{url.netloc}" != BASE:
                    return route.abort()
                if url.path == "/api/v1/admin/setup-status":
                    return route.fulfill(json={"success": True, "data": {"available": True, "required": True, "configured": True, "email": "synthetic-old-backend@example.test"}})
                if url.path == "/api/v1/admin/me":
                    return route.fulfill(status=401, json={"success": False, "error": {"message": "Unauthorized"}})
                if url.path == "/api/v1/admin/reset-password":
                    assert route.request.method == "POST"
                    submitted.append(route.request.post_data_json)
                    if scenario == "network-error":
                        return route.abort()
                    if scenario in ("invalid", "expired"):
                        return route.fulfill(status=400, json={"success":False,"error":{"message":f"Recovery link {scenario}."}})
                    return route.fulfill(json={"success":True,"data":{"message":"Password updated."}})
                assert not url.path.startswith("/api/"), url.path
                return route.continue_()
            context.route("**/*",route_request)
            page = context.new_page()
            page.goto(f"{BASE}/admin/?source=test#token={token}")
            expect(page.locator("#reset-view")).to_be_visible()
            assert page.url == f"{BASE}/admin/?source=test", page.url
            for field in ("login-email", "setup-email", "forgot-email"):
                expect(page.locator("#" + field)).to_have_value("")
            expect(page.locator("#signup-open")).not_to_have_attribute("hidden", "")
            if scenario == "refresh":
                page.reload()
                expect(page.locator("#login-view")).to_be_visible()
                expect(page.locator("#reset-view")).to_be_hidden()
                assert not submitted
            else:
                page.locator("#reset-password").fill(PASSWORD)
                page.locator("#reset-confirm").fill(PASSWORD)
                button = page.locator("#reset-form button[type=submit]")
                button.click()
                if scenario == "success":
                    expect(page.locator("#login-view")).to_be_visible()
                    expect(page.locator("#login-message")).to_contain_text("Your password has been reset")
                    expect(page.locator("#reset-password")).to_have_value("")
                    expect(page.locator("#reset-confirm")).to_have_value("")
                    assert page.url == f"{BASE}/admin/"
                else:
                    expect(page.locator("#reset-view")).to_be_visible()
                    expected = "Could not reach the Veyrion server" if scenario == "network-error" else f"Recovery link {scenario}."
                    expect(page.locator("#reset-message")).to_contain_text(expected)
                    expect(button).to_be_enabled()
                    assert page.url == f"{BASE}/admin/?source=test"
                assert submitted == [{"token":token,"newPassword":PASSWORD}], submitted
            context.close()
            print(f"PASS {scenario}")
        browser.close()
finally:
    server.shutdown()
