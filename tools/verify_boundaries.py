"""Check extension source isolation and runtime/image pin boundaries."""
import json
from pathlib import Path


def check_runtime_pins(root: Path = Path('.')) -> None:
    py_ver = (root / '.python-version').read_text().strip()
    node_ver = (root / '.nvmrc').read_text().strip()
    pkg = json.loads((root / 'package.json').read_text())
    if pkg.get('engines', {}).get('node') != node_ver:
        raise SystemExit('Runtime/image pin mismatch: package.json engines.node')
    if f'>={".".join(py_ver.split(".")[:2])}' not in (root / 'pyproject.toml').read_text():
        raise SystemExit('Runtime/image pin mismatch: pyproject.toml requires-python')
    run_sh = (root / '.agent/run.sh').read_text()
    for expected in (
        f'PYTHON_IMAGE="python:{py_ver}-bookworm"',
        f'NODE_IMAGE="node:{node_ver}-bookworm"',
        f'DEV_IMAGE="worklog-kanban-dev:python{py_ver}-node{node_ver}"',
    ):
        if expected not in run_sh:
            raise SystemExit('Runtime/image pin mismatch: .agent/run.sh')
    dev_df = (root / '.agent/Dockerfile').read_text()
    for expected in (f'ARG PYTHON_IMAGE=python:{py_ver}-bookworm', f'ARG NODE_IMAGE=node:{node_ver}-bookworm'):
        if expected not in dev_df:
            raise SystemExit('Runtime/image pin mismatch: .agent/Dockerfile')


def check_extension_boundaries(root: Path = Path('.')) -> None:
    for folder in ('src/extension', 'src/adapters', 'src/contracts', 'src/shared'):
        for path in (root / folder).rglob('*.ts'):
            text = path.read_text()
            if "from '../dummy" in text or 'from "../dummy' in text or 'window.postMessage' in text:
                raise SystemExit(f'Forbidden extension boundary reference: {path}')


def main() -> None:
    check_runtime_pins()
    check_extension_boundaries()
    print('Extension boundaries passed.')


if __name__ == '__main__':
    main()
