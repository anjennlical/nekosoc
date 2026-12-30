#!/usr/bin/env python3
"""Prepara e inicia o NekoSOC. Usa só a biblioteca padrão.

    python start.py               uso normal
    python start.py --dev         desenvolvimento, com recarga automática (exige Node.js)
    python start.py --rebuild     recompila a interface antes de iniciar (exige Node.js)
"""

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
VENV = ROOT / ".venv"
VENV_PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
HOST = "127.0.0.1"
PORT = 8471
DEV_PORT = 5174


def step(message: str) -> None:
    print(f"[NekoSOC] {message}", flush=True)


def fail(message: str) -> None:
    sys.exit(f"[NekoSOC] {message}")


def run(command: list, cwd: Path) -> None:
    result = subprocess.run([str(part) for part in command], cwd=cwd)
    if result.returncode != 0:
        fail("O comando acima falhou. Corrija o erro mostrado e tente de novo.")


def prepare_backend(requirements: str = "requirements.txt") -> None:
    """Cria o ambiente virtual e só reinstala quando os requisitos mudam."""
    if VENV_PYTHON.exists() and subprocess.run(
        [str(VENV_PYTHON), "-c", ""], capture_output=True
    ).returncode:
        step("O ambiente virtual não funciona nesta máquina. Recriando…")
        shutil.rmtree(VENV)
    if not VENV_PYTHON.exists():
        step("Criando o ambiente virtual em .venv…")
        run([sys.executable, "-m", "venv", VENV], ROOT)
    contents = b"".join(path.read_bytes() for path in sorted(BACKEND.glob("requirements*.txt")))
    fingerprint = hashlib.sha256(requirements.encode() + contents).hexdigest()
    stamp = VENV / ".nekosoc-requirements"
    if not stamp.exists() or stamp.read_text() != fingerprint:
        step("Instalando as dependências do backend…")
        run([VENV_PYTHON, "-m", "pip", "install", "-q", "--disable-pip-version-check",
             "-r", BACKEND / requirements], ROOT)
        stamp.write_text(fingerprint)


def npm() -> str:
    # No Windows o executável é npm.cmd; shutil.which resolve a extensão.
    found = shutil.which("npm")
    if not found:
        fail("Node.js não encontrado. Instale a versão LTS em https://nodejs.org.")
    return found


def prepare_frontend() -> None:
    if not (FRONTEND / "node_modules").exists():
        step("Instalando as dependências do frontend…")
        run([npm(), "ci", "--no-audit", "--no-fund"], FRONTEND)


def build_frontend(force: bool) -> None:
    if force or not (FRONTEND / "dist" / "index.html").exists():
        prepare_frontend()
        step("Compilando a interface…")
        run([npm(), "run", "build"], FRONTEND)


def port_in_use(port: int) -> bool:
    with socket.socket() as probe:
        probe.settimeout(0.5)
        return probe.connect_ex((HOST, port)) == 0


def explain_busy_port(port: int) -> str:
    """Diz quem está na porta: esta versão, uma antiga ou outro programa."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"http://{HOST}:{port}/api/health", timeout=2) as response:
            health = json.loads(response.read(2000))
    except (OSError, ValueError):
        health = {}
    if health.get("app") == "nekosoc":
        return f"O NekoSOC já está aberto. Acesse http://{HOST}:{port}."
    if health:
        return (
            "Uma versão anterior do NekoSOC ainda está aberta. Feche a janela preta dela "
            "e abra o start.bat de novo."
        )
    return f"Outro programa usa a porta {port}. Feche-o e tente de novo."


def open_when_ready(url: str) -> None:
    # Sem proxy: o endereço é sempre local.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(60):
        try:
            opener.open(f"{url}/api/health", timeout=1).close()
            webbrowser.open(url)
            return
        except OSError:
            time.sleep(0.5)


def main() -> None:
    parser = argparse.ArgumentParser(description="Inicia o NekoSOC nesta máquina.")
    parser.add_argument("--dev", action="store_true", help="recarga automática (exige Node.js)")
    parser.add_argument("--rebuild", action="store_true", help="recompila a interface")
    parser.add_argument("--port", type=int, default=PORT, help=f"porta (padrão: {PORT})")
    parser.add_argument("--no-browser", action="store_true", help="não abre o navegador")
    parser.add_argument("--data", type=Path, help="pasta dos dados (padrão: data, ao lado do app)")
    args = parser.parse_args()

    if sys.version_info < (3, 11):
        fail(f"É preciso Python 3.11 ou mais novo. Este é o {sys.version.split()[0]}.")
    if args.dev and args.port != PORT:
        fail(f"O modo --dev usa sempre a porta {PORT}, configurada em frontend/vite.config.ts.")
    if port_in_use(args.port):
        fail(explain_busy_port(args.port))
    if args.data:
        os.environ["NEKOSOC_DATA"] = str(args.data.resolve())

    prepare_backend()
    if args.dev:
        prepare_frontend()
    else:
        build_frontend(args.rebuild)

    server = [VENV_PYTHON, "-m", "uvicorn", "app.main:create_app", "--factory",
              "--host", HOST, "--port", args.port, "--no-access-log"]
    if args.dev:
        server += ["--reload", "--reload-dir", "app"]
    processes = [subprocess.Popen([str(part) for part in server], cwd=BACKEND)]
    if args.dev:
        # Chama o Vite pelo Node, sem npm no meio, para que encerrar funcione no Windows.
        vite = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"
        processes.append(subprocess.Popen([shutil.which("node"), str(vite)], cwd=FRONTEND))

    url = f"http://{HOST}:{DEV_PORT if args.dev else args.port}"
    step(f"Abrindo em {url}. Para encerrar, pressione Ctrl+C.")
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    code = 0
    try:
        while code == 0 and all(process.poll() is None for process in processes):
            time.sleep(0.3)
        code = next((p.returncode for p in processes if p.returncode), 0)
    except KeyboardInterrupt:
        step("Encerrando…")
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
        for process in processes:
            process.wait()
    sys.exit(code)


if __name__ == "__main__":
    main()
