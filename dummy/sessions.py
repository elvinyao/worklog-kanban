"""All content in this module is synthetic; never import it into production."""
import asyncio
import base64
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import html
import os
from pathlib import Path
import secrets
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, ConfigDict, Field

PUBLIC_POST = 'a' * 26
PRIVATE_POST = 'b' * 26
LONG_POST = 'l' * 26
UNSAFE_POST = 'x' * 26
AUTHOR = 'u' * 26
PUBLIC_CHANNEL = 'c' * 26
PRIVATE_CHANNEL = 'p' * 26
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=')

ISSUES = {
    'DEMO-1': {'summary': '验证个人预览与共享工作记录', 'assignee': {'name':'demo-author','displayName':'模拟担当者'}, 'status': {'name':'In Progress'}},
    'DEMO-2': {'summary': 'ALICE_ONLY_MARKER：模拟受限票据', 'assignee': {'name':'alice','displayName':'Alice'}, 'status': {'name':'Open'}},
    'DEMO-3': {'summary': '没有评论和担当者的模拟票据', 'assignee': None, 'status': {'name':'Open'}},
}


def visible_comments(key: str, identity: str):
    if key == 'DEMO-3':
        return []
    start = datetime(2026, 9, 18, tzinfo=timezone.utc)
    result = []
    for index in range(1, 55):
        if index == 54 and identity != 'alice':
            continue
        created = (start + timedelta(minutes=index)).isoformat()
        result.append({
            'id': str(index), 'author': {'name':'demo-author','displayName':'模拟作者'},
            'body': 'ALICE_ONLY_MARKER：最新的受限模拟评论' if index == 54 else f'第 {index} 条模拟评论',
            'created': created,
            'updated': (start + timedelta(days=2)).isoformat() if index == 1 else created,
        })
    return result


POSTS = {
    PUBLIC_POST: {'message': '**模拟消息**：请在看板更新共享笔记。\n\n- 核对评论分页\n- 保留草稿', 'channel_id': PUBLIC_CHANNEL},
    PRIVATE_POST: {'message': 'ALICE_ONLY_MARKER：模拟受限频道消息', 'channel_id': PRIVATE_CHANNEL},
    LONG_POST: {'message': '这是一条需要截断的模拟长消息。' * 100, 'channel_id': PUBLIC_CHANNEL},
    UNSAFE_POST: {'message': '<script>window.__xss=1</script>\n![remote](http://untrusted.localhost:4190/pixel)\n[bad](javascript:alert(1))\n**保留安全格式**', 'channel_id': PUBLIC_CHANNEL},
}


def post_data(post_id: str):
    return {'id': post_id, 'user_id': AUTHOR, 'create_at': 1789689600000,
            'update_at': 1789689600000, 'root_id': '', **POSTS[post_id]}


class IdentityInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    identity: Literal['alice', 'bob', 'none']


class FaultInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    fault: Literal['none','unauthorized','forbidden','not-found','rate-limit','login-html','html','malformed','redirect','delay','connection','avatar-failure','pagination-stall','missing-user','missing-channel']
    delay_ms: int = Field(default=500, ge=0, le=10000)
    page_size: int = Field(default=7, ge=1, le=50)


@dataclass
class Session:
    identity: str
    fault: FaultInput = field(default_factory=lambda: FaultInput(fault='none'))


def error(status: int):
    return JSONResponse({'error':'resource_unavailable' if status in (403,404) else 'request_failed'}, status_code=status)



def document_shell(kind: str, prefix: str, body: str):
    controls = f'{prefix}/__dummy'
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Worklog</title><link rel="stylesheet" href="{controls}/style.css"></head><body>
<main data-kind="{html.escape(kind, quote=True)}">
<p class="badge" data-i18n="dummy.environment">模拟环境 · {html.escape(kind)}</p>{body}
</main><script src="{controls}/controls.js" type="module"></script></body></html>'''


def service(kind: str, prefix: str, default_origin: str):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    origin = os.environ.get('WORKLOG_DUMMY_ORIGIN', default_origin)
    hostname = urlsplit(origin).netloc
    cookie_name = f'worklog_dummy_{kind}'
    sessions: dict[str, Session] = {}
    requests: list[dict] = []
    control_requests: list[dict] = []
    controls = f'{prefix}/__dummy'
    api_prefix = f'{prefix}/rest/api/2/' if kind == 'jira' else '/api/v4/'

    def current(request: Request):
        return sessions.get(request.cookies.get(cookie_name, ''))

    app.state.current_session = current

    @app.middleware('http')
    async def boundary(request: Request, call_next):
        path = request.url.path
        response = None
        if request.headers.get('host') != hostname:
            response = error(403)
        elif path.startswith(controls) and request.method not in ('GET','HEAD'):
            if request.headers.get('origin') != origin:
                response = error(403)
            elif request.headers.get('content-type', '').split(';')[0].strip() != 'application/json':
                response = error(415)
            if response is None:
                control_requests.append({'method':request.method, 'path':path})
                del control_requests[:-1000]
        if response is None and path.startswith(api_prefix):
            requests.append({'method': request.method, 'path': path})
            del requests[:-1000]
            session = current(request)
            if 'user' in request.query_params or 'identity' in request.query_params or 'x-dummy-user' in request.headers:
                response = error(400)
            elif session is None:
                response = error(401)
            elif request.method == 'GET':
                fault = session.fault.fault
                code = {'unauthorized':401, 'forbidden':403, 'not-found':404, 'rate-limit':429}.get(fault)
                if code:
                    response = error(code)
                    if code == 429:
                        response.headers['Retry-After'] = '2'
                elif fault in ('html','login-html'):
                    response = HTMLResponse('<html><title>模拟登录</title><body>模拟环境：登录已过期</body></html>' if fault == 'login-html' else '<html>模拟非 JSON 页面</html>')
                elif fault == 'malformed':
                    response = Response('{invalid', media_type='application/json')
                elif fault == 'redirect':
                    response = RedirectResponse('http://untrusted.localhost:4190/sentinel', status_code=302)
                elif fault == 'delay':
                    await asyncio.sleep(session.fault.delay_ms / 1000)
                    if current(request) is None:
                        response = error(401)
                elif fault == 'connection':
                    # A truncated synthetic response causes a real transport error.
                    response = Response('{', headers={'Content-Length':'20'}, media_type='application/json')
        if response is None:
            response = await call_next(request)
        response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'"
        return response

    @app.get('/')
    async def root():
        return RedirectResponse(controls + '/')

    @app.get(controls + '/', response_class=HTMLResponse)
    async def control_page(request: Request):
        session = current(request)
        who = html.escape(session.identity) if session else '<span data-i18n="dummy.signedOut">未登录</span>'
        fault_labels = [('dummy.fault.none','正常响应'),('dummy.fault.unauthorized','登录已过期'),('dummy.fault.forbidden','禁止访问'),('dummy.fault.notFound','资源不存在'),('dummy.fault.rateLimited','请求限流'),('dummy.fault.loginHtml','返回登录页面'),('dummy.fault.html','返回 HTML'),('dummy.fault.malformed','无效 JSON'),('dummy.fault.redirect','外站重定向'),('dummy.fault.delay','响应延迟'),('dummy.fault.connection','连接中断'),('dummy.fault.avatarFailure','头像读取失败'),('dummy.fault.paginationStall','分页停滞'),('dummy.fault.missingUser','缺少用户信息'),('dummy.fault.missingChannel','缺少频道信息')]
        faults = ''.join(f'<option value="{value}" data-i18n="{label_key}">{label}</option>' for value, (label_key, label) in zip(FaultInput.model_fields['fault'].annotation.__args__, fault_labels, strict=True))
        return document_shell(kind, prefix, f'''
<h1 data-i18n="dummy.title">外部服务模拟控制台</h1><p><span data-i18n="dummy.currentIdentity">当前身份：</span><strong>{who}</strong></p>
<section><button data-identity="alice" data-i18n="dummy.signInAlice">以 Alice 登录</button><button data-identity="bob" data-i18n="dummy.signInBob">以 Bob 登录</button><button data-identity="none" data-i18n="dummy.signOut">退出</button></section>
<section><label><span data-i18n="dummy.response">模拟响应</span> <select id="fault">{faults}</select></label><button id="apply-fault" data-i18n="dummy.apply">应用</button></section><output id="status"></output>''')

    @app.get(controls + '/style.css')
    async def stylesheet():
        return Response('body{font:16px system-ui;background:#f3f4f1;color:#26372b;margin:0}main{max-width:760px;margin:40px auto;padding:24px;background:white;border-radius:16px;overflow-wrap:anywhere}section{margin:24px 0}button,select{font:inherit;padding:10px;margin:4px;border:1px solid #b5c4b8;border-radius:8px;max-width:100%}button{cursor:pointer}.badge{color:#64775d}output{display:block}', media_type='text/css')

    @app.get(controls + '/controls.js')
    async def control_script():
        script = Path(__file__).resolve().parents[1] / 'dist/dummy/controls.js'
        if not script.is_file():
            return Response('Dummy assets require npm run build.', status_code=503, media_type='text/plain')
        return Response(script.read_text(encoding='utf-8'), media_type='text/javascript')

    @app.post(controls + '/session')
    async def login(data: IdentityInput, request: Request):
        sessions.pop(request.cookies.get(cookie_name, ''), None)
        response = JSONResponse({'identity':data.identity})
        if data.identity == 'none':
            response.delete_cookie(cookie_name, path=prefix or '/', httponly=True, samesite='lax')
        else:
            token = secrets.token_urlsafe(32)
            sessions[token] = Session(data.identity)
            response.set_cookie(cookie_name, token, path=prefix or '/', httponly=True, samesite='lax')
        return response

    @app.post(controls + '/fault')
    async def set_fault(data: FaultInput, request: Request):
        session = current(request)
        if session is None:
            return error(401)
        session.fault = data
        return {'fault':data.fault}

    @app.post(controls + '/inspect')
    async def inspect(request: Request):
        if current(request) is None:
            return error(401)
        return {'requests':list(requests), 'controls':list(control_requests)}

    return app
