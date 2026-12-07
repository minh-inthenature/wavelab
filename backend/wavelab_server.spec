# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller specification for WaveLab FastAPI + DSP + Audio backend server."""

from pathlib import Path
from PyInstaller.utils.hooks import (
    collect_data_files,
    collect_dynamic_libs,
    collect_submodules,
)


def safe_collect_data(pkg_name: str) -> list:
    """Collect package data files if present on the current OS."""
    try:
        return collect_data_files(pkg_name)
    except Exception:
        return []


def safe_collect_libs(pkg_name: str) -> list:
    """Collect dynamic libraries if present on the current OS."""
    try:
        return collect_dynamic_libs(pkg_name)
    except Exception:
        return []


def safe_collect_submodules(pkg_name: str) -> list:
    """Collect submodules cleanly."""
    try:
        return collect_submodules(pkg_name)
    except Exception:
        return []


datas = []
datas += safe_collect_data("sounddevice")
datas += safe_collect_data("_sounddevice_data")
datas += safe_collect_data("soundfile")
datas += safe_collect_data("_soundfile_data")

binaries = []
binaries += safe_collect_libs("sounddevice")
binaries += safe_collect_libs("_sounddevice_data")
binaries += safe_collect_libs("soundfile")
binaries += safe_collect_libs("_soundfile_data")

hiddenimports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "fastapi",
    "starlette",
    "pydantic",
    "pydantic_settings",
    "platformdirs",
    "websockets",
    "sounddevice",
    "soundfile",
    "_sounddevice",
    "_soundfile",
    "cffi",
    "_cffi_backend",
    "scipy.special._ufuncs_cxx",
    "scipy.linalg.cython_blas",
    "scipy.linalg.cython_lapack",
]
hiddenimports += safe_collect_submodules("app")
hiddenimports += safe_collect_submodules("scipy.signal")
hiddenimports += safe_collect_submodules("scipy.fft")
hiddenimports += safe_collect_submodules("sympy")

a = Analysis(
    ["app/main.py"],
    pathex=[str(Path(".").resolve())],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pytest", "_pytest", "tkinter", "matplotlib"],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="wavelab-server",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="wavelab-server",
)
