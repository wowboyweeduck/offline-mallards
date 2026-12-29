# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller spec for Offline Mallards (Windows --onedir build).
Produces dist/OfflineMallards/OfflineMallards.exe with bundled static assets,
starter html_files, LICENSE, and optional staged bin/kiwix-serve.exe.
"""

from pathlib import Path

ROOT = Path(SPECPATH).resolve().parent
VENDOR_BIN = ROOT / "packaging" / "vendor" / "kiwix"

datas = [
    (str(ROOT / "static"), "static"),
    (str(ROOT / "html_files"), "html_files"),
    (str(ROOT / "LICENSE"), "."),
    (str(ROOT / "packaging" / "THIRD_PARTY_NOTICES.txt"), "."),
]
if (ROOT / "audio").is_dir():
    datas.append((str(ROOT / "audio"), "audio"))

binaries = []
if VENDOR_BIN.is_dir():
    for item in VENDOR_BIN.iterdir():
        if item.is_file():
            binaries.append((str(item), "bin"))

hiddenimports = [
    "tkinter",
    "tkinter.filedialog",
    "pystray._win32",
    "PIL._tkinter_finder",
]

a = Analysis(
    [str(ROOT / "launcher.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="OfflineMallards",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="OfflineMallards",
)
