#!/usr/bin/env python3
"""
Windows desktop launcher for Offline Mallards.
Starts the local HTTP server, opens the user's browser, and shows a system tray icon
(Open Offline Mallards / Open My Folder / Quit) so average users never need a terminal.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

# In PyInstaller console=False builds, sys.stdout and sys.stderr are None.
# Redirect them to os.devnull so any library or traceback write never crashes.
_DEVNULL_HANDLES = []
if sys.stdout is None:
    _fh = open(os.devnull, "w", encoding="utf-8")
    _DEVNULL_HANDLES.append(_fh)
    sys.stdout = _fh
if sys.stderr is None:
    _fh = open(os.devnull, "w", encoding="utf-8")
    _DEVNULL_HANDLES.append(_fh)
    sys.stderr = _fh

def _resolve_data_dir_early() -> Path:
    env_dir = os.environ.get("OFFLINE_MALLARDS_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    if getattr(sys, "frozen", False):
        return Path.home() / "Documents" / "OfflineMallards"
    return Path(__file__).resolve().parent


_LOOPBACK_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _probe_health_early(port: int, timeout: float = 0.5) -> bool:
    try:
        with _LOOPBACK_OPENER.open(f"http://127.0.0.1:{port}/api/health", timeout=timeout) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            return isinstance(data, dict) and data.get("app") == "offline-mallards"
    except Exception:
        return False


def _find_existing_instance_port_early() -> int | None:
    data_dir = _resolve_data_dir_early()
    candidates: list[int] = []
    pf = data_dir / ".running_port"
    if pf.is_file():
        try:
            p = int(pf.read_text(encoding="utf-8").strip())
            if 1 <= p <= 65535:
                candidates.append(p)
        except Exception:
            pass
    preferred_port = 8080
    cfg_path = data_dir / "config.json"
    if cfg_path.is_file():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8-sig"))
            p = int(cfg.get("port", 8080))
            if 1 <= p <= 65535:
                preferred_port = p
        except Exception:
            pass
    if preferred_port not in candidates:
        candidates.append(preferred_port)
    for port in candidates:
        if _probe_health_early(port, timeout=0.5):
            return port
    return None


om_server = None


def _open_data_folder(folder: Path) -> None:
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if sys.platform == "win32":
            os.startfile(str(folder))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(folder)])
        else:
            subprocess.Popen(["xdg-open", str(folder)])
    except OSError:
        pass


def _create_tray_image():
    from PIL import Image, ImageDraw

    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # Soft blue pond circle
    draw.ellipse((2, 2, 62, 62), fill=(37, 99, 235, 255))
    # Yellow duck body + head
    draw.ellipse((14, 30, 50, 52), fill=(250, 204, 21, 255))
    draw.ellipse((28, 16, 48, 36), fill=(250, 204, 21, 255))
    # Orange beak
    draw.polygon([(45, 24), (56, 27), (45, 31)], fill=(249, 115, 22, 255))
    # Eye
    draw.ellipse((39, 22, 43, 26), fill=(17, 24, 39, 255))
    return img


def _running_port_file() -> Path:
    return om_server.DATA_DIR / ".running_port"


def _find_existing_instance_port(preferred_port: int) -> int | None:
    candidates: list[int] = []
    pf = _running_port_file()
    if pf.is_file():
        try:
            p = int(pf.read_text(encoding="utf-8").strip())
            if 1 <= p <= 65535:
                candidates.append(p)
        except Exception:
            pass
    if preferred_port not in candidates:
        candidates.append(preferred_port)
    for port in candidates:
        if om_server.is_offline_mallards_running(port, timeout=0.5):
            return port
    return None


def _write_running_port(port: int) -> None:
    try:
        om_server.DATA_DIR.mkdir(parents=True, exist_ok=True)
        _running_port_file().write_text(str(port), encoding="utf-8")
    except OSError:
        pass


def _clear_running_port(port: int) -> None:
    pf = _running_port_file()
    try:
        if pf.is_file() and pf.read_text(encoding="utf-8").strip() == str(port):
            pf.unlink()
    except OSError:
        pass


def _open_when_ready(url: str, stop_event: threading.Event, timeout: float = 8.0) -> None:
    """Wait until the local HTTP server responds before opening the browser."""
    health_url = f"{url.rstrip('/')}/api/health"
    deadline = time.monotonic() + timeout
    while not stop_event.is_set() and time.monotonic() < deadline:
        try:
            with _LOOPBACK_OPENER.open(health_url, timeout=0.5) as resp:
                if resp.status == 200:
                    break
        except Exception:
            time.sleep(0.1)
    if not stop_event.is_set():
        webbrowser.open(url)


def _run_with_tray(httpd: om_server.ThreadingHTTPServer, url: str, port: int) -> None:
    import pystray

    def on_open(icon, item) -> None:
        webbrowser.open(url)

    def on_folder(icon, item) -> None:
        _open_data_folder(om_server.DATA_DIR)

    def on_quit(icon, item) -> None:
        icon.stop()

    menu = pystray.Menu(
        pystray.MenuItem("Open Offline Mallards", on_open, default=True),
        pystray.MenuItem("Open My Folder", on_folder),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Quit", on_quit),
    )

    icon = pystray.Icon("OfflineMallards", _create_tray_image(), "Offline Mallards", menu)
    stop_event = threading.Event()
    _write_running_port(port)

    threading.Thread(target=om_server.APP.start, daemon=True, name="kiwix-startup").start()
    server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    server_thread.start()
    threading.Thread(
        target=_open_when_ready,
        args=(url, stop_event),
        daemon=True,
        name="browser-open",
    ).start()

    try:
        try:
            icon.run()
        except Exception:
            # Tray icon unavailable (e.g. restricted session) — keep serving until terminated.
            while server_thread.is_alive():
                server_thread.join(timeout=0.5)
    finally:
        stop_event.set()
        _clear_running_port(port)
        try:
            om_server.APP.shutdown()
        finally:
            if server_thread.is_alive():
                httpd.shutdown()
                server_thread.join(timeout=2.0)
            httpd.server_close()


def _run_without_tray(httpd: om_server.ThreadingHTTPServer, url: str, port: int) -> None:
    stop_event = threading.Event()
    _write_running_port(port)
    threading.Thread(target=om_server.APP.start, daemon=True, name="kiwix-startup").start()
    threading.Thread(
        target=_open_when_ready,
        args=(url, stop_event),
        daemon=True,
        name="browser-open",
    ).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop_event.set()
        _clear_running_port(port)
        try:
            om_server.APP.shutdown()
        finally:
            httpd.server_close()


def main() -> None:
    global om_server
    # Check for an already-running instance BEFORE importing server (which instantiates DuckSearchApp).
    existing_early = _find_existing_instance_port_early()
    if existing_early is not None:
        webbrowser.open(f"http://127.0.0.1:{existing_early}")
        return

    import server as _srv
    om_server = _srv

    try:
        preferred_port = int(om_server.APP.config.get("port", 8080))
        if not (1 <= preferred_port <= 65535):
            preferred_port = 8080
    except (TypeError, ValueError):
        preferred_port = 8080
    try:
        kiwix_port = int(om_server.APP.config.get("kiwix_port", 8081))
        if not (1 <= kiwix_port <= 65535):
            kiwix_port = 8081
    except (TypeError, ValueError):
        kiwix_port = 8081

    existing_port = _find_existing_instance_port(preferred_port)
    if existing_port is not None:
        webbrowser.open(f"http://127.0.0.1:{existing_port}")
        return

    httpd, port = om_server.bind_duck_server(preferred_port, skip_ports={kiwix_port})
    url = f"http://127.0.0.1:{port}"

    try:
        import pystray  # noqa: F401
        from PIL import Image  # noqa: F401
    except ImportError:
        _run_without_tray(httpd, url, port)
        return

    _run_with_tray(httpd, url, port)


if __name__ == "__main__":
    main()
