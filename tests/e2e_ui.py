"""
Browser end-to-end test (Playwright + Chrome) for a RUNNING app that is serving
the built React frontend (run `npm run build` in frontend/ first).

    pip install playwright pillow && playwright install chromium
    python tests/e2e_ui.py [base_url]      # default http://127.0.0.1:5000
    CHROME_PATH=/usr/bin/google-chrome python tests/e2e_ui.py   # use system Chrome

Registers throw-away General and Researcher accounts through the real UI and
exercises both roles, classification (single + batch), the XAI workspace,
history, analytics, theme, logout and responsive overflow. Use a disposable
DATABASE_URL. The Researcher XAI steps need a lot of RAM (see README).
"""
import json, os, sys, uuid, re
from playwright.sync_api import sync_playwright
from PIL import Image

BASE=(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:5000').rstrip('/'); tag=uuid.uuid4().hex[:6]; PW='Passw0rd!test'
EXTERNAL=('fonts.googleapis.com','fonts.gstatic.com','images.unsplash.com')
results=[]; issues=[]
def ok(name, cond, detail=''):
    results.append((name,bool(cond))); print(('PASS ' if cond else 'FAIL ')+name+(f'  [{detail}]' if (detail and not cond) else ''), flush=True)

import tempfile; TMP=tempfile.mkdtemp(); SHOTS=os.environ.get('SHOTS_DIR', TMP); print('screenshots ->', SHOTS)
Image.effect_noise((300,300),60).convert('RGB').save(TMP+'/t1.png')
Image.effect_noise((300,300),60).convert('RGB').point(lambda v:min(255,v+50)).save(TMP+'/t2.jpg')
Image.new('RGB',(10,10)).save(TMP+'/t3.gif')
open(TMP+'/big.png','wb').write(b'\x89PNG'+b'0'*(11*1024*1024))

def signup_ui(pg, email, role):
    pg.goto(BASE+'/signup'); pg.fill('input[type=email]', email)
    pw=pg.locator('input[type=password], input[type=text][autocomplete="new-password"]')
    pw.nth(0).fill(PW); pw.nth(1).fill(PW)
    pg.select_option('select', role); pg.check('input[type=checkbox]')
    pg.click('button[type=submit]')
def login_ui(pg, email):
    pg.goto(BASE+'/login'); pg.fill('input[type=email]', email); pg.fill('input[type=password]', PW); pg.click('button[type=submit]')

JS_FILES = """async (n)=>{const dt=new DataTransfer();for(let i=0;i<n;i++){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='hsl('+(i*70)+',60%,45%)';g.fillRect(0,0,64,64);const blob=await new Promise(r=>c.toBlob(r,'image/png'));dt.items.add(new File([blob],'drop'+i+'.png',{type:'image/png'}));}window.__dt=dt;return dt.files.length;}"""
JS_DRAGENTER = "()=>{for(const t of ['dragenter','dragover']) document.body.dispatchEvent(new DragEvent(t,{dataTransfer:window.__dt,bubbles:true,cancelable:true}));}"
JS_DROP = "()=>{document.body.dispatchEvent(new DragEvent('drop',{dataTransfer:window.__dt,bubbles:true,cancelable:true}));}"
JS_PASTE = "()=>{document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:window.__dt,bubbles:true,cancelable:true}));}"
NAV='header nav[aria-label="Workspace navigation"]'

with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':os.environ['CHROME_PATH']} if os.environ.get('CHROME_PATH') else {}), args=['--no-sandbox'])
    def mkctx(tour_skip=True, **kw):
        c=b.new_context(**kw)
        c.add_init_script("localStorage.setItem('xai-skip-intro','1')"+(";localStorage.setItem('xai-skip-tour','1')" if tour_skip else ''))  # intro + tour have their own tests below
        return c
    def newctx(w=1366,h=900):
        ctx=mkctx(viewport={'width':w,'height':h}); pg=ctx.new_page()
        pg.on('console', lambda m: issues.append(('console.error', m.text[:200], pg.url)) if m.type=='error' else None)
        pg.on('pageerror', lambda e: issues.append(('pageerror', str(e)[:200], pg.url)))
        pg.on('requestfailed', lambda r: issues.append(('requestfailed', r.url[:100], pg.url)) if not any(x in r.url for x in EXTERNAL) else None)
        pg.on('response', lambda r: issues.append((f'http{r.status}', r.url[:100], pg.url)) if r.status>=400 else None)
        return ctx,pg

    # ===================== RESEARCHER =====================
    RES=f'res_{tag}@example.com'
    ctx,pg=newctx()
    # client-side validation: bad email
    pg.goto(BASE+'/login'); pg.fill('input[type=email]','a@b'); pg.fill('input[type=password]','x'*9); pg.click('button[type=submit]')
    ok('login: invalid email shows validation error', pg.get_by_text(re.compile('valid email',re.I)).count()>0)
    # login: weak / blank-space password is blocked, each broken rule shown under the password field
    lerr=lambda: (pg.get_by_test_id('password-error').inner_text().lower() if pg.get_by_test_id('password-error').count() else '')
    pg.goto(BASE+'/login'); pg.fill('input[type=email]','someone@example.com'); pg.fill('input[type=password]',' '*8); pg.click('button[type=submit]'); pg.wait_for_timeout(300)
    ok('login: 8 blank spaces rejected, each broken rule listed under the password field', all(x in lerr() for x in ('uppercase','lowercase','number','special character','must not contain spaces')) and 'at least 8' not in lerr(), lerr())
    pg.fill('input[type=password]','password1'); pg.click('button[type=submit]'); pg.wait_for_timeout(300)
    ok('login: lowercase+number only -> only uppercase and special character reported', 'uppercase' in lerr() and 'special character' in lerr() and 'number' not in lerr() and 'lowercase' not in lerr(), lerr())
    pg.fill('input[type=password]',''); pg.click('button[type=submit]'); pg.wait_for_timeout(300)
    ok('login: empty password asks for a password', 'enter your password' in lerr())
    ok('login: brand shows a satellite icon', pg.locator('svg.lucide-satellite').count()>=1)
    # signup: only the broken rules are shown, under the password field, live as the user types
    pg.goto(BASE+'/signup'); pg.wait_for_timeout(300)
    pwf=pg.locator('input[autocomplete="new-password"]').nth(0)
    rules=lambda: pg.locator('[data-testid=password-errors] li').evaluate_all("els=>els.map(e=>e.getAttribute('data-rule'))") if pg.get_by_test_id('password-errors').count() else []
    ok('signup: no password errors and no checklist shown while the field is untouched', pg.get_by_test_id('password-errors').count()==0 and pg.get_by_test_id('password-checklist').count()==0)
    pwf.fill('abcdefgh'); pg.wait_for_timeout(150)
    ok('signup: "abcdefgh" shows only uppercase, number and special-character errors', sorted(rules())==['number','special','upper'], rules())
    ok('signup: weak password is labelled Weak/Fair, not Strong', pg.get_by_test_id('strength-label').inner_text() in ('Weak','Fair'))
    pwf.fill('Abcdefg1'); pg.wait_for_timeout(150)
    ok('signup: adding upper+number leaves only the special-character error', rules()==['special'], rules())
    pwf.fill('Abcdef1!'); pg.wait_for_timeout(150)
    ok('signup: compliant password shows no errors and is Strong or better', rules()==[] and pg.get_by_test_id('strength-label').inner_text() in ('Strong','Very strong'))
    pwf.fill('Abc def1!'); pg.wait_for_timeout(150)
    ok('signup: a space shows only the no-spaces error', rules()==['space'], rules())
    pwf.fill(' '*8); pg.locator('input[autocomplete="new-password"]').nth(1).fill(' '*8)
    pg.fill('input[type=email]','blank_%s@example.com'%tag); pg.select_option('select','general'); pg.check('input[type=checkbox]'); pg.click('button[type=submit]'); pg.wait_for_timeout(500)
    ok('signup: 8 blank spaces rejected, stays on /signup, errors under the field (no banner)', '/signup' in pg.url and sorted(rules())==['lower','number','space','special','upper'] and pg.locator('form div[role=alert]').count()==0, rules())
    pg.screenshot(path=SHOTS+'/signup_policy.png', full_page=True)
    login_ui(pg,'nobody@example.com'); pg.wait_for_timeout(1200)
    ok('login: unknown account shows backend error', pg.get_by_text(re.compile('Invalid email or password',re.I)).count()>0)
    # signup mismatch
    pg.goto(BASE+'/signup'); pg.fill('input[type=email]',RES)
    pw=pg.locator('input[type=password]'); pw.nth(0).fill(PW); pw.nth(1).fill(PW+'x'); pg.select_option('select','researcher'); pg.check('input[type=checkbox]'); pg.click('button[type=submit]'); pg.wait_for_timeout(800)
    ok('signup: password mismatch is rejected', '/signup' in pg.url and pg.get_by_text(re.compile('match',re.I)).count()>0)
    signup_ui(pg,RES,'researcher'); pg.wait_for_url('**/login', timeout=8000)
    ok('signup (researcher) -> redirected to login with success', '/login' in pg.url)
    pg.fill('input[type=email]',RES); pg.fill('input[type=password]',PW); pg.click('button[type=submit]')
    pg.wait_for_url(re.compile(r'.*/home$'), timeout=10000)
    ok('login (researcher) lands on /home (Home screen)', pg.url.endswith('/home'))
    ok('home: no prediction history shown', pg.get_by_text('Recent predictions').count()==0 and pg.get_by_text('Prediction History').count()==0 and pg.locator('main img[src^="data:image/jpeg"]').count()==0)
    nav=pg.inner_text('header')
    ok('researcher sidebar shows Explainability + Performance', 'Explainability' in nav and 'Performance' in nav, nav[:200])
    for vw in (1280,1366,1600):
        pg.set_viewport_size({'width':vw,'height':900}); pg.wait_for_timeout(250)
        gap=pg.evaluate("()=>{const n=document.querySelector('header nav[aria-label=\"Workspace navigation\"]');const r=n.lastElementChild.getBoundingClientRect().right;const l=document.querySelector('[data-tour=cmdk]').getBoundingClientRect().left;return l-r}")
        ok(f'navbar @{vw}px: researcher nav items do not collide with the search button', gap>=8, gap)
    pg.set_viewport_size({'width':1366,'height':900})

    # classify
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='Classify', exact=True).click(); pg.wait_for_url('**/classify'); pg.wait_for_timeout(500)
    pg.set_input_files('input[type=file]',TMP+'/t3.gif'); pg.wait_for_timeout(300)
    ok('classify: GIF rejected client-side', pg.get_by_text(re.compile('Invalid file type',re.I)).count()>0)
    pg.set_input_files('input[type=file]',TMP+'/big.png'); pg.wait_for_timeout(300)
    ok('classify: >10MB rejected client-side', pg.get_by_text(re.compile('too large',re.I)).count()>0)
    pg.set_input_files('input[type=file]',TMP+'/t1.png'); pg.wait_for_timeout(300)
    ok('classify: preview shown after selecting image', pg.locator('img[src^="blob:"]').count()>0)
    pg.click('button:has-text("Classify Image")')
    pg.wait_for_selector('[data-testid=scan-stage]', timeout=8000)
    ok('scan: satellite scan overlay shows while analysing', pg.locator('[data-testid=scan-stage] .xai-scanline').count()==1 and pg.locator('[data-testid=scan-stage] img').count()==1)
    pg.screenshot(path=SHOTS+'/scan_stage.png')
    pg.wait_for_selector('text=/Confidence/i', timeout=60000)
    pg.wait_for_function("document.querySelectorAll('img[src^=\"data:image/png;base64\"]').length>=9", timeout=120000)
    ok('classify: result + 9 heatmaps rendered', True)
    cw=pg.evaluate("()=>[...document.querySelectorAll('[data-testid=xai-card-grid] > *')].map(e=>Math.round(e.getBoundingClientRect().width))")
    ok('classify: the 9 heatmap cards are compact (each <= 305 px wide at 1366x900)', len(cw)==9 and max(cw)<=305, cw)
    ok('site scale: root font-size is 14px on a laptop-width screen', pg.evaluate("getComputedStyle(document.documentElement).fontSize")=='14px')
    pg.wait_for_function("!document.querySelector('[data-testid=scan-stage]')", timeout=120000)
    ok('scan: overlay clears once all heatmaps are in', True)
    pg.wait_for_timeout(1500)
    ok('classify: no prediction history on the page', pg.get_by_text('Prediction History').count()==0 and pg.locator('main img[src^="data:image/jpeg"]').count()==0)
    pg.wait_for_timeout(1500)
    pg.screenshot(path=SHOTS+'/classify_researcher.png', full_page=True)
    ok('classify: download report button present', pg.get_by_text(re.compile('Report|JSON',re.I)).count()>0)

    # --- linked hover / synced zoom + pan across the nine maps
    panes=pg.locator('[role=img][aria-label$=" heatmap"]')
    ok('linked: nine heatmap panes', panes.count()==9, panes.count())
    panes.nth(0).scroll_into_view_if_needed(); pg.wait_for_timeout(500)
    bb=panes.nth(0).bounding_box(); pg.mouse.move(bb['x']+bb['width']*0.3, bb['y']+bb['height']*0.7); pg.wait_for_timeout(250)
    ok('linked hover: crosshair appears on all 9 maps', pg.locator('[data-testid=linked-crosshair]').count()==9, pg.locator('[data-testid=linked-crosshair]').count())
    pos=pg.evaluate("()=>[...document.querySelectorAll('[data-testid=linked-crosshair] > div:first-child')].map(e=>e.style.left)")
    ok('linked hover: identical position on every map', len(set(pos))==1 and pos[0].startswith('30'), pos[:3])
    ok('linked hover: coordinate read-out shows the point', re.search(r'x 30\.\d%\s*.\s*y 70\.\d%', pg.inner_text('[data-testid=linked-readout]')) is not None, pg.inner_text('[data-testid=linked-readout]'))
    pg.screenshot(path=SHOTS+'/linked_hover.png')
    pg.keyboard.down('Control'); pg.mouse.wheel(0,-400); pg.keyboard.up('Control'); pg.wait_for_timeout(300)
    z1=pg.inner_text('[data-testid=linked-zoom]')
    ok('linked zoom: Ctrl+scroll zooms', int(z1.strip('%'))>100, z1)
    tr=pg.evaluate("()=>[...document.querySelectorAll('[role=img][aria-label$=\" heatmap\"] > div:first-child')].map(e=>e.style.transform)")
    ok('linked zoom: all 9 maps share one transform', len(set(tr))==1 and 'scale(1)' not in tr[0], tr[:2])
    bb=panes.nth(0).bounding_box(); pg.mouse.move(bb['x']+bb['width']*0.5, bb['y']+bb['height']*0.5); pg.mouse.down(); pg.mouse.move(bb['x']+bb['width']*0.7, bb['y']+bb['height']*0.6, steps=6); pg.mouse.up(); pg.wait_for_timeout(250)
    tr2=pg.evaluate("()=>[...document.querySelectorAll('[role=img][aria-label$=\" heatmap\"] > div:first-child')].map(e=>e.style.transform)")
    ok('linked pan: drag pans every map together', len(set(tr2))==1 and tr2[0]!=tr[0], (tr[0],tr2[0]))
    pg.screenshot(path=SHOTS+'/linked_zoom.png')
    pg.get_by_role('button', name='Reset zoom').click(); pg.wait_for_timeout(200)
    ok('linked zoom: reset returns to 100%', pg.inner_text('[data-testid=linked-zoom]').strip()=='100%')
    pg.get_by_role('button', name=re.compile('Linked crosshair')).click(); panes.nth(1).hover(); pg.wait_for_timeout(200)
    ok('linked hover: can be switched off', pg.locator('[data-testid=linked-crosshair]').count()==0)
    pg.get_by_role('button', name=re.compile('Linked crosshair')).click()

    # --- one-page PDF report
    with pg.expect_download(timeout=90000) as dl: pg.get_by_role('button', name='PDF report').click()
    pdf_path=SHOTS+'/report_researcher.pdf'; dl.value.save_as(pdf_path); raw=open(pdf_path,'rb').read()
    cnt=re.search(rb'/Count (\d+)', raw)
    ok('pdf: valid one-page PDF downloaded', raw[:5]==b'%PDF-' and cnt and int(cnt.group(1))==1 and dl.value.suggested_filename.endswith('.pdf'), (dl.value.suggested_filename, len(raw), cnt.group(1) if cnt else None))
    ok('pdf: embeds the original + the heatmaps (identical maps are de-duplicated by jsPDF, hence >= 9)', raw.count(b'/Subtype /Image')>=9, raw.count(b'/Subtype /Image'))

    # explainability workspace — validates the blob-URL fix
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='Explainability', exact=True).click(); pg.wait_for_url('**/explain'); pg.wait_for_timeout(800)
    base_ok=pg.evaluate("""()=>{const i=[...document.querySelectorAll('img')].filter(e=>/original|base scene/i.test(e.alt)); return i.length>0 && i.every(e=>e.complete && e.naturalWidth>0)}""")
    ok('explain workspace: original image still loads after navigating away (blob fix)', base_ok)
    kw_=pg.evaluate("()=>[...document.querySelectorAll('[data-testid=compare-grid] > section')].map(e=>Math.round(e.getBoundingClientRect().width))")
    ok('explain studio: Compare cards are no larger than 405 px (were ~640)', len(kw_)==2 and max(kw_)<=405, kw_)
    pg.screenshot(path=SHOTS+'/explain_workspace.png')
    pg.get_by_role('button', name='LIME').click(); pg.wait_for_timeout(300)
    ok('explain workspace: method switch works', pg.get_by_text(re.compile('LIME.*Attribution')).count()>0)
    with pg.expect_download() as d: pg.get_by_role('button', name=re.compile('Download')).click()
    ok('explain workspace: heatmap PNG download works', d.value.suggested_filename.endswith('.png'), d.value.suggested_filename)
    pg.get_by_role('button', name='All nine').click(); pg.wait_for_selector('[data-testid=all-nine-grid]'); pg.wait_for_timeout(400)
    sp=pg.locator('[data-testid=all-nine-grid] [role=img]'); sp.nth(0).scroll_into_view_if_needed(); bb=sp.nth(0).bounding_box(); pg.mouse.move(bb['x']+bb['width']*0.4, bb['y']+bb['height']*0.4); pg.wait_for_timeout(250)
    ok('explain studio: All-nine view shows 9 maps with a shared crosshair', sp.count()==9 and pg.locator('[data-testid=linked-crosshair]').count()==9, (sp.count(), pg.locator('[data-testid=linked-crosshair]').count()))
    nw=pg.evaluate("()=>[...document.querySelectorAll('[data-testid=all-nine-grid] > section')].map(e=>Math.round(e.getBoundingClientRect().width))")
    ok('explain studio: All-nine cards are no larger than 305 px', len(nw)==9 and max(nw)<=305, nw)
    pg.screenshot(path=SHOTS+'/studio_all_nine.png')
    pg.get_by_role('button', name='Compare', exact=True).click(); pg.wait_for_timeout(300)
    with pg.expect_download(timeout=90000) as dl2: pg.get_by_role('button', name='PDF report').click()
    ok('explain studio: PDF report downloads', dl2.value.suggested_filename.endswith('.pdf'), dl2.value.suggested_filename)

    # performance
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='Performance', exact=True).click(); pg.wait_for_url('**/performance'); pg.wait_for_timeout(500)
    ok('model performance page renders for researcher', 'Performance' in pg.inner_text('main'))
    ok('performance: Inference configuration block removed', pg.get_by_text('Inference configuration').count()==0 and pg.get_by_text('fold_1.pth').count()==0 and pg.get_by_text('backbone.6').count()==0)

    # history
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='History', exact=True).click(); pg.wait_for_url('**/history'); pg.wait_for_timeout(1000)
    ok('history shows the saved prediction', pg.locator('main img[src^="data:image/jpeg"]').count()>=1)
    ok('history page has the Prediction History section', pg.get_by_text('Prediction History').count()>=1)
    pg.screenshot(path=SHOTS+'/history.png')

    # batch (researcher: per-image XAI)
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='Batch', exact=True).click(); pg.wait_for_url('**/batch')
    pg.set_input_files('input[type=file]',[TMP+'/t1.png',TMP+'/t2.jpg']); pg.wait_for_timeout(400)
    pg.click('button:has-text("Classify Batch")')
    pg.wait_for_function("document.querySelectorAll('img[src^=\"data:image/png;base64\"]').length>=18", timeout=180000)
    ok('batch (researcher): 2 images x 9 heatmaps', True)
    ok('batch: no prediction history on the page', pg.get_by_text('Prediction History').count()==0)
    pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS+'/batch_researcher.png', full_page=True)

    # analytics (renamed from Dashboard) with data
    navl=pg.locator('header nav[aria-label="Workspace navigation"]')
    ok('nav: "Dashboard" is gone, "Analytics" is present', navl.get_by_role('link', name='Dashboard', exact=True).count()==0 and navl.get_by_role('link', name='Analytics', exact=True).count()==1)
    navl.get_by_role('link', name='Analytics', exact=True).click(); pg.wait_for_url('**/analytics'); pg.wait_for_timeout(1800)
    ok('analytics: page title is Analytics', pg.locator('main h1').first.inner_text().strip()=='Analytics')
    ok('analytics renders 3 charts with data', pg.locator('main canvas').count()==3, pg.locator('main canvas').count())
    ok('analytics: no recent-predictions list', pg.get_by_text('Recent predictions').count()==0 and pg.locator('main img[src^="data:image/jpeg"]').count()==0 and pg.locator('main table').count()==0)
    kp=lambda: pg.get_by_test_id('analytics-kpis').inner_text()
    total0=int(re.search(r'Predictions\s+(\d+)', pg.get_by_test_id('analytics-kpis').inner_text()).group(1))
    ok('analytics: KPI total is the saved count (>=3)', total0>=3, total0)
    pg.screenshot(path=SHOTS+'/analytics.png', full_page=True)
    # min-confidence slider filters everything + chip + clear
    pg.get_by_label('Minimum confidence').fill('95'); pg.wait_for_timeout(1000)
    ok('analytics: min-confidence slider adds a chip and recomputes KPIs', pg.get_by_test_id('active-filters').count()==1 and 'Confidence ≥ 95%' in pg.get_by_test_id('active-filters').inner_text())
    pg.get_by_role('button', name='Clear all').click(); pg.wait_for_timeout(1000)
    ok('analytics: Clear all restores totals', pg.get_by_test_id('active-filters').count()==0 and int(re.search(r'Predictions\s+(\d+)', kp()).group(1))==total0)
    # time range
    pg.get_by_role('button', name='Last 24 h', exact=True).click(); pg.wait_for_timeout(900)
    ok('analytics: time-range button filters (chip shown, pressed)', 'last 24 h' in pg.get_by_test_id('active-filters').inner_text().lower() and pg.get_by_role('button', name='Last 24 h', exact=True).get_attribute('aria-pressed')=='true')
    pg.get_by_role('button', name='All saved', exact=True).click(); pg.wait_for_timeout(700)
    # click a bar in the class chart (scan along the plot), cross-filters the page
    def canvas_click_scan(testid, fracs_x, fy):
        cv=pg.get_by_test_id(testid).locator('canvas'); bb=cv.bounding_box()
        for fx in fracs_x:
            pg.mouse.move(bb['x']+bb['width']*fx, bb['y']+bb['height']*fy); pg.wait_for_timeout(80)
            cursor=pg.evaluate("(sel)=>document.querySelector(sel).style.cursor", f'[data-testid={testid}] canvas')
            if cursor=='pointer':
                pg.mouse.click(bb['x']+bb['width']*fx, bb['y']+bb['height']*fy); pg.wait_for_timeout(700); return True
        return False
    hit=canvas_click_scan('chart-classes', [0.15,0.25,0.35,0.5,0.7], 0.12)
    ok('analytics: clicking a class bar sets a class chip', hit and pg.get_by_test_id('active-filters').count()==1, hit)
    hit2=canvas_click_scan('chart-confidence', [i/40 for i in range(4,38)], 0.78)
    ok('analytics: clicking a confidence column adds a range chip', hit2 and 'Confidence ' in pg.get_by_test_id('active-filters').inner_text() and '–' in pg.get_by_test_id('active-filters').inner_text(), (hit2, pg.get_by_test_id('active-filters').inner_text() if pg.get_by_test_id('active-filters').count() else ''))
    ok('analytics: insight line names the top class of the selection', pg.get_by_test_id('analytics-insight').count()==1)
    pg.screenshot(path=SHOTS+'/analytics_filtered.png', full_page=True)
    pg.get_by_role('button', name='Clear all').click(); pg.wait_for_timeout(600)
    # chart type toggles
    pg.get_by_role('button', name='Donut', exact=True).click(); pg.wait_for_timeout(800)
    ok('analytics: donut view has a clickable legend', pg.get_by_test_id('class-legend').locator('button').count()>=1)
    pg.get_by_test_id('class-legend').locator('button').first.click(); pg.wait_for_timeout(600)
    ok('analytics: legend click filters by class', pg.get_by_test_id('active-filters').count()==1)
    pg.get_by_role('button', name='Clear all').click(); pg.wait_for_timeout(300)
    pg.screenshot(path=SHOTS+'/analytics_donut.png', full_page=True)
    pg.get_by_role('button', name='Table', exact=True).click(); pg.wait_for_timeout(500)
    ok('analytics: table view (accessible alternative) lists classes with counts', pg.get_by_test_id('class-table').locator('tbody tr').count()>=1)
    pg.get_by_role('button', name='Bars', exact=True).click(); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Avg confidence', exact=True).click(); pg.wait_for_timeout(700)
    ok('analytics: timeline metric toggle switches to average confidence', pg.get_by_role('button', name='Avg confidence', exact=True).get_attribute('aria-pressed')=='true')
    cb=pg.get_by_test_id('chart-timeline').locator('canvas').bounding_box(); pg.mouse.move(cb['x']+cb['width']*0.5, cb['y']+cb['height']*0.5); pg.wait_for_timeout(300)
    with pg.expect_download(timeout=15000) as dlc: pg.get_by_role('button', name='Download Activity over time as PNG').click()
    ok('analytics: chart PNG download works', dlc.value.suggested_filename.endswith('.png'), dlc.value.suggested_filename)
    pg.goto(BASE+'/dashboard'); pg.wait_for_url('**/analytics', timeout=8000)
    ok('old /dashboard URL redirects to /analytics', pg.url.endswith('/analytics'))

    # home
    pg.locator('header nav[aria-label="Workspace navigation"]').get_by_role('link', name='Home', exact=True).click(); pg.wait_for_url('**/home'); pg.wait_for_timeout(800)
    ok('workspace home (after predictions exist): still no recent-predictions list', pg.get_by_text('Recent predictions').count()==0 and pg.locator('main img[src^="data:image/jpeg"]').count()==0)

    # --- drag & drop anywhere, paste, command palette
    pg.evaluate(JS_FILES, 1); pg.evaluate(JS_DRAGENTER); pg.wait_for_timeout(250)
    ok('drop anywhere: overlay appears while dragging a file', pg.locator('[data-testid=drop-overlay]').count()==1)
    pg.screenshot(path=SHOTS+'/drop_overlay.png')
    pg.evaluate(JS_DROP); pg.wait_for_url('**/classify', timeout=5000); pg.wait_for_selector('img[src^="blob:"]', timeout=5000); pg.wait_for_timeout(500)
    ok('drop anywhere: one image from Home opens Classify with its preview', pg.locator('img[src^="blob:"]').count()>=1 and pg.locator('[data-testid=drop-overlay]').count()==0)
    ok('drop anywhere: toast tells you what to do next', pg.locator('[data-testid=toast]').count()>=1)
    pg.locator(NAV).get_by_role('link', name='Home', exact=True).click(); pg.wait_for_url('**/home')
    pg.evaluate(JS_FILES, 1); pg.evaluate(JS_PASTE); pg.wait_for_url('**/classify', timeout=5000); pg.wait_for_selector('img[src^="blob:"]', timeout=5000)
    ok('paste: image from the clipboard opens Classify with its preview', pg.locator('img[src^="blob:"]').count()>=1)
    pg.locator(NAV).get_by_role('link', name='Home', exact=True).click(); pg.wait_for_url('**/home')
    pg.evaluate(JS_FILES, 2); pg.evaluate(JS_DRAGENTER); pg.evaluate(JS_DROP); pg.wait_for_url('**/batch', timeout=5000); pg.wait_for_selector('text=2 images queued', timeout=5000)
    ok('drop anywhere: several images open Batch with all queued', pg.get_by_text(re.compile(r'2 images queued')).count()==1)
    pg.locator(NAV).get_by_role('link', name='Home', exact=True).click(); pg.wait_for_url('**/home')
    pg.keyboard.press('Control+k'); pg.wait_for_selector('[data-testid=command-palette]', timeout=3000)
    ok('palette: Ctrl+K opens it with researcher pages listed', pg.get_by_role('option', name=re.compile('Explainability Studio')).count()==1)
    pg.screenshot(path=SHOTS+'/palette.png')
    pg.keyboard.type('hist'); pg.keyboard.press('Enter'); pg.wait_for_url('**/history', timeout=5000); pg.wait_for_timeout(500)
    ok('palette: typing + Enter navigates and closes', pg.locator('[data-testid=command-palette]').count()==0)
    pg.get_by_role('button', name='Open command palette').click(); pg.wait_for_selector('[data-testid=command-palette]'); pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    ok('palette: header button opens it, Esc closes it', pg.locator('[data-testid=command-palette]').count()==0)

    # delete one + clear
    pg.goto(BASE+'/history'); pg.wait_for_timeout(1000)
    before=pg.locator('main img[src^="data:image/jpeg"]').count()
    pg.locator('main button[aria-label*="elete" i], main button[title*="elete" i]').first.click(); pg.wait_for_timeout(1000)
    after=pg.locator('main img[src^="data:image/jpeg"]').count()
    ok('history: delete one record', after==before-1, (before,after))
    pg.get_by_role('button', name=re.compile('Clear all',re.I)).click(); pg.get_by_role('button', name=re.compile('^(Yes|Delete|Confirm)',re.I)).first.click(); pg.wait_for_timeout(1000)
    ok('history: clear all -> empty state', pg.locator('main img[src^="data:image/jpeg"]').count()==0)

    # profile (email from backend) + persistence across reload
    pg.goto(BASE+'/profile'); pg.wait_for_timeout(800)
    ok('profile shows backend email + Researcher role', RES in pg.inner_text('main') and 'Researcher' in pg.inner_text('main'))
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1000)
    ok('session survives reload; email still shown with localStorage cleared', RES in pg.inner_text('main'))

    # theme toggle persists
    pg.get_by_label('light theme').first.click(); pg.wait_for_timeout(300)
    ok('theme toggle -> light', pg.evaluate("document.querySelector('[data-theme]').getAttribute('data-theme')")=='light')
    pg.screenshot(path=SHOTS+'/profile_light.png')
    pg.reload(); pg.wait_for_timeout(600)
    ok('theme persists after reload', pg.evaluate("document.querySelector('[data-theme]').getAttribute('data-theme')")=='light')
    pg.get_by_label('dark theme').first.click()

    # logout
    pg.get_by_role('button', name=re.compile('Sign Out',re.I)).click(); pg.wait_for_url('**/login', timeout=8000)
    pg.goto(BASE+'/dashboard'); pg.wait_for_url('**/login', timeout=8000)
    ok('logout works and protected route is locked again', '/login' in pg.url)
    ctx.close()

    # ===================== GENERAL USER =====================
    GEN=f'gen_{tag}@example.com'
    ctx,pg=newctx()
    signup_ui(pg,GEN,'general'); pg.wait_for_url('**/login', timeout=8000)
    pg.fill('input[type=email]',GEN); pg.fill('input[type=password]',PW); pg.click('button[type=submit]'); pg.wait_for_url(re.compile(r'.*/home$'), timeout=10000)
    ok('login (general) lands on /home', pg.url.endswith('/home'))
    nav=pg.inner_text('header')
    pg.keyboard.press('Control+k'); pg.wait_for_selector('[data-testid=command-palette]'); pg.keyboard.type('explain'); pg.wait_for_timeout(250)
    ok('palette (general user): researcher pages are not offered', pg.get_by_role('option', name=re.compile('Explainability Studio')).count()==0)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok('general sidebar hides Explainability + Performance', 'Explainability' not in nav and 'Performance' not in nav, nav[:200])
    for path in ('/explain','/performance'):
        pg.goto(BASE+path); pg.wait_for_timeout(800)
        ok(f'general: {path} is gated', pg.get_by_text(re.compile('Researcher access required',re.I)).count()>0)
    pg.goto(BASE+'/classify'); pg.set_input_files('input[type=file]',TMP+'/t1.png'); pg.click('button:has-text("Classify Image")')
    pg.wait_for_selector('text=/Confidence/i', timeout=60000); pg.wait_for_timeout(3000)
    ok('general classify: result but NO heatmaps', pg.locator('img[src^="data:image/png;base64"]').count()==0)
    with pg.expect_download(timeout=60000) as dl3: pg.get_by_role('button', name='PDF report').click()
    gp=SHOTS+'/report_general.pdf'; dl3.value.save_as(gp); graw=open(gp,'rb').read()
    ok('pdf (general user): one-page report without heatmaps', graw[:5]==b'%PDF-' and int(re.search(rb'/Count (\d+)', graw).group(1))==1 and graw.count(b'/Subtype /Image')==1, graw.count(b'/Subtype /Image'))
    pg.screenshot(path=SHOTS+'/classify_general.png', full_page=True)
    ctx.close()

    # ===================== GUIDED TOUR (first login) =====================
    TOURU=f'tour_{tag}@example.com'
    ctx=mkctx(tour_skip=False, viewport={'width':1366,'height':900}); pg=ctx.new_page()
    pg.on('pageerror', lambda e: issues.append(('pageerror', str(e)[:200], pg.url)))
    signup_ui(pg,TOURU,'researcher'); pg.wait_for_url('**/login', timeout=8000)
    pg.fill('input[type=email]',TOURU); pg.fill('input[type=password]',PW); pg.click('button[type=submit]'); pg.wait_for_url(re.compile(r'.*/home$'), timeout=10000)
    pg.wait_for_selector('[data-testid=guided-tour]', timeout=6000)
    ok('tour: starts by itself on the first login', 'Welcome' in pg.inner_text('[data-testid=guided-tour]'))
    pg.get_by_role('button', name='Start tour').click(); pg.wait_for_timeout(500)
    ok('tour: step 2 spotlights the upload card', 'step 2 of 6' in pg.inner_text('[data-testid=guided-tour]').lower() and pg.locator('[data-testid=guided-tour] .ring-2').count()==1)
    pg.screenshot(path=SHOTS+'/tour_step2.png')
    for _ in range(4): pg.get_by_role('button', name='Next').click(); pg.wait_for_timeout(350)
    ok('tour: reaches step 6 (shortcuts)', 'step 6 of 6' in pg.inner_text('[data-testid=guided-tour]').lower())
    pg.get_by_role('button', name='Done').click(); pg.wait_for_timeout(300)
    ok('tour: Done closes it', pg.locator('[data-testid=guided-tour]').count()==0)
    pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(2200)
    ok('tour: does not show again after being completed', pg.locator('[data-testid=guided-tour]').count()==0)
    pg.get_by_role('button', name='Take a tour').click(); pg.wait_for_selector('[data-testid=guided-tour]', timeout=3000)
    ok('tour: can be replayed from Home', 'step 1 of 6' in pg.inner_text('[data-testid=guided-tour]').lower())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    ok('tour: Esc skips it', pg.locator('[data-testid=guided-tour]').count()==0)
    pg.set_viewport_size({'width':390,'height':844}); pg.keyboard.press('Control+k'); pg.wait_for_selector('[data-testid=command-palette]'); pg.keyboard.type('tour'); pg.keyboard.press('Enter'); pg.wait_for_selector('[data-testid=guided-tour]', timeout=3000); pg.wait_for_timeout(600)
    tb=pg.locator('[data-testid=guided-tour] [role=dialog]').bounding_box()
    ok('tour (phone): card stays inside the viewport', tb and tb['x']>=0 and tb['y']>=0 and tb['x']+tb['width']<=390 and tb['y']+tb['height']<=844, tb)
    pg.screenshot(path=SHOTS+'/tour_phone.png')
    ctx.close()

    # ===================== LANDING HERO =====================
    ctx=mkctx(viewport={'width':1366,'height':900}); pg=ctx.new_page()
    pg.on('pageerror', lambda e: issues.append(('pageerror', str(e)[:200], pg.url)))
    pg.goto(BASE+'/'); pg.wait_for_selector('[data-testid=orbit-globe]'); pg.wait_for_timeout(1800)
    inked=pg.evaluate("()=>{const c=document.querySelector('[data-testid=orbit-globe]');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)n++;return [n,c.clientWidth,c.clientHeight]}")
    ok('landing: orbit globe canvas is drawn', inked[0]>5000 and inked[1]>200 and inked[2]>200, inked)
    a=pg.evaluate("()=>document.querySelector('[data-testid=orbit-globe]').toDataURL()"); pg.wait_for_timeout(700)
    b2=pg.evaluate("()=>document.querySelector('[data-testid=orbit-globe]').toDataURL()")
    ok('landing: globe is animating (frames differ)', a!=b2)
    pg.screenshot(path=SHOTS+'/landing_hero.png')
    pg.get_by_text('Validation accuracy').first.scroll_into_view_if_needed(); pg.wait_for_timeout(2000)
    ok('landing: benchmark numbers count up to the verified values', pg.get_by_text('98.37').count()>=1 and pg.get_by_text('98.47').count()>=1 and pg.get_by_text('46', exact=True).count()>=1)
    ctx.close()
    ctx=mkctx(viewport={'width':1366,'height':900}, reduced_motion='reduce'); pg=ctx.new_page(); pg.goto(BASE+'/'); pg.wait_for_selector('[data-testid=orbit-globe]'); pg.wait_for_timeout(1000)
    r1=pg.evaluate("()=>document.querySelector('[data-testid=orbit-globe]').toDataURL()"); pg.wait_for_timeout(700); r2=pg.evaluate("()=>document.querySelector('[data-testid=orbit-globe]').toDataURL()")
    ok('landing (reduced motion): globe is a still frame', r1==r2 and len(r1)>5000)
    ctx.close()

    # ===================== RESPONSIVE =====================
    ctx,pg=newctx(); login_ui(pg,RES); pg.wait_for_url(re.compile(r'.*/home$'), timeout=10000); ctx.storage_state(path=TMP+'/state.json'); ctx.close()
    VIEWPORTS={'small-phone':(320,640),'mobile':(390,844),'tablet':(820,1180),'small-laptop':(1024,768),'laptop':(1366,768),'large-desktop':(1920,1080)}
    for name,(w,h) in VIEWPORTS.items():
        ctx=mkctx(viewport={'width':w,'height':h}, storage_state=TMP+'/state.json'); pg=ctx.new_page()
        pg.on('pageerror', lambda e: issues.append(('pageerror', str(e)[:200], pg.url)))
        for path in ('/','/platform','/explainability','/research','/methodology','/learn','/about','/login','/signup','/analytics','/classify','/batch','/history','/profile','/home','/performance'):
            pg.goto(BASE+path); pg.wait_for_timeout(600)
            overflow=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(f'{name} {w}px {path}: no horizontal overflow', overflow<=1, f'overflow={overflow}px')
            # nothing sticks out of the viewport on the right (clipped content)
            off=pg.evaluate("(w)=>[...document.querySelectorAll('main *, header *, form *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>w+2&&getComputedStyle(e).position!=='fixed'&&!e.closest('.overflow-x-auto,.overflow-auto,.overflow-hidden,[aria-hidden=true],canvas')}).length", w)
            ok(f'{name} {w}px {path}: no element pokes past the right edge', off==0, off)
            if path in ('/','/classify','/analytics','/login'): pg.screenshot(path=SHOTS+f'/{name}_{path.strip("/") or "landing"}.png')
        if w<1024:
            pg.goto(BASE+'/analytics'); pg.wait_for_timeout(500)
            pg.get_by_label('Open navigation menu').click(); pg.wait_for_timeout(400)
            ok(f'{name}: navigation menu opens with all links', pg.locator('nav[aria-label="Workspace navigation (menu)"] a').count()>=7)
            if name=='mobile': pg.screenshot(path=SHOTS+'/mobile_menu.png')
        small=pg.evaluate("document.documentElement.clientWidth")
        ok(f'{name}: root font-size is {"15" if w<768 or w>=1920 else "14"}px', pg.evaluate("getComputedStyle(document.documentElement).fontSize")==("15px" if w<768 or w>=1920 else "14px"))
        ctx.close()

    # ===================== INTRO ANIMATION =====================
    c=b.new_context(viewport={'width':1366,'height':800}); q=c.new_page(); q.goto(BASE+'/', wait_until='domcontentloaded')
    q.wait_for_selector('[data-testid=intro-splash]', timeout=5000)
    ok('intro: plays on a fresh load with title + skip button', 'LAND INTELLIGENCE' in q.inner_text('[data-testid=intro-splash]') and q.get_by_role('button', name='Skip intro').count()==1)
    q.wait_for_selector('[data-testid=intro-splash]', state='detached', timeout=8000)
    ok('intro: ends by itself', q.locator('[data-testid=intro-splash]').count()==0)
    q.evaluate("document.querySelector('a[href=\"/platform\"]').click()"); q.wait_for_timeout(600)
    ok('intro: not replayed on in-app navigation', q.locator('[data-testid=intro-splash]').count()==0)
    q.reload(wait_until='domcontentloaded'); q.wait_for_selector('[data-testid=intro-splash]', timeout=5000)
    ok('intro: replays on refresh', True)
    q.get_by_role('button', name='Skip intro').click(); q.wait_for_selector('[data-testid=intro-splash]', state='detached', timeout=3000)
    ok('intro: Skip dismisses and page scroll is restored', q.evaluate("document.body.style.overflow")=='')
    c.close()
    c=b.new_context(reduced_motion='reduce'); q=c.new_page(); q.goto(BASE+'/'); q.wait_for_timeout(800)
    ok('intro: skipped when the user prefers reduced motion', q.locator('[data-testid=intro-splash]').count()==0)
    c.close()
    b.close()

# issues summary (dedupe)
seen={}; 
for k,t,u in issues: seen.setdefault((k,t[:120]),u)
print('\n--- runtime issues (excluding sandbox-blocked external hosts) ---')
for (k,t),u in seen.items(): print(k,'|',t,'|',u)
print(f"\n{sum(1 for _,c in results if c)} passed, {sum(1 for _,c in results if not c)} failed")
