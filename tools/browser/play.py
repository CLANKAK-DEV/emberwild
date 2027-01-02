"""Shared helper for the browser scripts: starts the game's own local server and opens it in a real browser.

Needs Python with Playwright (pip install playwright, then: playwright install chromium).
"""
import contextlib
import os
import pathlib
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
# Use the real graphics card. Software drawing is slow enough to look like a frozen game.
GPU = ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
if sys.platform == 'win32':
    GPU.append('--use-angle=d3d11')


def wait_for(page, js, seconds=40):
    """Polls, because the online version's security rules block Playwright's own wait_for_function."""
    start = time.time()
    while not page.evaluate(js):
        if time.time() - start > seconds:
            raise TimeoutError(js)
        time.sleep(0.05)
    return time.time() - start


def booted(page):
    return wait_for(page, "document.getElementById('boot').hidden")


@contextlib.contextmanager
def browser_page(width=1366, height=768, **options):
    """Yields a page and the list of errors it reports. Options go to Playwright, such as has_touch=True."""
    with sync_playwright() as p:
        browser = p.chromium.launch(args=GPU)
        page = browser.new_page(viewport={'width': width, 'height': height}, **options)
        # Tests on the website must not count as visits, so the counter's script is swapped for an empty one.
        page.context.route('**://*.cloudflareinsights.com/**', lambda r: r.fulfill(status=200, content_type='text/javascript', body=''))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        try:
            yield page, errors
        finally:
            browser.close()


@contextlib.contextmanager
def local_server(port=5190):
    """Runs serve.mjs with the same file limits as `npm start`."""
    allow = [f'--allow-fs-read=./{f}' for f in ('game', 'serve.mjs', 'package.json')]
    server = subprocess.Popen(['node', '--permission', *allow, 'serve.mjs'], cwd=ROOT,
                              env=dict(os.environ, PORT=str(port)), stdout=subprocess.PIPE, text=True)
    try:
        line = server.stdout.readline()
        if 'is running' not in line:
            raise RuntimeError(f'The server did not start: {line}')
        yield f'http://localhost:{port}/'
    finally:
        server.kill()
