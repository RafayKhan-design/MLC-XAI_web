"""
End-to-end API smoke test for a RUNNING backend (no mocks).

    python tests/smoke_api.py [base_url]        # default http://127.0.0.1:5000

It registers two throw-away accounts (one per role), then exercises auth,
role-based XAI access, single + batch classification (SSE), history,
dashboard and logout. It talks to the real Flask app, so it needs the model
weights to be loadable by that server. Use a disposable DATABASE_URL.
"""
import io
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.cookiejar import CookieJar

from PIL import Image

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5000').rstrip('/')
PASSED, FAILED = [], []


def check(name, cond, detail=''):
    (PASSED if cond else FAILED).append(name)
    print(('PASS  ' if cond else 'FAIL  ') + name + (f'   [{detail}]' if detail and not cond else ''))


class Client:
    def __init__(self):
        self.jar = CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def req(self, method, path, data=None, headers=None, raw=False):
        r = urllib.request.Request(BASE + path, data=data, method=method, headers=headers or {})
        try:
            resp = self.opener.open(r, timeout=600)
        except urllib.error.HTTPError as e:
            resp = e
        return resp if raw else (resp.status if hasattr(resp, 'status') else resp.code, resp.headers, resp.read(), getattr(resp, 'url', ''))

    def form(self, path, fields):
        return self.req('POST', path, urllib.parse.urlencode(fields).encode(),
                        {'Content-Type': 'application/x-www-form-urlencoded'})

    def multipart(self, path, files, field):
        boundary = uuid.uuid4().hex
        body = b''
        for name, content in files:
            body += (f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\n'
                     f'Content-Type: image/png\r\n\r\n').encode() + content + b'\r\n'
        body += f'--{boundary}--\r\n'.encode()
        return self.req('POST', path, body, {'Content-Type': f'multipart/form-data; boundary={boundary}'}, raw=True)


def png(color):
    buf = io.BytesIO()
    Image.effect_noise((256, 256), 60).convert('RGB').point(lambda v: min(255, v + color)).save(buf, 'PNG')
    return buf.getvalue()


def sse(resp):
    events = []
    for line in resp.read().decode().splitlines():
        if line.startswith('data: '):
            events.append(json.loads(line[6:]))
    return events


tag = uuid.uuid4().hex[:8]
GEN, RES, PW = f'general_{tag}@example.com', f'researcher_{tag}@example.com', 'Passw0rd!test'

# ---- public / SPA serving -------------------------------------------------
c = Client()
st, h, body, _ = c.req('GET', '/', headers={'Accept': 'text/html'})
check('GET / returns HTML', st == 200 and b'<html' in body.lower() or b'<!doctype' in body.lower())
spa = b'id="root"' in body
print(f'      (React build served by Flask: {spa})')
if spa:
    for p in ('/login', '/classify', '/history', '/some/unknown/page'):
        st, h, body, _ = c.req('GET', p, headers={'Accept': 'text/html'})
        check(f'SPA fallback {p}', st == 200 and b'id="root"' in body, st)
st, h, body, _ = c.req('GET', '/api/dashboard', headers={'Accept': 'application/json'})
check('/api/dashboard is NOT swallowed by the SPA when logged out',
      b'id="root"' not in body, st)

# ---- signup / login validation -------------------------------------------
st, _, body, url = c.form('/auth/signup', {'email': GEN, 'password': 'short', 'confirm_password': 'short', 'role': 'general'})
check('signup rejects short password', '/auth/signup' in url and b'at least 8' in body)
WEAK = {
    'eight spaces': ' ' * 8,
    'no uppercase': 'passw0rd!test',
    'no lowercase': 'PASSW0RD!TEST',
    'no number': 'Password!test',
    'no special character': 'Passw0rdtest',
    'contains a space': 'Passw0rd! test',
    'over 64 characters': 'Aa1!' * 17,
}
for label, weak in WEAK.items():
    st, _, body, url = c.form('/auth/signup', {'email': f'weak_{tag}@example.com', 'password': weak, 'confirm_password': weak, 'role': 'general'})
    check(f'signup rejects weak password ({label})', '/auth/signup' in url and b'requirements not met' in body, url)
st, _, body, url = c.form('/auth/signup', {'email': f'weak_{tag}@example.com', 'password': ' ' * 8, 'confirm_password': ' ' * 8, 'role': 'general'})
check('weak signup attempts did not create an account', b'already exists' not in body)
st, _, body, url = c.form('/auth/signup', {'email': GEN, 'password': PW, 'confirm_password': PW + 'x', 'role': 'general'})
check('signup rejects mismatched passwords', '/auth/signup' in url and b'do not match' in body)
st, _, body, url = c.form('/auth/signup', {'email': GEN, 'password': PW, 'confirm_password': PW, 'role': 'general'})
check('signup creates general account', '/auth/login' in url, url)
st, _, body, url = c.form('/auth/signup', {'email': GEN, 'password': PW, 'confirm_password': PW, 'role': 'general'})
check('signup rejects duplicate email', '/auth/signup' in url and b'already exists' in body)
st, _, body, url = c.form('/auth/signup', {'email': RES, 'password': PW, 'confirm_password': PW, 'role': 'researcher'})
check('signup creates researcher account', '/auth/login' in url, url)
st, _, body, url = c.form('/auth/login', {'email': GEN, 'password': 'wrong-password'})
check('login rejects wrong password', '/auth/login' in url and b'Invalid email or password' in body)

# ---- protected API requires auth -----------------------------------------
st, h, body, url = c.req('GET', '/api/history', headers={'Accept': 'application/json'})
check('history requires login (redirects to login)', '/auth/login' in url or 'json' not in h.get('Content-Type', ''))

# ---- general user ---------------------------------------------------------
g = Client()
st, _, body, url = g.form('/auth/login', {'email': GEN, 'password': PW})
check('general login succeeds', '/auth/login' not in url, url)
st, h, body, _ = g.req('GET', '/api/dashboard')
d = json.loads(body)
check('dashboard JSON: general role + email', d.get('is_researcher') is False and d.get('email') == GEN, d)

resp = g.multipart('/api/classify/stream', [('a.png', png(40))], 'file')
check('general single stream is SSE', 'text/event-stream' in resp.headers.get('Content-Type', ''))
ev = sse(resp)
check('general: result then done, NO xai events',
      ev and ev[0]['type'] == 'result' and ev[-1]['type'] == 'done'
      and not any(e['type'] == 'xai' for e in ev) and ev[0]['xai_available'] is False, [e['type'] for e in ev])
check('result has class, confidence, top5',
      len(ev[0].get('top5', [])) == 5 and 0 <= ev[0]['confidence'] <= 100)
resp = g.multipart('/api/classify', [('a.png', png(40))], 'file')
js = json.loads(resp.read())
check('general sync classify: xai null', js.get('success') and js['xai'] is None and js['xai_available'] is False)

# validation errors
resp = g.multipart('/api/classify', [('bad.gif', b'GIF89a')], 'file')
check('invalid extension rejected (400)', resp.status == 400 if hasattr(resp, 'status') else resp.code == 400)
resp = g.multipart('/api/classify', [('fake.png', b'not an image')], 'file')
check('corrupt image rejected (400)', (getattr(resp, 'status', None) or resp.code) == 400)
resp = g.multipart('/api/batch', [(f'{i}.png', png(i * 10)) for i in range(6)], 'files')
check('batch >5 images rejected (400)', (getattr(resp, 'status', None) or resp.code) == 400)

resp = g.multipart('/api/batch/stream', [('b1.png', png(20)), ('b2.png', png(80)), ('bad.png', b'nope')], 'files')
ev = sse(resp)
types = [e['type'] for e in ev]
check('general batch: 2 image_result + 1 image_error + done, no xai',
      types.count('image_result') == 2 and types.count('image_error') == 1 and types[-1] == 'done' and 'xai' not in types, types)
check('batch image_result has top5',
      all(len(e.get('top5', [])) == 5 for e in ev if e['type'] == 'image_result'))

st, h, body, _ = g.req('GET', '/api/history?limit=50')
hist = json.loads(body)['history']
check('history has the 3 saved predictions (1 single stream + 1 sync + 2 batch = 4)', len(hist) == 4, len(hist))
check('history items have thumbnail + class + confidence',
      all(i['image_base64'] and i['class_name'] and 0 <= i['confidence'] <= 100 for i in hist))
st, h, body, _ = g.req('DELETE', f"/api/history/{hist[0]['id']}")
check('delete one history item', json.loads(body).get('success'))
st, h, body, _ = g.req('DELETE', '/api/history/999999')
check('delete missing history item -> 404', st == 404, st)
st, h, body, _ = g.req('GET', '/api/dashboard')
dd = json.loads(body)
check('dashboard stats reflect history', dd['total'] == 3 and dd['unique_classes'] >= 1 and len(dd['confidence_bins']) == 10, dd['total'])
check('dashboard JSON carries per-prediction items for cross-filtering', len(dd['items']) == dd['total'] and set(dd['items'][0]) == {'class_name', 'confidence', 'created_at'}, dd.get('items'))
st, h, body, _ = g.req('DELETE', '/api/history')
st, h, body, _ = g.req('GET', '/api/history')
check('clear history', json.loads(body)['history'] == [])

# ---- researcher: full XAI -------------------------------------------------
r = Client()
r.form('/auth/login', {'email': RES, 'password': PW})
st, h, body, _ = r.req('GET', '/api/dashboard')
check('dashboard JSON: researcher role', json.loads(body).get('is_researcher') is True)

t0 = time.time()
resp = r.multipart('/api/classify/stream', [('r.png', png(60))], 'file')
ev = sse(resp)
xai = [e for e in ev if e['type'] == 'xai']
keys = [e['key'] for e in xai]
print(f'      researcher single stream: {len(xai)} xai events in {time.time() - t0:.0f}s -> {keys}')
check('researcher: 9 distinct XAI heatmaps streamed', len(set(keys)) == 9, keys)
check('each XAI event has base64 image + explanation', all(e.get('image') and e.get('explanation') for e in xai))
final = [e for e in ev if e['type'] == 'xai_explanations']
check('researcher: xai_explanations event + done', bool(final) and ev[-1]['type'] == 'done')
if final:
    print('      xai_explanations keys:', sorted(k for k in final[0] if k != 'type'))
resp = r.multipart('/api/batch/stream', [('b1.png', png(30)), ('b2.png', png(90))], 'files')
ev = sse(resp)
types = [e['type'] for e in ev]
check('researcher batch: per-image XAI streams for both images',
      types.count('image_result') == 2 and len({e['index'] for e in ev if e['type'] == 'xai'}) == 2 and types[-1] == 'done',
      {t: types.count(t) for t in set(types)})

# ---- logout ---------------------------------------------------------------
r.req('GET', '/auth/logout')
st, h, body, url = r.req('GET', '/api/history', headers={'Accept': 'application/json'})
check('logout invalidates session', '/auth/login' in url or 'json' not in h.get('Content-Type', ''))

print(f'\n{len(PASSED)} passed, {len(FAILED)} failed')
sys.exit(1 if FAILED else 0)
