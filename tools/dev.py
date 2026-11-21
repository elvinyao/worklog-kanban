"""Container-only service supervision; never imports dummy into shared app."""
import argparse
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import urllib.request


def probe_app():
    from fastapi import FastAPI
    from fastapi.responses import JSONResponse, RedirectResponse
    from fastapi.staticfiles import StaticFiles
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    @app.middleware('http')
    async def boundary(request, call_next):
        if request.headers.get('host') not in ('board.localhost:4173', '127.0.0.1:4173'):
            return JSONResponse({'code':'forbidden'},status_code=403)
        response = await call_next(request)
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Content-Security-Policy'] = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response
    @app.get('/health')
    async def health(): return {'ready':True}
    directory = Path('dist/lifecycle/probe' if os.environ.get('WORKLOG_BUILD_MODE') == 'lifecycle-test' else 'dist/probe')
    if not (directory/'index.html').is_file():
        raise RuntimeError('Build probe before starting')
    @app.get('/')
    async def root(): return RedirectResponse('/probe/')
    app.mount('/probe', StaticFiles(directory=directory,html=True),name='probe')
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--probe', action='store_true')
    parser.add_argument('--mode', choices=['dummy','lifecycle-test'], default='dummy')
    args = parser.parse_args()
    env = {**os.environ, 'WORKLOG_BUILD_MODE':args.mode}
    children = []
    app_log = open(os.environ['WORKLOG_TEST_APP_LOG'],'ab',buffering=0) if os.environ.get('WORKLOG_TEST_APP_LOG') else None
    stopping = False
    def stop(signum, frame):
        nonlocal stopping
        stopping = True
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    services = [('tools.dev:probe_app' if args.probe else 'tools.board:create_app',4173),('dummy.jira:create_app',4180),('dummy.mattermost:create_app',4181)]
    try:
        for module,port in services:
            output = app_log if port == 4173 else None
            children.append(subprocess.Popen([sys.executable,'-m','uvicorn',module,'--factory','--host','0.0.0.0','--port',str(port),'--workers','1','--no-access-log','--no-proxy-headers','--log-level','warning'],env=env,stdout=output,stderr=output))
        deadline = time.monotonic()+15
        for host,port,route in [('board.localhost',4173,'/health'),('jira.localhost',4180,'/jira/__dummy/'),('mattermost.localhost',4181,'/__dummy/')]:
            while not stopping:
                if any(child.poll() is not None for child in children): raise RuntimeError('Development child exited before ready')
                try:
                    request = urllib.request.Request(f'http://127.0.0.1:{port}{route}',headers={'Host':f'{host}:{port}'})
                    with urllib.request.urlopen(request,timeout=.5) as response:
                        if response.status == 200: break
                except OSError:
                    if time.monotonic() > deadline: raise RuntimeError('Development readiness timeout')
                    time.sleep(.1)
        if not stopping: print('READY: board.localhost:4173, jira.localhost:4180, mattermost.localhost:4181',flush=True)
        while not stopping:
            if any(child.poll() is not None for child in children): raise RuntimeError('Development child exited')
            time.sleep(.1)
    finally:
        for child in children:
            if child.poll() is None: child.terminate()
        for child in children:
            try: child.wait(timeout=5)
            except subprocess.TimeoutExpired: child.kill(); child.wait()
        if app_log: app_log.close()


if __name__ == '__main__':
    main()
