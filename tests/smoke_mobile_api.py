"""
Smoke test of the requests the Flutter mobile app makes.

    python tests/smoke_mobile_api.py [http://127.0.0.1:5000]

Creates two throwaway accounts: run it against a disposable DATABASE_URL.
Needs only the standard library and Pillow. Heatmaps are limited to two fast
methods (the app itself asks for all nine).
"""

import io
import json
import sys
import urllib.error
import urllib.request
import uuid
from http.cookiejar import CookieJar

from PIL import Image

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5000').rstrip('/')
PASSWORD = 'Passw0rd!test'
FAILED = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  -> {detail}'))
    if not ok:
        FAILED.append(name)


class Client:
    """Keeps the session cookie, as the app does."""

    def __init__(self):
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(CookieJar()))

    def send(self, method, path, body=None, content_type=None):
        headers = {'Content-Type': content_type} if content_type else {}
        req = urllib.request.Request(BASE + path, data=body, method=method, headers=headers)
        try:
            resp = self.opener.open(req, timeout=600)
        except urllib.error.HTTPError as e:
            resp = e
        return resp.status, resp.headers.get('Content-Type', ''), resp.read().decode()

    def json(self, method, path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        status, ctype, text = self.send(method, path, body, 'application/json' if body else None)
        return status, json.loads(text) if 'json' in ctype else {}

    def upload(self, path, field, count, methods=''):
        boundary = uuid.uuid4().hex
        parts = []
        for i in range(count):
            image = io.BytesIO()
            Image.new('RGB', (256, 256), (40 + 60 * i, 120, 80)).save(image, 'PNG')
            parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; '
                          f'filename="{i}.png"\r\nContent-Type: image/png\r\n\r\n').encode()
                         + image.getvalue() + b'\r\n')
        if methods:
            parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="xai_methods"'
                          f'\r\n\r\n{methods}\r\n').encode())
        body = b''.join(parts) + f'--{boundary}--\r\n'.encode()
        status, ctype, text = self.send('POST', path, body, f'multipart/form-data; boundary={boundary}')
        events = [json.loads(line[6:]) for line in text.splitlines() if line.startswith('data: ')]
        return status, ctype, events


anon = Client()
status, data = anon.json('GET', '/api/health')
check('health without login', status == 200 and data == {'status': 'ok'}, (status, data))

for method, path in [('GET', '/api/auth/me'), ('GET', '/api/history'), ('GET', '/api/dashboard'),
                     ('POST', '/api/classify/stream'), ('POST', '/api/batch/stream')]:
    status, data = anon.json(method, path)
    check(f'logged out {method} {path} is JSON 401', status == 401 and data.get('message'), (status, data))

tag = uuid.uuid4().hex[:8]
for app_role in ('basic', 'advanced'):
    email = f'{app_role}_{tag}@example.com'
    app = Client()

    status, data = app.json('POST', '/api/auth/register',
                            {'email': email, 'password': 'weak', 'role': app_role})
    check(f'{app_role}: weak password rejected', status == 400 and data.get('message'), (status, data))

    status, data = app.json('POST', '/api/auth/register',
                            {'email': email, 'password': PASSWORD, 'role': app_role})
    user = data.get('user', {})
    check(f'{app_role}: register', status == 201 and user.get('role') == app_role
          and {'id', 'email', 'role', 'created_at', 'last_login'} <= user.keys(), (status, data))

    status, data = app.json('POST', '/api/auth/register',
                            {'email': email, 'password': PASSWORD, 'role': app_role})
    check(f'{app_role}: duplicate is 409', status == 409, (status, data))

    status, data = app.json('POST', '/api/auth/login', {'email': email, 'password': 'Wrong1!pass'})
    check(f'{app_role}: wrong password is 401', status == 401, (status, data))

    status, data = app.json('POST', '/api/auth/login', {'email': email, 'password': PASSWORD})
    check(f'{app_role}: login', status == 200 and data.get('user', {}).get('role') == app_role, (status, data))

    status, data = app.json('GET', '/api/auth/me')
    check(f'{app_role}: session cookie works', status == 200 and data.get('user', {}).get('email') == email,
          (status, data))

    methods = 'saliency,gradient_input'
    researcher = app_role == 'advanced'

    status, ctype, events = app.upload('/api/classify/stream', 'file', 1, methods)
    types = [e['type'] for e in events]
    check(f'{app_role}: classify streams result and done',
          status == 200 and 'text/event-stream' in ctype and types[:1] == ['result'] and types[-1:] == ['done'],
          (status, types))
    first = events[0] if events else {}
    check(f'{app_role}: result fields',
          {'class_name', 'class_index', 'confidence', 'top5', 'xai_available'} <= first.keys()
          and first.get('xai_available') is researcher, sorted(first))
    check(f'{app_role}: heatmaps match role',
          [e['key'] for e in events if e['type'] == 'xai'] == (methods.split(',') if researcher else []), types)

    status, ctype, events = app.upload('/api/batch/stream', 'files', 2, methods)
    types = [e['type'] for e in events]
    check(f'{app_role}: batch of 2', status == 200 and types.count('image_result') == 2
          and types[-1:] == ['done'] and ('xai' in types) is researcher, (status, types))

    status, data = app.json('GET', '/api/history')
    items = data.get('history', [])
    check(f'{app_role}: history', status == 200 and len(items) == 3
          and {'id', 'class_name', 'class_index', 'confidence', 'image_base64', 'created_at'} <= items[0].keys(),
          (status, len(items)))

    status, data = app.json('GET', '/api/dashboard')
    check(f'{app_role}: analytics', status == 200 and len(data.get('items', [])) == 3
          and data.get('is_researcher') is researcher and data.get('email') == email, (status, data))

    if items:
        status, _ = app.json('DELETE', f"/api/history/{items[0]['id']}")
        check(f'{app_role}: delete one', status == 200, status)
    status, _ = app.json('DELETE', '/api/history')
    check(f'{app_role}: clear history', status == 200, status)

    status, _ = app.json('POST', '/api/auth/logout')
    after, _ = app.json('GET', '/api/auth/me')
    check(f'{app_role}: logout ends session', status == 200 and after == 401, (status, after))

print(f'\n{len(FAILED)} failed' if FAILED else '\nAll mobile API checks passed')
sys.exit(1 if FAILED else 0)
