"""Synthetic Focalboard and Kaneo pages for local development and E2E tests."""
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

from dummy.sessions import LONG_POST, PRIVATE_POST, PUBLIC_POST, UNSAFE_POST

FOCALBOARD_JS = f'''
const CARDS = [
  {{
    id: 'fb-card-1',
    column: 'In Progress',
    title: 'DEMO-1 修复个人预览显示',
    propUrl: 'http://jira.localhost:4180/jira/browse/DEMO-1?focusedCommentId=1#comment-1',
    bodyLinks: [
      {{ label: 'DEMO-1 原票', href: 'http://jira.localhost:4180/jira/browse/DEMO-1' }},
      {{ label: 'Mattermost 公开结论', href: 'http://mattermost.localhost:4181/demo/pl/{PUBLIC_POST}' }},
    ],
    notes: '参考 DEMO-1 和上面讨论，完成后更新状态。',
  }},
  {{
    id: 'fb-card-2',
    column: 'In Progress',
    title: '受限票据与跨权限验证',
    propUrl: '',
    bodyLinks: [
      {{ label: 'DEMO-2 受限票据', href: 'http://jira.localhost:4180/jira/browse/DEMO-2' }},
      {{ label: 'Mattermost 受限频道', href: 'http://mattermost.localhost:4181/demo/pl/{PRIVATE_POST}' }},
    ],
    extraInputUrl: 'http://jira.localhost:4180/jira/browse/DEMO-3',
    notes: '用于验证 Alice/Bob 权限隔离。',
  }},
  {{
    id: 'fb-card-3',
    column: 'Backlog',
    title: '普通本地任务 OTHER-99',
    propUrl: '',
    bodyLinks: [],
    notes: '未关联 Jira 或 Mattermost，不应触发外部读取。',
  }},
];

const boardEl = document.getElementById('fb-board');
const modalRoot = document.getElementById('fb-modal-root');

function openDetail(card) {{
  modalRoot.innerHTML = '';
  const dialogWrap = document.createElement('div');
  dialogWrap.className = 'CardDialog';
  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'dialog');
  const detail = document.createElement('div');
  detail.className = 'CardDetail';

  const head = document.createElement('div');
  head.className = 'detail-head';
  const title = document.createElement('h2');
  title.textContent = card.title;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.className = 'close-btn';
  close.addEventListener('click', () => {{ modalRoot.innerHTML = ''; }});
  head.append(title, close);
  detail.append(head);

  if (card.propUrl) {{
    const prop = document.createElement('div');
    prop.className = 'octo-propertyvalue';
    const a = document.createElement('a');
    a.href = card.propUrl;
    a.textContent = card.propUrl;
    prop.append(a);
    detail.append(prop);
  }}

  if (card.extraInputUrl !== undefined) {{
    const label = document.createElement('label');
    label.textContent = 'Extra URL property ';
    const input = document.createElement('input');
    input.type = 'url';
    input.id = 'fb-extra-url';
    input.value = card.extraInputUrl;
    label.append(input);
    detail.append(label);
  }}

  const content = document.createElement('div');
  content.className = 'octo-contentblock';
  const p = document.createElement('p');
  p.textContent = card.notes;
  content.append(p);
  for (const link of card.bodyLinks) {{
    const row = document.createElement('p');
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    row.append(a);
    content.append(row);
  }}
  detail.append(content);
  dialog.append(detail);
  dialogWrap.append(dialog);
  modalRoot.append(dialogWrap);
}}

for (const colName of ['Backlog', 'In Progress']) {{
  const col = document.createElement('section');
  col.className = 'kanbanColumn';
  const h = document.createElement('h2');
  h.textContent = colName;
  col.append(h);
  for (const card of CARDS.filter(c => c.column === colName)) {{
    const el = document.createElement('article');
    el.className = 'KanbanCard octo-card';
    el.dataset.cardId = card.id;
    const title = document.createElement('div');
    title.className = 'cardTitle';
    title.textContent = card.title;
    el.append(title);
    if (card.propUrl) {{
      const prop = document.createElement('div');
      prop.className = 'cardProperties';
      const a = document.createElement('a');
      a.href = card.propUrl;
      a.textContent = 'Jira link';
      prop.append(a);
      el.append(prop);
    }}
    el.addEventListener('click', () => openDetail(card));
    col.append(el);
  }}
  boardEl.append(col);
}}
'''

KANEO_JS = f'''
const BASE = '/dashboard/workspace/ws1/project/p1';
const TASKS = [
  {{
    id: '1',
    key: 'KAN-1',
    column: 'in-progress',
    title: '排查同步延迟 DEMO-1',
    links: [
      {{ label: 'DEMO-1', href: 'http://jira.localhost:4180/jira/browse/DEMO-1' }},
      {{ label: '公开消息', href: 'http://mattermost.localhost:4181/demo/pl/{PUBLIC_POST}' }},
    ],
    editorText: '详见 http://jira.localhost:4180/jira/browse/DEMO-1 与讨论记录。',
  }},
  {{
    id: '2',
    key: 'KAN-2',
    column: 'in-progress',
    title: '安全渲染与长消息验证',
    links: [
      {{ label: 'XSS 样本消息', href: 'http://mattermost.localhost:4181/demo/pl/{UNSAFE_POST}' }},
      {{ label: '长消息样本', href: 'http://mattermost.localhost:4181/demo/pl/{LONG_POST}' }},
    ],
    editorText: '请检查安全格式与截断提示。',
  }},
  {{
    id: '3',
    key: 'DEMO-999',
    column: 'todo',
    title: '纯 Kaneo 本地任务（自身任务号恰好同前缀）',
    links: [],
    editorText: '此任务没有关联任何外部链接。',
  }},
];

const app = document.getElementById('kaneo-app');

function navigate(path) {{
  if (location.pathname !== path) history.pushState({{}}, '', path);
  render();
}}

function renderTaskBody(container, task) {{
  const key = document.createElement('span');
  key.dataset.testid = 'task-key';
  key.textContent = task.key;
  const h2 = document.createElement('h2');
  h2.textContent = task.title;
  container.append(key, h2);

  const editor = document.createElement('div');
  editor.className = 'ProseMirror';
  editor.contentEditable = 'true';
  editor.setAttribute('role', 'textbox');
  editor.textContent = task.editorText;
  container.append(editor);

  const list = document.createElement('div');
  list.className = 'task-links';
  for (const link of task.links) {{
    const p = document.createElement('p');
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    p.append(a);
    list.append(p);
  }}
  container.append(list);
}}

function openModal(task) {{
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.className = 'kaneo-sheet';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close sheet';
  close.addEventListener('click', () => dialog.remove());
  dialog.append(close);
  renderTaskBody(dialog, task);
  document.body.append(dialog);
}}

function render() {{
  app.innerHTML = '';
  const taskMatch = /\\/task\\/([^/]+)$/.exec(location.pathname);
  if (taskMatch) {{
    const task = TASKS.find(t => t.id === taskMatch[1]) || TASKS[0];
    const main = document.createElement('main');
    main.dataset.testid = 'task-detail';
    const back = document.createElement('a');
    back.href = BASE + '/board';
    back.textContent = '← Back to board';
    back.addEventListener('click', event => {{ event.preventDefault(); navigate(BASE + '/board'); }});
    main.append(back);
    renderTaskBody(main, task);
    app.append(main);
    return;
  }}

  const board = document.createElement('div');
  board.className = 'kaneo-board';
  for (const colName of ['todo', 'in-progress']) {{
    const col = document.createElement('section');
    col.className = 'kaneo-column';
    const h = document.createElement('h2');
    h.textContent = colName;
    col.append(h);
    for (const task of TASKS.filter(t => t.column === colName)) {{
      const card = document.createElement('div');
      card.dataset.testid = 'task-card';
      card.dataset.taskId = task.id;
      card.className = 'rounded border p-3';
      const key = document.createElement('span');
      key.dataset.testid = 'task-key';
      key.textContent = task.key;
      const titleLink = document.createElement('a');
      titleLink.href = BASE + '/task/' + task.id;
      titleLink.textContent = task.title;
      titleLink.addEventListener('click', event => {{ event.preventDefault(); navigate(BASE + '/task/' + task.id); }});
      const sheetBtn = document.createElement('button');
      sheetBtn.type = 'button';
      sheetBtn.textContent = 'Quick sheet';
      sheetBtn.addEventListener('click', event => {{ event.stopPropagation(); openModal(task); }});
      card.append(key, ' ', titleLink, ' ', sheetBtn);
      col.append(card);
    }}
    board.append(col);
  }}
  app.append(board);
}}

window.addEventListener('popstate', render);
if (!location.pathname.startsWith('/dashboard/')) history.replaceState({{}}, '', BASE + '/board');
render();
'''

STYLE_CSS = '''
body { font: 14px system-ui, sans-serif; margin: 0; background: #f5f7f9; color: #1d2733; }
header { padding: 14px 20px; background: #1e2d3b; color: white; font-weight: 700; }
#fb-board, .kaneo-board { display: grid; grid-template-columns: repeat(2, minmax(260px, 1fr)); gap: 16px; padding: 20px; }
.kanbanColumn, .kaneo-column { background: #e9eef3; border-radius: 10px; padding: 12px; }
.KanbanCard, [data-testid="task-card"] { background: white; border: 1px solid #d2dbe4; border-radius: 8px; padding: 12px; margin-bottom: 10px; cursor: pointer; }
.CardDialog, .kaneo-sheet { position: fixed; inset: 40px; background: white; border: 1px solid #b8c5d0; border-radius: 12px; padding: 20px; overflow: auto; box-shadow: 0 20px 50px rgba(0,0,0,.22); z-index: 100; }
main[data-testid="task-detail"] { max-width: 760px; margin: 24px auto; background: white; padding: 24px; border-radius: 12px; border: 1px solid #d2dbe4; }
.ProseMirror { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; min-height: 60px; margin: 12px 0; }
'''


def _html(title: str, body: str, script: str | None = None) -> HTMLResponse:
    tag = f'<script src="{script}" defer></script>' if script else ''
    return HTMLResponse(
        f'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>{title}</title>'
        f'<link rel="stylesheet" href="/assets/boards.css"></head><body>{body}{tag}</body></html>'
    )


def create_app() -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware('http')
    async def headers(request: Request, call_next):
        response = await call_next(request)
        response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; frame-ancestors 'none'"
        return response

    @app.get('/health')
    async def health():
        return JSONResponse({'ready': True})

    @app.get('/assets/boards.css')
    async def css():
        return Response(STYLE_CSS, media_type='text/css')

    @app.get('/assets/focalboard.js')
    async def focalboard_js():
        return Response(FOCALBOARD_JS, media_type='text/javascript')

    @app.get('/assets/kaneo.js')
    async def kaneo_js():
        return Response(KANEO_JS, media_type='text/javascript')

    @app.get('/{full_path:path}')
    async def page(full_path: str, request: Request):
        host = (request.headers.get('host') or '').split(':')[0].lower()
        if host == 'focalboard.localhost' or full_path.startswith('focalboard'):
            return _html(
                'Focalboard Demo',
                '<header>Focalboard Demo</header><div id="fb-board" class="octo-board"></div><div id="fb-modal-root"></div>',
                '/assets/focalboard.js',
            )
        if host == 'kaneo.localhost' or full_path.startswith('kaneo'):
            return _html('Kaneo Demo', '<header>Kaneo Demo</header><div id="kaneo-app"></div>', '/assets/kaneo.js')
        return _html(
            'Untrusted Demo',
            '<main><h1>Untrusted Site</h1><a href="http://jira.localhost:4180/jira/browse/DEMO-1">DEMO-1</a></main>',
        )

    return app
