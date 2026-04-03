"""
Name2Email — запуск через Python.

Логіка в Node (name2email-full-cleanlog-final.js): підключення до Chrome на порту 9222.
Якщо порт вільний, Python сам запускає Chrome з remote debugging і окремим профілем
(папка chrome_debug_profile біля скрипта) — логін у Gmail/Name2Email зберігається між запусками.

Передумови: Node.js у PATH, встановлений Google Chrome, у проєкті — Input.csv та npm install.

Запуск:  python name2email.py
Імпорт:  from name2email import run; run()

Змінна середовища NAME2EMAIL_CHROME_USER_DATA — інший шлях до профілю Chrome (необов’язково).
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from typing import Optional

DEFAULT_BROWSER_DEBUG_PORT = 9222
CHROME_STARTUP_TIMEOUT_SEC = 60


def _project_root() -> Path:
    return Path(__file__).resolve().parent


def chrome_user_data_dir(root: Path) -> Path:
    override = os.environ.get("NAME2EMAIL_CHROME_USER_DATA", "").strip()
    if override:
        return Path(override).expanduser().resolve()
    return (root / "chrome_debug_profile").resolve()


def find_chrome_executable() -> Optional[Path]:
    if sys.platform == "win32":
        names = ("chrome.exe", "chrome")
        for name in names:
            found = shutil.which(name)
            if found:
                return Path(found)
        program_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        program_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local = os.environ.get("LocalAppData", "")
        candidates = [
            Path(program_files) / "Google/Chrome/Application/chrome.exe",
            Path(program_files_x86) / "Google/Chrome/Application/chrome.exe",
            Path(local) / "Google/Chrome/Application/chrome.exe",
        ]
        for p in candidates:
            if p.is_file():
                return p
        return None
    for name in ("google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "chrome"):
        found = shutil.which(name)
        if found:
            return Path(found)
    return None


def is_chrome_debug_port_open(
    host: str = "127.0.0.1", port: int = DEFAULT_BROWSER_DEBUG_PORT, timeout: float = 2.0
) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _start_chrome_debug_instance(chrome: Path, user_data: Path, port: int) -> None:
    user_data.mkdir(parents=True, exist_ok=True)
    args = [
        str(chrome),
        f"--remote-debugging-port={port}",
        f"--user-data-dir={user_data}",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    kwargs: dict = {}
    if sys.platform == "win32":
        # окремий процес, щоб не прив’язуватися до консолі Python
        kwargs["creationflags"] = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    subprocess.Popen(
        args,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        **kwargs,
    )


def ensure_chrome_debugging(root: Path, port: int = DEFAULT_BROWSER_DEBUG_PORT) -> bool:
    if is_chrome_debug_port_open(port=port):
        return True
    chrome = find_chrome_executable()
    if not chrome:
        print(
            "Не знайдено Google Chrome. Встановіть Chrome або додайте chrome.exe у PATH.",
            file=sys.stderr,
        )
        return False
    profile = chrome_user_data_dir(root)
    print(f"Запускаю Chrome з remote debugging (порт {port})…\n  Профіль: {profile}")
    _start_chrome_debug_instance(chrome, profile, port)
    deadline = time.monotonic() + CHROME_STARTUP_TIMEOUT_SEC
    while time.monotonic() < deadline:
        if is_chrome_debug_port_open(port=port, timeout=0.5):
            return True
        time.sleep(0.35)
    print(
        f"Chrome не відкрив порт {port} за {CHROME_STARTUP_TIMEOUT_SEC} с. "
        "Спробуйте закрити зайві копії Chrome або змінити порт у скрипті.",
        file=sys.stderr,
    )
    return False


def run(cwd: Optional[Path] = None) -> int:
    """
    Запускає Node-скрипт у каталозі проєкту (Input.csv, node_modules).

    Returns:
        Код виходу процесу Node (0 — успіх).
    """
    root = cwd if cwd is not None else _project_root()
    js = root / "name2email-full-cleanlog-final.js"
    if not js.is_file():
        print(f"Не знайдено файл: {js}", file=sys.stderr)
        return 2
    if not ensure_chrome_debugging(root):
        return 1
    proc = subprocess.run(
        ["node", str(js)],
        cwd=str(root),
    )
    return int(proc.returncode)


def main() -> None:
    code = run()
    raise SystemExit(code)


if __name__ == "__main__":
    main()
