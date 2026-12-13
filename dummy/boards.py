"""Synthetic Focalboard (v7.11.4 DOM) and Kaneo (v2.52.0 DOM) pages for local development and E2E tests."""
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

const boardEl = document.getElementById('mainBoardBody');
const modalRoot = document.getElementById('focalboard-root-portal');

function openDetail(card) {{
  modalRoot.innerHTML = '';
  const dialogBack = document.createElement('div');
  dialogBack.className = 'Dialog dialog-back cardDialog size--medium';
  const wrapper = document.createElement('div');
  wrapper.className = 'wrapper';
  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'dialog');

  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.className = 'IconButton dialog__close';
  close.addEventListener('click', () => {{ modalRoot.innerHTML = ''; }});
  dialog.append(close);

  // Focalboard v7.11.4 renders TWO sibling .CardDetail sections inside div[role="dialog"].dialog.
  const firstDetail = document.createElement('div');
  firstDetail.className = 'CardDetail';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'EditableAreaWrap';
  const titleArea = document.createElement('textarea');
  titleArea.className = 'EditableArea Editable title';
  titleArea.value = card.title;
  titleWrap.append(titleArea);
  firstDetail.append(titleWrap);

  const props = document.createElement('div');
  props.className = 'octo-propertylist CardDetailProperties';
  if (card.propUrl) {{
    const row = document.createElement('div');
    row.className = 'octo-propertyrow';
    const val = document.createElement('div');
    val.className = 'octo-propertyvalue';
    const a = document.createElement('a');
    a.href = card.propUrl;
    a.textContent = card.propUrl;
    val.append(a);
    row.append(val);
    props.append(row);
  }}
  if (card.extraInputUrl !== undefined) {{
    const row = document.createElement('div');
    row.className = 'octo-propertyrow';
    const label = document.createElement('label');
    label.textContent = 'Extra URL property ';
    const input = document.createElement('input');
    input.type = 'url';
    input.id = 'fb-extra-url';
    input.value = card.extraInputUrl;
    label.append(input);
    row.append(label);
    props.append(row);
  }}
  firstDetail.append(props);

  const secondDetail = document.createElement('div');
  secondDetail.className = 'CardDetail CardDetail--fullwidth content-blocks';
  const content = document.createElement('div');
  content.className = 'octo-content';
  const block = document.createElement('div');
  block.className = 'ContentBlock octo-block';
  const editor = document.createElement('div');
  editor.className = 'MarkdownEditor octo-editor';
  const preview = document.createElement('div');
  preview.dataset.testid = 'preview-element';
  preview.className = 'octo-editor-preview';
  const p = document.createElement('p');
  p.textContent = card.notes;
  preview.append(p);
  for (const link of card.bodyLinks) {{
    const row = document.createElement('p');
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    row.append(a);
    preview.append(row);
  }}
  editor.append(preview);
  block.append(editor);
  content.append(block);
  const menu = document.createElement('div');
  menu.className = 'CardDetailContentsMenu content add-content';
  secondDetail.append(content, menu);

  dialog.append(firstDetail, secondDetail);
  wrapper.append(dialog);
  dialogBack.append(wrapper);
  modalRoot.append(dialogBack);
}}

for (const colName of ['Backlog', 'In Progress']) {{
  const col = document.createElement('section');
  col.className = 'octo-board-column';
  const h = document.createElement('h2');
  h.textContent = colName;
  col.append(h);
  for (const card of CARDS.filter(c => c.column === colName)) {{
    const el = document.createElement('div');
    el.className = 'KanbanCard false';
    el.draggable = true;
    el.dataset.cardId = card.id;
    const header = document.createElement('div');
    header.className = 'octo-icontitle';
    const title = document.createElement('div');
    title.className = 'octo-titletext';
    title.textContent = card.title;
    header.append(title);
    el.append(header);
    if (card.propUrl) {{
      const prop = document.createElement('div');
      prop.className = 'octo-propertyvalue octo-propertyvalue--readonly';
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

function navigate(pathWithQuery) {{
  if (location.pathname + location.search !== pathWithQuery) history.pushState({{}}, '', pathWithQuery);
  render();
}}

function renderSharedTaskColumn(task) {{
  const col = document.createElement('div');
  col.className = 'kaneo-detail-column';

  const titleInput = document.createElement('textarea');
  titleInput.name = 'title';
  titleInput.dataset.taskAction = 'title';
  titleInput.value = task.title;
  col.append(titleInput);

  const descSection = document.createElement('section');
  descSection.dataset.taskAction = 'description';
  descSection.className = 'kaneo-tiptap-shell';
  const content = document.createElement('div');
  content.className = 'kaneo-tiptap-content';
  const editor = document.createElement('div');
  editor.className = 'tiptap ProseMirror kaneo-tiptap-prose';
  editor.contentEditable = 'true';
  editor.setAttribute('role', 'textbox');
  editor.textContent = task.editorText;
  content.append(editor);
  for (const link of task.links) {{
    const p = document.createElement('p');
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    p.append(a);
    content.append(p);
  }}
  descSection.append(content);
  col.append(descSection);

  const activity = document.createElement('section');
  activity.className = 'kaneo-activity';
  activity.textContent = 'Activity';
  col.append(activity);
  return col;
}}

function renderSheet(task) {{
  const sheet = document.createElement('div');
  sheet.setAttribute('role', 'dialog');
  sheet.dataset.slot = 'sheet-popup';
  sheet.className = 'kaneo-sheet';

  const topbar = document.createElement('div');
  topbar.className = 'sheet-head';
  const keyBtn = document.createElement('button');
  keyBtn.type = 'button';
  keyBtn.dataset.slot = 'tooltip-trigger';
  keyBtn.className = 'font-mono';
  keyBtn.textContent = task.key;
  const fullPageBtn = document.createElement('button');
  fullPageBtn.type = 'button';
  fullPageBtn.textContent = 'Open full page';
  fullPageBtn.addEventListener('click', () => navigate(BASE + '/task/' + task.id));
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close sheet';
  close.addEventListener('click', () => navigate(BASE + '/board'));
  topbar.append(keyBtn, fullPageBtn, close);

  const layout = document.createElement('div');
  layout.className = 'sheet-layout';
  const scrollCol = document.createElement('div');
  scrollCol.className = 'sheet-main';
  scrollCol.append(renderSharedTaskColumn(task));
  const sidebar = document.createElement('aside');
  sidebar.className = 'sheet-sidebar';
  sidebar.textContent = 'Properties';
  layout.append(scrollCol, sidebar);

  sheet.append(topbar, layout);
  return sheet;
}}

function render() {{
  app.innerHTML = '';
  const main = document.createElement('main');
  main.dataset.slot = 'sidebar-inset';

  const taskMatch = /\\/task\\/([^/]+)$/.exec(location.pathname);
  if (taskMatch) {{
    const task = TASKS.find(t => t.id === taskMatch[1]) || TASKS[0];
    const view = document.createElement('div');
    view.dataset.taskView = 'true';
    const header = document.createElement('header');
    const back = document.createElement('a');
    back.href = BASE + '/board';
    back.textContent = '← Back to board';
    back.addEventListener('click', event => {{ event.preventDefault(); navigate(BASE + '/board'); }});
    const keyTrigger = document.createElement('button');
    keyTrigger.type = 'button';
    keyTrigger.dataset.slot = 'menu-trigger';
    const keySpan = document.createElement('span');
    keySpan.className = 'truncate';
    keySpan.textContent = task.key;
    keyTrigger.append(keySpan);
    header.append(back, ' ', keyTrigger);
    view.append(header, renderSharedTaskColumn(task));
    main.append(view);
    app.append(main);
    return;
  }}

  const board = document.createElement('div');
  board.className = 'kaneo-board';
  for (const colName of ['todo', 'in-progress']) {{
    const col = document.createElement('section');
    col.className = 'bg-board-lane';
    const h = document.createElement('h2');
    h.textContent = colName;
    col.append(h);
    for (const task of TASKS.filter(t => t.column === colName)) {{
      const sortable = document.createElement('div');
      sortable.dataset.kaneoSortable = 'true';
      sortable.dataset.taskId = task.id;
      sortable.dataset.shortcutSurface = 'true';
      sortable.setAttribute('role', 'button');
      sortable.setAttribute('aria-roledescription', 'sortable');
      sortable.tabIndex = 0;

      const cardBox = document.createElement('div');
      cardBox.dataset.slot = 'context-menu-trigger';
      cardBox.className = 'bg-board-card';
      const key = document.createElement('span');
      key.className = 'truncate font-mono text-[11px] leading-3.5 text-board-id';
      key.textContent = task.key;
      const title = document.createElement('div');
      title.className = 'font-medium text-board-title';
      title.textContent = task.title;
      cardBox.append(key, title);
      sortable.append(cardBox);
      sortable.addEventListener('click', () => navigate(BASE + '/board?taskId=' + task.id));
      col.append(sortable);
    }}
    board.append(col);
  }}
  main.append(board);
  app.append(main);

  const sheetTaskId = new URLSearchParams(location.search).get('taskId');
  if (sheetTaskId) {{
    const task = TASKS.find(t => t.id === sheetTaskId);
    if (task) document.body.querySelectorAll('[data-slot="sheet-popup"]').forEach(n => n.remove()), app.append(renderSheet(task));
  }}
}}

window.addEventListener('popstate', render);
if (!location.pathname.startsWith('/dashboard/')) history.replaceState({{}}, '', BASE + '/board');
render();
'''

STYLE_CSS = '''
body { font: 14px system-ui, sans-serif; margin: 0; background: #f5f7f9; color: #1d2733; }
header { padding: 14px 20px; background: #1e2d3b; color: white; font-weight: 700; }
#mainBoardBody, .kaneo-board { display: grid; grid-template-columns: repeat(2, minmax(260px, 1fr)); gap: 16px; padding: 20px; }
.octo-board-column, .bg-board-lane { background: #e9eef3; border-radius: 10px; padding: 12px; }
.KanbanCard, .bg-board-card { background: white; border: 1px solid #d2dbe4; border-radius: 8px; padding: 12px; margin-bottom: 10px; cursor: pointer; }
.cardDialog { position: fixed; inset: 0; background: rgba(0,0,0,.25); z-index: 100; }
.cardDialog .dialog, .kaneo-sheet { position: fixed; inset: 40px; background: white; border: 1px solid #b8c5d0; border-radius: 12px; padding: 20px; overflow: auto; box-shadow: 0 20px 50px rgba(0,0,0,.22); z-index: 101; }
.sheet-layout { display: flex; gap: 16px; }
.sheet-main { flex: 1; }
.sheet-sidebar { width: 200px; border-left: 1px solid #e2e8f0; padding-left: 12px; }
[data-task-view="true"] { max-width: 760px; margin: 24px auto; background: white; padding: 24px; border-radius: 12px; border: 1px solid #d2dbe4; }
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
                '<header>Focalboard Demo</header><div class="Kanban"><div id="mainBoardBody" class="octo-board-body"></div></div><div id="focalboard-root-portal"></div>',
                '/assets/focalboard.js',
            )
        if host == 'kaneo.localhost' or full_path.startswith('kaneo'):
            return _html('Kaneo Demo', '<header>Kaneo Demo</header><div id="kaneo-app"></div>', '/assets/kaneo.js')
        return _html(
            'Untrusted Demo',
            '<main><h1>Untrusted Site</h1><a href="http://jira.localhost:4180/jira/browse/DEMO-1">DEMO-1</a></main>',
        )

    return app
