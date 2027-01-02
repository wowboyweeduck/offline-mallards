#!/usr/bin/env python3
"""
Offline Mallards - Offline search engine for local HTML folders and Kiwix .zim files.
Zero external Python dependencies (uses Python stdlib + kiwix-serve).
"""

from __future__ import annotations

import atexit
import base64
import collections
import concurrent.futures
import gzip
import hmac
import html
import json
import math
import mimetypes
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/markdown", ".md")
mimetypes.add_type("text/markdown", ".markdown")
mimetypes.add_type("application/pdf", ".pdf")
mimetypes.add_type("audio/mpeg", ".mp3")
mimetypes.add_type("audio/wav", ".wav")
mimetypes.add_type("audio/flac", ".flac")
mimetypes.add_type("audio/ogg", ".ogg")
mimetypes.add_type("audio/ogg", ".opus")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("audio/aac", ".aac")
mimetypes.add_type("audio/webm", ".weba")
mimetypes.add_type("audio/x-ms-wma", ".wma")
import hashlib
import os
import random
import re
import secrets
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

IS_FROZEN = bool(getattr(sys, "frozen", False))
if IS_FROZEN:
    EXE_DIR = Path(sys.executable).resolve().parent
    RESOURCE_DIR = Path(getattr(sys, "_MEIPASS", EXE_DIR))
    _env_data_dir = os.environ.get("OFFLINE_MALLARDS_DATA_DIR", "").strip()
    DATA_DIR = Path(_env_data_dir).expanduser().resolve() if _env_data_dir else (Path.home() / "Documents" / "OfflineMallards")
else:
    EXE_DIR = Path(__file__).resolve().parent
    RESOURCE_DIR = EXE_DIR
    _env_data_dir = os.environ.get("OFFLINE_MALLARDS_DATA_DIR", "").strip()
    DATA_DIR = Path(_env_data_dir).expanduser().resolve() if _env_data_dir else EXE_DIR

BASE_DIR = DATA_DIR
STATIC_DIR = RESOURCE_DIR / "static" if (RESOURCE_DIR / "static").is_dir() else (EXE_DIR / "static")
WALLPAPERS_DIR = DATA_DIR / "wallpapers"
CONFIG_PATH = DATA_DIR / "config.json"
ALLOWED_WALLPAPER_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"}
MAX_WALLPAPER_BYTES = 25 * 1024 * 1024
MAX_JSON_BODY_BYTES = 2 * 1024 * 1024  # 2 MB


def ensure_data_dir_seeded() -> None:
    """Create the user data folder and seed starter HTML apps on first run (frozen builds)."""
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        print(f"[warn] Could not create data folder at {DATA_DIR}: {exc}", file=sys.stderr)
        return
    if IS_FROZEN:
        target_html = DATA_DIR / "html_files"
        if not target_html.exists():
            for candidate in (EXE_DIR / "html_files", RESOURCE_DIR / "html_files"):
                if candidate.is_dir():
                    try:
                        shutil.copytree(candidate, target_html)
                    except OSError as exc:
                        print(f"[warn] Could not copy starter html_files: {exc}", file=sys.stderr)
                    break
        (DATA_DIR / "html_files").mkdir(parents=True, exist_ok=True)

        target_audio = DATA_DIR / "audio"
        if not target_audio.exists():
            for candidate in (EXE_DIR / "audio", RESOURCE_DIR / "audio"):
                if candidate.is_dir():
                    try:
                        shutil.copytree(candidate, target_audio)
                    except OSError as exc:
                        print(f"[warn] Could not copy starter audio files: {exc}", file=sys.stderr)
                    break
        (DATA_DIR / "audio").mkdir(parents=True, exist_ok=True)


def find_kiwix_serve() -> str | None:
    """Prefer a bundled kiwix-serve binary next to the app, then fall back to PATH."""
    names = ("kiwix-serve.exe", "kiwix-serve") if sys.platform == "win32" else ("kiwix-serve", "kiwix-serve.exe")
    search_dirs = [
        EXE_DIR / "bin",
        EXE_DIR,
        RESOURCE_DIR / "bin",
        RESOURCE_DIR,
        EXE_DIR / "packaging" / "vendor" / "kiwix",
        RESOURCE_DIR / "packaging" / "vendor" / "kiwix",
    ]
    for d in search_dirs:
        for name in names:
            candidate = d / name
            if candidate.is_file():
                return str(candidate)
    return shutil.which("kiwix-serve") or shutil.which("kiwix-serve.exe")

def get_default_kiwix_dir() -> str:
    if sys.platform == "win32":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return str(Path(appdata) / "kiwix-desktop")
        return str(Path.home() / "Documents" / "kiwix")
    return str(Path.home() / ".local" / "share" / "kiwix-desktop")


DEFAULT_KIWIX_DIR = get_default_kiwix_dir()
DEFAULT_HTML_DIR = str(BASE_DIR / "html_files")
DEFAULT_VIDS_DIR = str(BASE_DIR / "vids")
DEFAULT_READS_DIR = str(BASE_DIR / "reads")
DEFAULT_MAPS_DIR = str(BASE_DIR / "maps")
DEFAULT_AUDIO_DIR = str(BASE_DIR / "audio")
DEFAULT_TRANSLATOR_DIR = str(BASE_DIR / "translator")
BERGAMOT_ENGINE_BASE_URL = "https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@0.4.9"
BERGAMOT_ENGINE_FILES = (
    "translator.js",
    "worker/translator-worker.js",
    "worker/bergamot-translator-worker.js",
    "worker/bergamot-translator-worker.wasm",
)
BERGAMOT_REGISTRY_URL = "https://storage.googleapis.com/bergamot-models-sandbox/0.3.3/registry.json"
BERGAMOT_MODELS_BASE_URL = "https://storage.googleapis.com/bergamot-models-sandbox/0.3.3"
TRANSLATOR_LANGUAGES: dict[str, str] = {
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "it": "Italian",
    "pt": "Portuguese",
    "ru": "Russian",
    "uk": "Ukrainian",
    "pl": "Polish",
    "nl": "Dutch",
    "cs": "Czech",
    "bg": "Bulgarian",
    "et": "Estonian",
    "fa": "Persian",
    "is": "Icelandic",
    "nb": "Norwegian (Bokmal)",
    "nn": "Norwegian (Nynorsk)",
}
TRANSLATOR_PACKS: list[dict[str, Any]] = [
    {"code": "es", "name": "Spanish", "pairs": ["enes", "esen"], "approx_mb": 42},
    {"code": "fr", "name": "French", "pairs": ["enfr", "fren"], "approx_mb": 44},
    {"code": "de", "name": "German", "pairs": ["ende", "deen"], "approx_mb": 44},
    {"code": "it", "name": "Italian", "pairs": ["enit", "iten"], "approx_mb": 42},
    {"code": "pt", "name": "Portuguese", "pairs": ["enpt", "pten"], "approx_mb": 42},
    {"code": "ru", "name": "Russian", "pairs": ["enru", "ruen"], "approx_mb": 46},
    {"code": "uk", "name": "Ukrainian", "pairs": ["enuk", "uken"], "approx_mb": 46},
    {"code": "pl", "name": "Polish", "pairs": ["enpl", "plen"], "approx_mb": 44},
    {"code": "nl", "name": "Dutch", "pairs": ["ennl", "nlen"], "approx_mb": 42},
    {"code": "cs", "name": "Czech", "pairs": ["encs", "csen"], "approx_mb": 42},
    {"code": "bg", "name": "Bulgarian", "pairs": ["enbg", "bgen"], "approx_mb": 42},
    {"code": "et", "name": "Estonian", "pairs": ["enet", "eten"], "approx_mb": 42},
    {"code": "fa", "name": "Persian", "pairs": ["enfa", "faen"], "approx_mb": 44},
    {"code": "is", "name": "Icelandic (to English)", "pairs": ["isen"], "approx_mb": 22},
    {"code": "nb", "name": "Norwegian Bokmal (to English)", "pairs": ["nben"], "approx_mb": 22},
    {"code": "nn", "name": "Norwegian Nynorsk (to English)", "pairs": ["nnen"], "approx_mb": 22},
]
MAPS_PINS_PATH = DATA_DIR / "maps_pins.json"
AUTOCORRECT_IGNORED_PATH = DATA_DIR / "autocorrect_ignored.json"
ADVISOR_CACHE_PATH = DATA_DIR / "advisor_cache.json"
SEARCH_HISTORY_PATH = DATA_DIR / "search_history.json"
BOOKMARKS_PATH = DATA_DIR / "bookmarks.json"
PROFILES_PATH = DATA_DIR / "profiles.json"
DUCKMAIL_PATH = DATA_DIR / "duckmail.json"
PROFILE_AVATARS_DIR = DATA_DIR / "profile_avatars"
PROFILE_EMAIL_RE = re.compile(r"^[a-zA-Z0-9._+-]{1,40}@[a-zA-Z0-9.-]{1,60}\.[a-zA-Z]{2,20}$")
PROFILE_SETTING_KEYS = (
    "theme",
    "home_bg_mode",
    "home_bg_color",
    "home_wallpaper",
    "home_wallpaper_dim",
    "search_history_mode",
    "search_history_days",
)

DEFAULT_OLLAMA_CATALOG: list[dict[str, Any]] = [
    {
        "id": "qwen2.5:1.5b",
        "name": "Qwen 2.5 (1.5B)",
        "size_gb": 1.0,
        "min_ram_gb": 4,
        "recommended_vram_gb": 2,
        "params_b": 1.5,
        "tags": ["fast", "concise", "general"],
        "summary": "Ultra-fast lightweight assistant for quick, straightforward answers on low-RAM PCs.",
        "url": "https://ollama.com/library/qwen2.5",
        "pull_cmd": "ollama pull qwen2.5:1.5b",
    },
    {
        "id": "llama3.2:3b",
        "name": "Llama 3.2 (3B)",
        "size_gb": 2.0,
        "min_ram_gb": 6,
        "recommended_vram_gb": 3,
        "params_b": 3.0,
        "tags": ["fast", "concise", "general"],
        "summary": "Snappy everyday helper that balances speed and solid general knowledge.",
        "url": "https://ollama.com/library/llama3.2",
        "pull_cmd": "ollama pull llama3.2:3b",
    },
    {
        "id": "qwen2.5-coder:3b",
        "name": "Qwen 2.5 Coder (3B)",
        "size_gb": 1.9,
        "min_ram_gb": 6,
        "recommended_vram_gb": 3,
        "params_b": 3.0,
        "tags": ["fast", "coding", "concise"],
        "summary": "Compact coding specialist ideal for laptops and quick debugging questions.",
        "url": "https://ollama.com/library/qwen2.5-coder",
        "pull_cmd": "ollama pull qwen2.5-coder:3b",
    },
    {
        "id": "gemma3:4b",
        "name": "Gemma 3 (4B)",
        "size_gb": 3.3,
        "min_ram_gb": 8,
        "recommended_vram_gb": 4,
        "params_b": 4.0,
        "tags": ["balanced", "concise", "long", "general"],
        "summary": "Clean, readable writer with strong everyday reasoning on 8 GB+ RAM systems.",
        "url": "https://ollama.com/library/gemma3",
        "pull_cmd": "ollama pull gemma3:4b",
    },
    {
        "id": "qwen2.5-coder:7b",
        "name": "Qwen 2.5 Coder (7B)",
        "size_gb": 4.7,
        "min_ram_gb": 12,
        "recommended_vram_gb": 6,
        "params_b": 7.0,
        "tags": ["balanced", "coding", "long"],
        "summary": "Excellent all-around coding model for multi-file logic, refactoring, and scripts.",
        "url": "https://ollama.com/library/qwen2.5-coder",
        "pull_cmd": "ollama pull qwen2.5-coder:7b",
    },
    {
        "id": "llama3.1:8b",
        "name": "Llama 3.1 (8B)",
        "size_gb": 4.9,
        "min_ram_gb": 12,
        "recommended_vram_gb": 6,
        "params_b": 8.0,
        "tags": ["balanced", "long", "general"],
        "summary": "Great long-conversation model with strong context memory and natural tone.",
        "url": "https://ollama.com/library/llama3.1",
        "pull_cmd": "ollama pull llama3.1:8b",
    },
    {
        "id": "deepseek-r1:8b",
        "name": "DeepSeek R1 (8B)",
        "size_gb": 5.2,
        "min_ram_gb": 12,
        "recommended_vram_gb": 6,
        "params_b": 8.0,
        "tags": ["thorough", "long", "reasoning", "coding"],
        "summary": "Step-by-step thinking model great for math, tricky bugs, and deep questions.",
        "url": "https://ollama.com/library/deepseek-r1",
        "pull_cmd": "ollama pull deepseek-r1:8b",
    },
    {
        "id": "qwen2.5:14b",
        "name": "Qwen 2.5 (14B)",
        "size_gb": 9.0,
        "min_ram_gb": 20,
        "recommended_vram_gb": 12,
        "params_b": 14.0,
        "tags": ["thorough", "long", "general", "reasoning"],
        "summary": "High-accuracy assistant for detailed explanations and longer chats on beefier PCs.",
        "url": "https://ollama.com/library/qwen2.5",
        "pull_cmd": "ollama pull qwen2.5:14b",
    },
    {
        "id": "qwen2.5-coder:14b",
        "name": "Qwen 2.5 Coder (14B)",
        "size_gb": 9.0,
        "min_ram_gb": 20,
        "recommended_vram_gb": 12,
        "params_b": 14.0,
        "tags": ["thorough", "coding", "long"],
        "summary": "Strong local coding model for architecture, debugging, and larger codebases.",
        "url": "https://ollama.com/library/qwen2.5-coder",
        "pull_cmd": "ollama pull qwen2.5-coder:14b",
    },
    {
        "id": "deepseek-r1:14b",
        "name": "DeepSeek R1 (14B)",
        "size_gb": 9.0,
        "min_ram_gb": 20,
        "recommended_vram_gb": 12,
        "params_b": 14.0,
        "tags": ["thorough", "reasoning", "long", "coding"],
        "summary": "Deep reasoning powerhouse for complex problems when speed is less critical.",
        "url": "https://ollama.com/library/deepseek-r1",
        "pull_cmd": "ollama pull deepseek-r1:14b",
    },
    {
        "id": "qwen2.5-coder:32b",
        "name": "Qwen 2.5 Coder (32B)",
        "size_gb": 19.0,
        "min_ram_gb": 36,
        "recommended_vram_gb": 24,
        "params_b": 32.0,
        "tags": ["thorough", "coding", "long", "reasoning"],
        "summary": "Workstation-class coding model for high-RAM PCs or 24 GB+ GPUs.",
        "url": "https://ollama.com/library/qwen2.5-coder",
        "pull_cmd": "ollama pull qwen2.5-coder:32b",
    },
    {
        "id": "qwen2.5:32b",
        "name": "Qwen 2.5 (32B)",
        "size_gb": 19.0,
        "min_ram_gb": 36,
        "recommended_vram_gb": 24,
        "params_b": 32.0,
        "tags": ["thorough", "long", "general", "reasoning"],
        "summary": "Flagship-feel local general model if you have 36 GB+ RAM or a 24 GB GPU.",
        "url": "https://ollama.com/library/qwen2.5",
        "pull_cmd": "ollama pull qwen2.5:32b",
    },
]

DEFAULT_KIWIX_CATALOG: list[dict[str, Any]] = [
    {
        "id": "wikipedia_en_top_mini",
        "family": "wikipedia",
        "title": "Wikipedia (Top Articles, Mini)",
        "topic": "wikipedia",
        "size_gb": 0.4,
        "updated": "",
        "summary": "Top 50k–100k most popular Wikipedia articles (summaries/intro, no images).",
        "url": "https://library.kiwix.org/#lang=eng&category=wikipedia",
        "tier": 1,
    },
    {
        "id": "wikipedia_en_top_nopic",
        "family": "wikipedia",
        "title": "Wikipedia (Top Articles, No Pictures)",
        "topic": "wikipedia",
        "size_gb": 2.0,
        "updated": "",
        "summary": "Full text of the most popular Wikipedia articles without images.",
        "url": "https://library.kiwix.org/#lang=eng&category=wikipedia",
        "tier": 2,
    },
    {
        "id": "wikipedia_en_all_mini",
        "family": "wikipedia",
        "title": "Wikipedia (All Articles, Mini)",
        "topic": "wikipedia",
        "size_gb": 10.5,
        "updated": "",
        "summary": "Introductory sections for all English Wikipedia articles without images.",
        "url": "https://library.kiwix.org/#lang=eng&category=wikipedia",
        "tier": 3,
    },
    {
        "id": "wikipedia_en_all_nopic",
        "family": "wikipedia",
        "title": "Wikipedia (All Articles, No Pictures)",
        "topic": "wikipedia",
        "size_gb": 54.0,
        "updated": "",
        "summary": "Every English Wikipedia article in full text, images stripped to save space.",
        "url": "https://library.kiwix.org/#lang=eng&category=wikipedia",
        "tier": 4,
    },
    {
        "id": "wikipedia_en_all_maxi",
        "family": "wikipedia",
        "title": "Wikipedia (All Articles, With Pictures)",
        "topic": "wikipedia",
        "size_gb": 109.0,
        "updated": "",
        "summary": "Complete English Wikipedia with compressed images.",
        "url": "https://library.kiwix.org/#lang=eng&category=wikipedia",
        "tier": 5,
    },
    {
        "id": "wikipedia_en_simple_nopic",
        "family": "simple_wiki",
        "title": "Simple English Wikipedia (No Pictures)",
        "topic": "simple_wiki",
        "size_gb": 0.6,
        "updated": "",
        "summary": "Easy-to-read Wikipedia covering essential topics quickly.",
        "url": "https://library.kiwix.org/#lang=eng&q=simple",
        "tier": 1,
    },
    {
        "id": "wikipedia_en_simple_maxi",
        "family": "simple_wiki",
        "title": "Simple English Wikipedia (With Pictures)",
        "topic": "simple_wiki",
        "size_gb": 1.7,
        "updated": "",
        "summary": "Easy-to-read Wikipedia with images included.",
        "url": "https://library.kiwix.org/#lang=eng&q=simple",
        "tier": 2,
    },
    {
        "id": "gutenberg_en_all",
        "family": "gutenberg",
        "title": "Project Gutenberg (English Books)",
        "topic": "books",
        "size_gb": 68.0,
        "updated": "",
        "summary": "Tens of thousands of classic public-domain books and literature.",
        "url": "https://library.kiwix.org/#lang=eng&category=gutenberg",
        "tier": 3,
    },
    {
        "id": "wikisource_en_all_nopic",
        "family": "wikisource",
        "title": "Wikisource (Classic Texts & Docs)",
        "topic": "books",
        "size_gb": 8.0,
        "updated": "",
        "summary": "Large offline library of public-domain books, speeches, and historical texts.",
        "url": "https://library.kiwix.org/#lang=eng&q=wikisource",
        "tier": 2,
    },
    {
        "id": "wikibooks_en_all_nopic",
        "family": "wikibooks",
        "title": "Wikibooks (Open Textbooks)",
        "topic": "books",
        "size_gb": 1.1,
        "updated": "",
        "summary": "Free open-source textbooks covering science, programming, history, and languages.",
        "url": "https://library.kiwix.org/#lang=eng&q=wikibooks",
        "tier": 1,
    },
    {
        "id": "wikihow_en_maxi",
        "family": "wikihow",
        "title": "WikiHow (Practical Guides)",
        "topic": "howto",
        "size_gb": 12.0,
        "updated": "",
        "summary": "Illustrated step-by-step guides for repairs, cooking, crafts, and everyday life.",
        "url": "https://library.kiwix.org/#lang=eng&q=wikihow",
        "tier": 2,
    },
    {
        "id": "appropedia_en_all_maxi",
        "family": "appropedia",
        "title": "Appropedia (Sustainability & DIY)",
        "topic": "howto",
        "size_gb": 0.9,
        "updated": "",
        "summary": "Practical DIY, water, solar, gardening, and off-grid engineering wiki.",
        "url": "https://library.kiwix.org/#lang=eng&q=appropedia",
        "tier": 1,
    },
    {
        "id": "mdwiki_en_all",
        "family": "mdwiki",
        "title": "MDWiki (Medical Encyclopedia)",
        "topic": "medical",
        "size_gb": 1.9,
        "updated": "",
        "summary": "Offline medical reference articles curated for healthcare and first aid.",
        "url": "https://library.kiwix.org/#lang=eng&q=mdwiki",
        "tier": 1,
    },
    {
        "id": "stackoverflow_en_nopic",
        "family": "stackoverflow",
        "title": "Stack Overflow (No Pictures)",
        "topic": "tech",
        "size_gb": 22.0,
        "updated": "",
        "summary": "Massive Q&A database for programming, debugging, and software engineering.",
        "url": "https://library.kiwix.org/#lang=eng&category=stack_exchange",
        "tier": 3,
    },
    {
        "id": "devdocs_en_bundle",
        "family": "devdocs",
        "title": "DevDocs (Programming Docs)",
        "topic": "tech",
        "size_gb": 0.8,
        "updated": "",
        "summary": "Compact API docs for Python, JavaScript, HTML, CSS, and more.",
        "url": "https://library.kiwix.org/#lang=eng&q=devdocs",
        "tier": 1,
    },
    {
        "id": "archlinux_en_all",
        "family": "archwiki",
        "title": "Arch Wiki (Linux Reference)",
        "topic": "tech",
        "size_gb": 0.3,
        "updated": "",
        "summary": "Deep, well-written guides on Linux administration, networking, and systems.",
        "url": "https://library.kiwix.org/#lang=eng&q=archlinux",
        "tier": 1,
    },
    {
        "id": "phet_en_all",
        "family": "phet",
        "title": "PhET Interactive Science Sims",
        "topic": "science",
        "size_gb": 0.2,
        "updated": "",
        "summary": "Interactive offline physics, chemistry, biology, and math simulations.",
        "url": "https://library.kiwix.org/#lang=eng&q=phet",
        "tier": 1,
    },
    {
        "id": "wikiversity_en_all_nopic",
        "family": "wikiversity",
        "title": "Wikiversity (Courses & Notes)",
        "topic": "science",
        "size_gb": 0.5,
        "updated": "",
        "summary": "Structured learning resources across math, science, and engineering.",
        "url": "https://library.kiwix.org/#lang=eng&q=wikiversity",
        "tier": 1,
    },
    {
        "id": "wiktionary_en_all_nopic",
        "family": "wiktionary",
        "title": "Wiktionary (English Dictionary)",
        "topic": "reference",
        "size_gb": 1.4,
        "updated": "",
        "summary": "Comprehensive offline dictionary with definitions, etymology, and usage.",
        "url": "https://library.kiwix.org/#lang=eng&q=wiktionary",
        "tier": 1,
    },
    {
        "id": "wikivoyage_en_all_maxi",
        "family": "wikivoyage",
        "title": "Wikivoyage (Travel Guides)",
        "topic": "reference",
        "size_gb": 1.1,
        "updated": "",
        "summary": "Worldwide offline travel guides, maps, and practical regional tips.",
        "url": "https://library.kiwix.org/#lang=eng&q=wikivoyage",
        "tier": 1,
    },
]


def _classify_kiwix_topic(title: str, name: str, category: str) -> tuple[str, str, int]:
    """Return (topic, family, tier) for a Kiwix OPDS entry."""
    blob = f"{title} {name} {category}".lower()
    if "simple" in blob and "wikipedia" in blob:
        tier = 2 if "maxi" in blob else 1
        return ("simple_wiki", "simple_wiki", tier)
    if "wikipedia" in blob:
        if "top" in blob:
            tier = 1 if "mini" in blob else 2
        elif "all" in blob:
            tier = 3 if "mini" in blob else (4 if "nopic" in blob else 5)
        else:
            tier = 2
        return ("wikipedia", "wikipedia", tier)
    if "gutenberg" in blob:
        return ("books", "gutenberg", 3)
    if "wikisource" in blob:
        return ("books", "wikisource", 2)
    if "wikibooks" in blob:
        return ("books", "wikibooks", 1)
    if "wikihow" in blob:
        return ("howto", "wikihow", 2)
    if "appropedia" in blob or "ifixit" in blob or "surviv" in blob:
        return ("howto", "howto_" + re.sub(r"[^a-z0-9]", "", name.lower())[:16], 1)
    if "mdwiki" in blob or "medic" in blob or "health" in blob:
        return ("medical", "mdwiki" if "mdwiki" in blob else "med_" + re.sub(r"[^a-z0-9]", "", name.lower())[:16], 1)
    if "stackoverflow" in blob or "stack overflow" in blob:
        return ("tech", "stackoverflow", 3)
    if "devdocs" in blob:
        return ("tech", "devdocs", 1)
    if "archlinux" in blob or "arch wiki" in blob or "stackexchange" in blob or "mdn" in blob:
        return ("tech", "tech_" + re.sub(r"[^a-z0-9]", "", name.lower())[:16], 1)
    if "phet" in blob or "wikiversity" in blob or "math" in blob or "physics" in blob or "chem" in blob:
        return ("science", "sci_" + re.sub(r"[^a-z0-9]", "", name.lower())[:16], 1)
    if "wiktionary" in blob:
        return ("reference", "wiktionary", 1)
    if "wikivoyage" in blob:
        return ("reference", "wikivoyage", 1)
    fam = re.sub(r"[^a-z0-9]", "", name.lower())[:20] or "ref_item"
    return ("reference", fam, 1)


def detect_system_specs(storage_path: Path | None = None) -> dict[str, Any]:
    """Best-effort local hardware scan using only Python stdlib."""
    os_name = {"win32": "Windows", "darwin": "macOS"}.get(sys.platform, "Linux")
    cpu_cores = int(os.cpu_count() or 1)

    ram_gb = 0.0
    if sys.platform == "win32":
        try:
            import ctypes

            class MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                ram_gb = round(stat.ullTotalPhys / (1024 ** 3), 1)
        except Exception:
            pass
    else:
        try:
            pages = os.sysconf("SC_PHYS_PAGES")
            page_size = os.sysconf("SC_PAGE_SIZE")
            if pages > 0 and page_size > 0:
                ram_gb = round((pages * page_size) / (1024 ** 3), 1)
        except Exception:
            pass
        if ram_gb <= 0:
            try:
                meminfo = Path("/proc/meminfo").read_text(encoding="utf-8", errors="ignore")
                m = re.search(r"MemTotal:\s+(\d+)\s+kB", meminfo)
                if m:
                    ram_gb = round(int(m.group(1)) / (1024 ** 2), 1)
            except Exception:
                pass

    free_disk_gb = 0.0
    target = storage_path or DATA_DIR
    try:
        probe = target if target.exists() else DATA_DIR
        if not probe.exists():
            probe = Path.home()
        usage = shutil.disk_usage(str(probe))
        free_disk_gb = round(usage.free / (1024 ** 3), 1)
    except Exception:
        pass

    gpu_name = ""
    vram_gb = 0.0
    try:
        smi = shutil.which("nvidia-smi")
        if smi:
            kwargs: dict[str, Any] = {
                "capture_output": True,
                "text": True,
                "timeout": 2.0,
            }
            if sys.platform == "win32":
                kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            proc = subprocess.run(
                [smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                **kwargs,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                first_line = proc.stdout.strip().splitlines()[0]
                parts = [p.strip() for p in first_line.split(",")]
                if len(parts) >= 2:
                    gpu_name = parts[0]
                    vram_gb = round(float(parts[1]) / 1024.0, 1)
    except Exception:
        pass

    return {
        "os_name": os_name,
        "cpu_cores": cpu_cores,
        "ram_gb": ram_gb,
        "free_disk_gb": free_disk_gb,
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
    }
DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434"
DEFAULT_SHORTCUT_EXTS = {
    "html": "com",
    "wiki": "wiki",
    "watch": "watch",
    "read": "read",
    "map": "map",
    "listen": "listen",
}
MAP_TILE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
MAP_MIME_BY_EXT = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}
SHORTCUT_EXT_RE = re.compile(r"^[a-z0-9]{1,20}$")
DUCKTUBE_RESOLUTIONS = ("360p", "480p", "720p")
VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".mov", ".m4v", ".ogv"}


def resolution_sort_key(label: str) -> tuple[int, str]:
    """Sort resolution labels numerically (e.g. 360p < 480p < 720p < 1080p < 4K)."""
    s = (label or "").strip().lower()
    if s in ("8k", "4320p"):
        return (4320, s)
    if s in ("4k", "2160p", "uhd"):
        return (2160, s)
    if s in ("2k", "1440p", "qhd"):
        return (1440, s)
    m = re.match(r"^(\d{3,4})p?$", s)
    if m:
        return (int(m.group(1)), s)
    return (99999, s)


def make_folder_id(label: str, path: str) -> str:
    digest = hashlib.sha1(f"{label}|{path}".encode("utf-8", errors="ignore")).hexdigest()[:12]
    return f"f_{digest}"


_PICK_FOLDER_EXECUTOR = concurrent.futures.ThreadPoolExecutor(
    max_workers=1, thread_name_prefix="tk-folder-picker"
)


def _pick_folder_dialog_impl(initial_dir: str = "", title: str = "Select Folder") -> str | None:
    """Run tkinter folder dialog on the dedicated single UI thread."""
    try:
        import tkinter as tk
        from tkinter import filedialog
    except Exception as exc:
        raise RuntimeError(f"Native folder picker unavailable: {exc}") from exc

    init = ""
    if initial_dir:
        try:
            p = resolve_dir(initial_dir)
            if p.is_dir():
                init = str(p)
        except Exception:
            init = ""

    root = tk.Tk()
    try:
        root.withdraw()
        try:
            root.attributes("-topmost", True)
        except Exception:
            pass
        selected = filedialog.askdirectory(
            parent=root,
            title=title or "Select Folder",
            initialdir=init or None,
            mustexist=False,
        )
        return str(selected) if selected else None
    finally:
        try:
            root.destroy()
        except Exception:
            pass


def pick_folder_dialog(initial_dir: str = "", title: str = "Select Folder") -> str | None:
    """Open a native OS folder picker dialog using stdlib tkinter on a dedicated thread."""
    return _PICK_FOLDER_EXECUTOR.submit(_pick_folder_dialog_impl, initial_dir, title).result()
THUMB_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
READ_TEXT_EXTS = {".txt", ".log", ".csv", ".json"}
READ_MD_EXTS = {".md", ".markdown"}
READ_PDF_EXTS = {".pdf"}
READ_HTML_EXTS = {".html", ".htm"}
READ_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"}
READ_DOC_EXTS = READ_PDF_EXTS | READ_MD_EXTS | READ_TEXT_EXTS | READ_HTML_EXTS
READ_ALL_EXTS = READ_DOC_EXTS | READ_IMAGE_EXTS
READ_CATEGORIES = ("pdf", "markdown", "text", "html", "image")
AUDIO_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".opus", ".m4a", ".aac", ".weba", ".wma"}
AUDIO_CATEGORIES = ("mp3", "wav", "flac", "ogg", "m4a", "other")
ALBUM_COVER_STEMS = ("cover", "folder", "album", "artwork", "front")


def humanize_name(raw: str) -> str:
    """Convert underscores/hyphens to spaces and give a clean display title."""
    cleaned = re.sub(r"[_\-]+", " ", raw).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return raw
    return cleaned.title() if cleaned.islower() or cleaned.isupper() else cleaned


def friendly_zim_name(filename: str) -> str:
    """Make a readable label from a Kiwix .zim filename."""
    stem = filename[:-4] if filename.lower().endswith(".zim") else filename
    # Strip trailing date like _2026-09
    stem = re.sub(r"_\d{4}-\d{2}$", "", stem)
    return humanize_name(stem)


def normalize_title(title: str) -> str:
    """Normalize a result title for same-name grouping across sources."""
    t = title.strip().lower()
    # Strip common trailing site suffixes
    t = re.sub(r"\s+[-–—|]\s+(wikipedia|wiktionary|wikibooks|wikisource|wikiversity|simple wikipedia).*$", "", t)
    t = re.sub(r"[_\-]+", " ", t)
    t = re.sub(r"[^\w\s]", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def format_bytes(num_bytes: int) -> str:
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.1f} {unit}" if unit != "B" else f"{int(size)} B"
        size /= 1024
    return f"{num_bytes} B"


def format_gb(num_bytes: int) -> str:
    gb = num_bytes / (1024 ** 3)
    return f"{gb:.2f} GB"


def default_zim_sort_key(filename: str) -> tuple[int, str]:
    low = filename.lower()
    if "wikipedia_en_top" in low:
        return (1, low)
    if "wikipedia_en-simple" in low:
        return (2, low)
    if "wikipedia_en_all" in low:
        return (3, low)
    if "wikipedia_en_" in low:
        return (4, low)
    return (5, low)


def resolve_dir(path_str: str) -> Path:
    p = Path(os.path.expanduser(path_str))
    if not p.is_absolute():
        p = (BASE_DIR / p).resolve()
    return p


class HtmlMetaParser(HTMLParser):
    """Extract <title> and <meta name="description"> from local HTML files."""

    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.title_parts: list[str] = []
        self.description = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = True
        elif t == "meta":
            attr_map = {k.lower(): (v or "") for k, v in attrs}
            if attr_map.get("name", "").lower() == "description" and attr_map.get("content"):
                self.description = attr_map["content"].strip()

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


class KiwixSearchParser(HTMLParser):
    """Parse HTML results returned by kiwix-serve's /search endpoint."""

    def __init__(self) -> None:
        super().__init__()
        self.results: list[dict[str, str]] = []
        self._in_results = False
        self._results_depth = 0
        self._in_li = False
        self._in_link = False
        self._in_snippet = False
        self._snippet_depth = 0
        self._current: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        cls = attr_map.get("class", "")

        if tag == "div":
            if not self._in_results and "results" in cls.split():
                self._in_results = True
                self._results_depth = 1
            elif self._in_results:
                self._results_depth += 1

        if tag == "li" and self._in_results:
            self._in_li = True
            self._current = {"title": "", "href": "", "snippet": ""}
        elif self._in_li and tag == "a" and not self._current.get("href"):
            href = attr_map.get("href", "")
            if href:
                self._current["href"] = href
                self._in_link = True
        elif self._in_snippet and tag in ("div", "cite"):
            self._snippet_depth += 1
        elif self._in_li and tag == "cite":
            self._in_snippet = True
            self._snippet_depth = 1
        elif self._in_li and tag == "div" and ("snippet" in cls.split() or "result-snippet" in cls.split()):
            self._in_snippet = True
            self._snippet_depth = 1

    def handle_endtag(self, tag: str) -> None:
        if self._in_link and tag == "a":
            self._in_link = False
        elif self._in_snippet and tag in ("div", "cite"):
            self._snippet_depth -= 1
            if self._snippet_depth <= 0:
                self._in_snippet = False
        elif self._in_li and tag == "li":
            if self._current.get("title") and self._current.get("href"):
                self._current["title"] = re.sub(r"\s+", " ", self._current["title"]).strip()
                snippet = re.sub(r"\s+", " ", self._current["snippet"]).strip()
                if len(snippet) > 260:
                    snippet = snippet[:257].rstrip() + "..."
                self._current["snippet"] = snippet
                self.results.append(self._current)
            self._in_li = False
            self._in_link = False
            self._in_snippet = False
            self._snippet_depth = 0
            self._current = {}

        if self._in_results and tag == "div":
            self._results_depth -= 1
            if self._results_depth <= 0:
                self._in_results = False
                self._results_depth = 0

    def handle_data(self, data: str) -> None:
        if self._in_link:
            self._current["title"] += data
        elif self._in_snippet:
            self._current["snippet"] += data


class ArticleTextExtractor(HTMLParser):
    """Extract clean readable body text from a Kiwix HTML article for AI grounding."""

    _SKIP_TAGS = {"script", "style", "nav", "header", "footer", "noscript", "svg", "aside", "form"}
    _BLOCK_TAGS = {"p", "h1", "h2", "h3", "h4", "li", "br", "tr", "blockquote", "div", "article", "section"}

    def __init__(self, max_chars: int = 1800) -> None:
        super().__init__()
        self.max_chars = max_chars
        self._skip_depth = 0
        self._parts: list[str] = []
        self._total = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS:
            self._skip_depth += 1
        elif self._skip_depth == 0 and t in self._BLOCK_TAGS and self._parts and self._parts[-1] != "\n":
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif self._skip_depth == 0 and t in self._BLOCK_TAGS and self._parts and self._parts[-1] != "\n":
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0 or self._total >= self.max_chars:
            return
        text = re.sub(r"\s+", " ", data)
        if not text.strip():
            return
        self._parts.append(text)
        self._total += len(text)

    def get_text(self) -> str:
        raw = "".join(self._parts)
        raw = re.sub(r"[ \t]+", " ", raw)
        raw = re.sub(r"\n{3,}", "\n\n", raw)
        return raw.strip()[: self.max_chars]


COMMON_TYPOS: dict[str, str] = {
    "teh": "the",
    "hte": "the",
    "adn": "and",
    "nad": "and",
    "taht": "that",
    "thta": "that",
    "wiht": "with",
    "wtih": "with",
    "yu": "you",
    "yuo": "you",
    "jsut": "just",
    "konw": "know",
    "knwo": "know",
    "waht": "what",
    "hwat": "what",
    "whta": "what",
    "wich": "which",
    "whcih": "which",
    "becuase": "because",
    "beacuse": "because",
    "becasue": "because",
    "recieve": "receive",
    "receve": "receive",
    "seperate": "separate",
    "definately": "definitely",
    "definitly": "definitely",
    "wierd": "weird",
    "untill": "until",
    "occured": "occurred",
    "occurr": "occur",
    "goverment": "government",
    "governement": "government",
    "enviroment": "environment",
    "necesary": "necessary",
    "neccessary": "necessary",
    "tommorow": "tomorrow",
    "tomorow": "tomorrow",
    "diffrent": "different",
    "diferent": "different",
    "histroy": "history",
    "hsitory": "history",
    "scince": "science",
    "sceince": "science",
    "sciense": "science",
    "phyiscs": "physics",
    "phsyics": "physics",
    "chemisty": "chemistry",
    "chemsitry": "chemistry",
    "geograhy": "geography",
    "geograhpy": "geography",
    "biolog": "biology",
    "bioloigy": "biology",
    "compter": "computer",
    "computor": "computer",
    "comuter": "computer",
    "progam": "program",
    "progarm": "program",
    "interent": "internet",
    "intenet": "internet",
    "wether": "weather",
    "weahter": "weather",
    "knowlege": "knowledge",
    "langauge": "language",
    "languge": "language",
    "mounatin": "mountain",
    "moutain": "mountain",
    "aniaml": "animal",
    "animla": "animal",
    "dinasour": "dinosaur",
    "dinsoaur": "dinosaur",
    "planit": "planet",
    "plnaet": "planet",
    "qunatum": "quantum",
    "quantm": "quantum",
    "socer": "soccer",
    "soccerr": "soccer",
    "dukk": "duck",
    "dukc": "duck",
    "malard": "mallard",
    "malards": "mallards",
    "wikipeda": "wikipedia",
    "wikipeida": "wikipedia",
    "wikipidea": "wikipedia",
    "mesage": "message",
    "messgae": "message",
    "sentnce": "sentence",
    "sentece": "sentence",
    "sentnece": "sentence",
    "exmaple": "example",
    "exampel": "example",
    "anwer": "answer",
    "anser": "answer",
    "qustion": "question",
    "quesiton": "question",
    "serach": "search",
    "saerch": "search",
    "resutls": "results",
    "resuts": "results",
    "reslut": "result",
    "intresting": "interesting",
    "intersting": "interesting",
    "importnat": "important",
    "imporant": "important",
    "realy": "really",
    "relly": "really",
    "thier": "their",
    "freind": "friend",
    "beleive": "believe",
    "peopel": "people",
    "poeple": "people",
    "persno": "person",
    "bussiness": "business",
    "busines": "business",
    "calender": "calendar",
    "camrea": "camera",
    "coler": "color",
    "coutry": "country",
    "cntry": "country",
    "excersise": "exercise",
    "exercize": "exercise",
    "famliy": "family",
    "fave": "favorite",
    "favrite": "favorite",
    "firts": "first",
    "foriegn": "foreign",
    "forgt": "forget",
    "genral": "general",
    "guiter": "guitar",
    "gutar": "guitar",
    "hapen": "happen",
    "happend": "happened",
    "helth": "health",
    "hieght": "height",
    "holidy": "holiday",
    "humna": "human",
    "infromation": "information",
    "infomation": "information",
    "islnad": "island",
    "libary": "library",
    "librray": "library",
    "littel": "little",
    "machne": "machine",
    "maching": "machine",
    "medecine": "medicine",
    "medcine": "medicine",
    "millon": "million",
    "minuet": "minute",
    "mornig": "morning",
    "musci": "music",
    "natur": "nature",
    "numbr": "number",
    "numebr": "number",
    "ocena": "ocean",
    "ofline": "offline",
    "origianl": "original",
    "paernt": "parent",
    "picutre": "picture",
    "pictrue": "picture",
    "piza": "pizza",
    "politic": "politics",
    "populaton": "population",
    "posible": "possible",
    "prolem": "problem",
    "problme": "problem",
    "quikly": "quickly",
    "recpie": "recipe",
    "receipe": "recipe",
    "rember": "remember",
    "remeber": "remember",
    "resturant": "restaurant",
    "restaraunt": "restaurant",
    "rivver": "river",
    "schol": "school",
    "shcool": "school",
    "sience": "science",
    "simpe": "simple",
    "smal": "small",
    "sometime": "sometimes",
    "somthing": "something",
    "speling": "spelling",
    "stor": "store",
    "stroy": "story",
    "studnt": "student",
    "studnet": "student",
    "suger": "sugar",
    "suprise": "surprise",
    "syrum": "syrup",
    "systm": "system",
    "techer": "teacher",
    "techr": "teacher",
    "teprature": "temperature",
    "temprature": "temperature",
    "toda": "today",
    "todya": "today",
    "togther": "together",
    "togehter": "together",
    "trvel": "travel",
    "undestand": "understand",
    "univeristy": "university",
    "universty": "university",
    "usaly": "usually",
    "usally": "usually",
    "vaction": "vacation",
    "vegetabel": "vegetable",
    "vido": "video",
    "vidoe": "video",
    "warter": "water",
    "watr": "water",
    "wondr": "wonder",
    "wrld": "world",
    "writting": "writing",
    "wrting": "writing",
    "yestarday": "yesterday",
    "yestrday": "yesterday",
}


class SpellCorrector:
    """Fast, offline Norvig-style spell corrector using bundled + library vocabulary,
    English suffix/stem recognition, QWERTY neighbor scoring, and local ignored words."""

    _ALPHABET = "abcdefghijklmnopqrstuvwxyz"
    _TOKEN_RE = re.compile(r"([A-Za-z0-9_./'\-]+)")
    _PURE_ALPHA_RE = re.compile(r"^[A-Za-z]+$")
    _QWERTY_NEIGHBORS: dict[str, str] = {
        "a": "qwsz", "b": "vghn", "c": "xdfv", "d": "erfcxs", "e": "wsdr",
        "f": "rtgvcd", "g": "tyhbvf", "h": "yujnbg", "i": "ujko", "j": "uikmnh",
        "k": "ijolm", "l": "okp", "m": "njk", "n": "bhjm", "o": "iklp",
        "p": "ol", "q": "wa", "r": "edft", "s": "wedxza", "t": "rfgy",
        "u": "yhji", "v": "cfgb", "w": "qase", "x": "zsdc", "y": "tghu",
        "z": "asx",
    }

    def __init__(self, wordlist_path: Path, ignored_path: Path | None = None) -> None:
        self._lock = threading.RLock()
        self._base_words: dict[str, int] = {}
        self._words: dict[str, int] = {}
        self._ignored_path = ignored_path
        self._ignored_words: set[str] = set()
        self._load_base(wordlist_path)
        self._load_ignored()

    def _load_ignored(self) -> None:
        if not self._ignored_path or not self._ignored_path.is_file():
            return
        try:
            data = json.loads(self._ignored_path.read_text(encoding="utf-8-sig"))
        except Exception:
            return
        if isinstance(data, list):
            self._ignored_words = {
                str(w).strip().lower() for w in data if isinstance(w, str) and w.strip().isalpha()
            }

    def add_ignored_words(self, words: list[str]) -> list[str]:
        with self._lock:
            added: list[str] = []
            for raw in words:
                if not isinstance(raw, str):
                    continue
                w = raw.strip().lower()
                if not w or not w.isalpha() or len(w) > 64:
                    continue
                if w not in self._ignored_words:
                    self._ignored_words.add(w)
                    added.append(w)
            if added and self._ignored_path is not None:
                # Cap stored list so it stays tiny
                items = sorted(self._ignored_words)[-5000:]
                self._ignored_words = set(items)
                self._ignored_path.parent.mkdir(parents=True, exist_ok=True)
                payload = json.dumps(items, indent=2)
                fd, tmp_name = tempfile.mkstemp(
                    prefix=".autocorrect_ignored.", suffix=".tmp", dir=str(self._ignored_path.parent)
                )
                try:
                    with os.fdopen(fd, "w", encoding="utf-8") as f:
                        f.write(payload)
                    os.replace(tmp_name, self._ignored_path)
                except Exception:
                    try:
                        os.unlink(tmp_name)
                    except OSError:
                        pass
                    raise
            return added

    def _load_base(self, path: Path) -> None:
        if not path.is_file():
            return
        try:
            lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            return
        total = max(len(lines), 1)
        for idx, raw in enumerate(lines):
            w = raw.strip().lower()
            if not w or not w.isalpha():
                continue
            # Higher score for words appearing earlier in the frequency list
            score = max(1, total - idx)
            if score > self._base_words.get(w, 0):
                self._base_words[w] = score
        # Ensure all common typo targets exist with high weight
        for target in COMMON_TYPOS.values():
            t = target.lower()
            if t.isalpha():
                self._base_words[t] = max(self._base_words.get(t, 0), total // 2)
        self._words = dict(self._base_words)

    def register_terms(self, terms: list[str]) -> None:
        merged = dict(self._base_words)
        boost = max(merged.values(), default=1000) // 3
        for term in terms:
            for tok in re.findall(r"[A-Za-z]{3,}", term or ""):
                low = tok.lower()
                if low not in merged:
                    merged[low] = max(100, boost)
                else:
                    merged[low] = max(merged[low], boost)
        self._words = merged

    def _is_known_word(self, low: str) -> bool:
        if low in self._words:
            return True
        if len(low) < 4:
            return False
        # Plurals and 3rd-person singular
        if low.endswith("ies") and len(low) >= 5 and (low[:-3] + "y") in self._words:
            return True
        if low.endswith("ied") and len(low) >= 5 and (low[:-3] + "y") in self._words:
            return True
        if low.endswith("es") and len(low) >= 5 and low[:-2] in self._words:
            return True
        if low.endswith("s") and not low.endswith("ss") and low[:-1] in self._words:
            return True
        # Verb & adjective inflections: -ing, -ed, -er, -est, -ly, -ness, -ment
        for suffix in ("ing", "ed", "er", "est"):
            if low.endswith(suffix) and len(low) > len(suffix) + 2:
                stem = low[: -len(suffix)]
                if stem in self._words or (stem + "e") in self._words:
                    return True
                # Doubled consonant: running -> run, stopped -> stop, bigger -> big
                if len(stem) >= 4 and stem[-1] == stem[-2] and stem[:-1] in self._words:
                    return True
                # -ier / -iest: happier -> happy, happiest -> happy
                if suffix in ("er", "est") and stem.endswith("i") and (stem[:-1] + "y") in self._words:
                    return True
        if low.endswith("ly") and len(low) >= 5:
            stem = low[:-2]
            if stem in self._words or (stem + "e") in self._words:
                return True
            if stem.endswith("i") and (stem[:-1] + "y") in self._words:
                return True
        if low.endswith("ness") and len(low) >= 7:
            stem = low[:-4]
            if stem in self._words or (stem.endswith("i") and (stem[:-1] + "y") in self._words):
                return True
        if low.endswith("ment") and len(low) >= 7 and low[:-4] in self._words:
            return True
        return False

    @staticmethod
    def _edits1(word: str) -> set[str]:
        splits = [(word[:i], word[i:]) for i in range(len(word) + 1)]
        deletes = [L + R[1:] for L, R in splits if R]
        transposes = [L + R[1] + R[0] + R[2:] for L, R in splits if len(R) > 1]
        replaces = [L + c + R[1:] for L, R in splits if R for c in SpellCorrector._ALPHABET]
        inserts = [L + c + R for L, R in splits for c in SpellCorrector._ALPHABET]
        return set(deletes + transposes + replaces + inserts)

    @classmethod
    def _edits1_weighted(cls, word: str) -> dict[str, float]:
        weights: dict[str, float] = {}

        def bump(cand: str, w: float) -> None:
            if w > weights.get(cand, 0.0):
                weights[cand] = w

        splits = [(word[:i], word[i:]) for i in range(len(word) + 1)]
        for L, R in splits:
            if R:
                bump(L + R[1:], 1.25)  # delete (omitted key)
                orig_ch = R[0]
                neighbors = cls._QWERTY_NEIGHBORS.get(orig_ch, "")
                for c in cls._ALPHABET:
                    if c != orig_ch:
                        bump(L + c + R[1:], 2.0 if c in neighbors else 1.0)
            if len(R) > 1:
                bump(L + R[1] + R[0] + R[2:], 2.4)  # adjacent transposition
            for c in cls._ALPHABET:
                bump(L + c + R, 1.25)  # insert (extra key)
        return weights

    @staticmethod
    def _match_case(original: str, corrected: str) -> str:
        if original.isupper() and len(original) > 1:
            return corrected.upper()
        if original[0].isupper():
            return corrected[:1].upper() + corrected[1:]
        return corrected

    _NUMBER_ROW_SLIPS: dict[str, str] = {
        "1": "q", "2": "qw", "3": "we", "4": "er", "5": "rt",
        "6": "ty", "7": "yu", "8": "ui", "9": "io", "0": "op",
    }

    def _suggest_word(self, word: str) -> str:
        # Handle accidental single number-row slip inside a word (e.g. "plau9ing" -> "playing")
        if not self._PURE_ALPHA_RE.match(word):
            if (
                word.isalnum()
                and not word.isupper()
                and sum(ch.isdigit() for ch in word) == 1
                and sum(ch.isalpha() for ch in word) >= 4
                and not word[0].isdigit()
            ):
                digit_idx = next(i for i, ch in enumerate(word) if ch.isdigit())
                # Skip trailing version numbers like "python3" or "html5"
                if digit_idx < len(word) - 1:
                    d_ch = word[digit_idx]
                    slips = self._NUMBER_ROW_SLIPS.get(d_ch, "")
                    low_word = word.lower()
                    alpha_cands: list[str] = []
                    for rep in slips:
                        alt = low_word[:digit_idx] + rep + low_word[digit_idx + 1 :]
                        if self._is_known_word(alt):
                            alpha_cands.append(alt)
                    if alpha_cands:
                        return self._match_case(word, alpha_cands[0])
                    # Also try deleting the stray digit (e.g. "pla9ying" -> "playing")
                    deleted = low_word[:digit_idx] + low_word[digit_idx + 1 :]
                    if self._is_known_word(deleted):
                        return self._match_case(word, deleted)
                    # Fall through: try deleting the stray digit (e.g. "plau9ing" -> "plauing")
                    # and replacing with likely number-row keys, then run weighted edits1.
                    best_fallbacks: list[tuple[float, str]] = []
                    seed_alts = [deleted] + [
                        low_word[:digit_idx] + rep + low_word[digit_idx + 1 :] for rep in slips
                    ]
                    for alt in seed_alts:
                        e1w = self._edits1_weighted(alt)
                        for c, w in e1w.items():
                            if self._is_known_word(c):
                                base_score = self._words.get(c, 500)
                                best_fallbacks.append((base_score * w, c))
                    if best_fallbacks:
                        best = max(best_fallbacks, key=lambda x: x[0])[1]
                        return self._match_case(word, best)
            return word

        low = word.lower()
        # User explicitly chose "Don't correct again" for this word
        if low in self._ignored_words:
            return word
        # Preserve ALL-CAPS acronyms like NASA, HTML, DNA, AI
        if word.isupper() and len(word) >= 2 and low not in COMMON_TYPOS:
            return word
        if low in COMMON_TYPOS:
            return self._match_case(word, COMMON_TYPOS[low])
        if len(low) <= 2 or self._is_known_word(low):
            return word

        e1_weighted = self._edits1_weighted(low)
        cand1 = [(c, w) for c, w in e1_weighted.items() if self._is_known_word(c)]
        if cand1:
            best = max(cand1, key=lambda item: self._words.get(item[0], 500) * item[1])[0]
            return self._match_case(word, best)

        if 5 <= len(low) <= 16:
            cand2: set[str] = set()
            for e in e1_weighted:
                for w in self._edits1(e):
                    if self._is_known_word(w):
                        cand2.add(w)
            if cand2:
                best = max(cand2, key=lambda c: self._words.get(c, 500))
                if self._words.get(best, 500) >= 80:
                    return self._match_case(word, best)

        return word

    def correct_query(self, query: str) -> dict[str, Any]:
        original = (query or "").strip()
        if not original:
            return {"original": "", "corrected": "", "changed": False, "changes": []}

        changes: list[dict[str, str]] = []
        parts = self._TOKEN_RE.split(original)
        out_parts: list[str] = []
        for idx, part in enumerate(parts):
            if idx % 2 == 1:
                fixed = self._suggest_word(part)
                if fixed != part:
                    changes.append({"from": part, "to": fixed})
                out_parts.append(fixed)
            else:
                out_parts.append(part)

        corrected = "".join(out_parts)
        return {
            "original": original,
            "corrected": corrected,
            "changed": corrected.lower() != original.lower(),
            "changes": changes,
        }


_LOOPBACK_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class DuckSearchApp:
    def __init__(self, auto_start_kiwix: bool = False) -> None:
        self.lock = threading.RLock()
        self._translator_lock = threading.Lock()
        self._shutting_down: bool = False
        self.kiwix_proc: subprocess.Popen[bytes] | None = None
        self.kiwix_books: dict[str, dict[str, str]] = {}  # zim_filename -> {content_id, title, summary}
        self.kiwix_error: str = ""
        self.kiwix_running_key: tuple[Any, ...] = ()
        self._kiwix_starting: bool = False
        self._kiwix_last_fail_key: tuple[Any, ...] = ()
        self._kiwix_last_fail_at: float = 0.0
        self._kiwix_enabled_paths: list[str] = []
        self._ducktube_folder_map: dict[str, Path] = {}
        self._maps_registry: dict[str, dict[str, Any]] = {}
        self._has_explicit_ducktube_mode: bool = False
        self._ram_search_history: list[dict[str, Any]] = []
        self._disk_search_history: list[dict[str, Any]] | None = None
        self._bookmarks_cache: list[dict[str, Any]] | None = None
        self._profiles_data: dict[str, Any] | None = None
        self._unlocked_profile_id: str | None = None
        self._profile_ram_history: dict[str, list[dict[str, Any]]] = {}
        self._duckmail_data: dict[str, Any] | None = None
        self.config: dict[str, Any] = self._load_config()
        ensure_data_dir_seeded()
        self._migrate_ducktube_config()
        self._ducktube_folder_map = {
            item["id"]: resolve_dir(item["path"]) for item in self.get_ducktube_folders()
        }
        self.ensure_vids_dirs()
        self.ensure_reads_dir()
        self.ensure_maps_dir()
        self.ensure_audio_dir()
        self.spell_corrector = SpellCorrector(STATIC_DIR / "common_words.txt", AUTOCORRECT_IGNORED_PATH)
        self.sync_sources()
        self._refresh_spell_vocab()
        if auto_start_kiwix:
            self._ensure_kiwix_running(force=True)

    def start(self) -> None:
        """Start background services (kiwix-serve) once this instance owns the HTTP port."""
        self._ensure_kiwix_running(force=True)

    def _default_config(self) -> dict[str, Any]:
        return {
            "kiwix_dir": DEFAULT_KIWIX_DIR,
            "html_dir": DEFAULT_HTML_DIR,
            "vids_dir": DEFAULT_VIDS_DIR,
            "ducktube_mode": "simple",
            "ducktube_folders": [],
            "reads_dir": DEFAULT_READS_DIR,
            "maps_dir": DEFAULT_MAPS_DIR,
            "audio_dir": DEFAULT_AUDIO_DIR,
            "translator_enabled": False,
            "translator_dir": DEFAULT_TRANSLATOR_DIR,
            "theme": "light",
            "duplicate_label": "Show other results with same name",
            "shortcut_exts": dict(DEFAULT_SHORTCUT_EXTS),
            "home_wallpaper": "",
            "home_wallpaper_dim": 35,
            "home_bg_mode": "default",
            "home_bg_color": "#1e3a5f",
            "ollama_enabled": False,
            "ollama_url": DEFAULT_OLLAMA_URL,
            "ollama_model": "",
            "ollama_search_zim": "",
            "ollama_math_mode": "latex",
            "search_history_mode": "off",
            "search_history_days": 7,
            "port": 8080,
            "kiwix_port": 8081,
            "sources": [
                {
                    "id": "local_html",
                    "type": "html",
                    "name": "Local HTML Files",
                    "enabled": True,
                },
                {
                    "id": "ducktube",
                    "type": "ducktube",
                    "name": "DuckTube Videos",
                    "enabled": True,
                },
                {
                    "id": "littlereads",
                    "type": "littlereads",
                    "name": "Little Reads",
                    "enabled": True,
                },
                {
                    "id": "duckmaps",
                    "type": "duckmaps",
                    "name": "DuckMaps",
                    "enabled": True,
                },
                {
                    "id": "duckaudios",
                    "type": "duckaudios",
                    "name": "DuckAudios",
                    "enabled": True,
                },
            ],
        }

    def _load_config(self) -> dict[str, Any]:
        defaults = self._default_config()
        self._has_explicit_ducktube_mode = False
        if CONFIG_PATH.exists():
            try:
                loaded = json.loads(CONFIG_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(loaded, dict):
                    self._has_explicit_ducktube_mode = loaded.get("ducktube_mode") in ("simple", "advanced")
                    defaults.update(loaded)
            except Exception as exc:
                print(f"[warn] Could not read config.json: {exc}", file=sys.stderr)
        return defaults

    def _save_config(self) -> None:
        with self.lock:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            data = json.dumps(self.config, indent=2)
            fd, tmp_name = tempfile.mkstemp(prefix=".config.", suffix=".tmp", dir=str(DATA_DIR))
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    fh.write(data)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp_name, CONFIG_PATH)
            except Exception:
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
                raise

    def _migrate_ducktube_config(self) -> None:
        """Preserve legacy 360p/480p/720p subfolders if an existing config lacks ducktube_mode."""
        if self._has_explicit_ducktube_mode:
            return
        vids_dir = resolve_dir(self.config.get("vids_dir", DEFAULT_VIDS_DIR))
        legacy_folders: list[dict[str, str]] = []
        has_legacy_videos = False
        for res in DUCKTUBE_RESOLUTIONS:
            sub = vids_dir / res
            if sub.is_dir():
                try:
                    if any(c.is_file() and c.suffix.lower() in VIDEO_EXTS for c in sub.iterdir()):
                        has_legacy_videos = True
                except OSError:
                    pass
                legacy_folders.append({"label": res, "path": str(sub)})
        if has_legacy_videos:
            self.config["ducktube_mode"] = "advanced"
            self.config["ducktube_folders"] = legacy_folders
            if CONFIG_PATH.exists():
                self._save_config()
        else:
            self.config["ducktube_mode"] = "simple"
            if not isinstance(self.config.get("ducktube_folders"), list):
                self.config["ducktube_folders"] = []

    def get_ducktube_mode(self) -> str:
        mode = self.config.get("ducktube_mode", "simple")
        return mode if mode in ("simple", "advanced") else "simple"

    def get_ducktube_folders(self) -> list[dict[str, str]]:
        raw = self.config.get("ducktube_folders")
        out: list[dict[str, str]] = []
        if isinstance(raw, list):
            for item in raw:
                if not isinstance(item, dict):
                    continue
                label = str(item.get("label") or "").strip()
                path = str(item.get("path") or "").strip()
                if not path:
                    continue
                if not label:
                    label = Path(path).name or "Video"
                out.append({
                    "id": make_folder_id(label, path),
                    "label": label,
                    "path": path,
                })
        out.sort(key=lambda x: resolution_sort_key(x["label"]))
        return out

    def get_ducktube_folder_map(self) -> dict[str, Path]:
        with self.lock:
            return dict(self._ducktube_folder_map)

    def ensure_vids_dirs(self) -> Path:
        vids_dir = resolve_dir(self.config.get("vids_dir", DEFAULT_VIDS_DIR))
        try:
            vids_dir.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            print(f"[warn] Could not create DuckTube folder at {vids_dir}: {exc}", file=sys.stderr)
        return vids_dir

    def ensure_reads_dir(self) -> Path:
        reads_dir = resolve_dir(self.config.get("reads_dir", DEFAULT_READS_DIR))
        try:
            reads_dir.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            print(f"[warn] Could not create Little Reads folder at {reads_dir}: {exc}", file=sys.stderr)
        return reads_dir

    def ensure_maps_dir(self) -> Path:
        maps_dir = resolve_dir(self.config.get("maps_dir", DEFAULT_MAPS_DIR))
        try:
            maps_dir.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            print(f"[warn] Could not create DuckMaps folder at {maps_dir}: {exc}", file=sys.stderr)
        return maps_dir

    def ensure_audio_dir(self) -> Path:
        audio_dir = resolve_dir(self.config.get("audio_dir", DEFAULT_AUDIO_DIR))
        try:
            audio_dir.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            print(f"[warn] Could not create DuckAudios folder at {audio_dir}: {exc}", file=sys.stderr)
        return audio_dir

    def get_translator_dir(self, create: bool = False) -> Path:
        tdir = resolve_dir(self.config.get("translator_dir", DEFAULT_TRANSLATOR_DIR))
        if create:
            try:
                tdir.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                print(f"[warn] Could not create Translator folder at {tdir}: {exc}", file=sys.stderr)
        return tdir

    def _translator_engine_status(self, tdir: Path) -> tuple[bool, int]:
        engine_dir = tdir / "engine"
        if not engine_dir.is_dir():
            return (False, 0)
        total = 0
        for rel in BERGAMOT_ENGINE_FILES:
            fpath = engine_dir / rel
            if not fpath.is_file():
                return (False, total)
            try:
                sz = fpath.stat().st_size
                if sz <= 0:
                    return (False, total)
                total += sz
            except OSError:
                return (False, total)
        return (True, total)

    def _translator_installed_models(self, tdir: Path) -> dict[str, dict[str, Any]]:
        models_dir = tdir / "models"
        installed: dict[str, dict[str, Any]] = {}
        if not models_dir.is_dir():
            return installed
        for pdir in models_dir.iterdir():
            if not pdir.is_dir():
                continue
            pair = pdir.name
            manifest_path = pdir / "manifest.json"
            if not manifest_path.is_file():
                continue
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception:
                continue
            if not isinstance(manifest, dict):
                continue
            total_bytes = 0
            valid = True
            for part, info in manifest.items():
                if not isinstance(info, dict) or not info.get("name"):
                    continue
                fpath = pdir / info["name"]
                if not fpath.is_file():
                    valid = False
                    break
                try:
                    total_bytes += fpath.stat().st_size
                except OSError:
                    valid = False
                    break
            if valid and manifest:
                installed[pair] = {
                    "pair": pair,
                    "bytes": total_bytes,
                    "size_label": format_bytes(total_bytes),
                    "manifest": manifest,
                }
        return installed

    def get_translator_status(self) -> dict[str, Any]:
        tdir = self.get_translator_dir(create=False)
        engine_ok, engine_bytes = self._translator_engine_status(tdir)
        installed_models = self._translator_installed_models(tdir)
        installed_pairs = sorted(installed_models.keys())

        packs: list[dict[str, Any]] = []
        total_model_bytes = sum(m["bytes"] for m in installed_models.values())
        for pack in TRANSLATOR_PACKS:
            pairs = pack["pairs"]
            pack_installed = all(p in installed_models for p in pairs)
            pack_bytes = sum(installed_models[p]["bytes"] for p in pairs if p in installed_models)
            packs.append({
                "code": pack["code"],
                "name": pack["name"],
                "pairs": pairs,
                "approx_mb": pack["approx_mb"],
                "installed": pack_installed,
                "bytes": pack_bytes,
                "size_label": format_bytes(pack_bytes) if pack_bytes else f"~{pack['approx_mb']} MB",
            })

        installed_langs = []
        if any(p.startswith("en") for p in installed_pairs) or any(p.endswith("en") for p in installed_pairs):
            installed_langs.append({"code": "en", "name": TRANSLATOR_LANGUAGES["en"]})
        for pack in packs:
            if pack["installed"]:
                installed_langs.append({"code": pack["code"], "name": pack["name"].replace(" (to English)", "")})

        return {
            "enabled": bool(self.config.get("translator_enabled", False)),
            "translator_dir": str(tdir),
            "engine_installed": engine_ok,
            "engine_bytes": engine_bytes,
            "engine_size_label": format_bytes(engine_bytes) if engine_ok else "~5.3 MB",
            "installed_pairs": installed_pairs,
            "installed_languages": installed_langs,
            "packs": packs,
            "total_bytes": engine_bytes + total_model_bytes,
            "total_size_label": format_bytes(engine_bytes + total_model_bytes),
        }

    def get_translator_registry(self) -> dict[str, Any]:
        tdir = self.get_translator_dir(create=False)
        installed_models = self._translator_installed_models(tdir)
        registry: dict[str, Any] = {}
        for pair, entry in installed_models.items():
            rewritten: dict[str, Any] = {}
            for part, info in entry["manifest"].items():
                if not isinstance(info, dict) or not info.get("name"):
                    continue
                item = dict(info)
                item["name"] = f"/translator-assets/models/{pair}/{info['name']}"
                rewritten[part] = item
            registry[pair] = rewritten
        return registry

    @staticmethod
    def _fetch_url_bytes(url: str, timeout: float = 120.0) -> bytes:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "OfflineMallards/1.0",
                "Accept-Encoding": "gzip",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            enc = (resp.headers.get("Content-Encoding") or "").lower()
            if "gzip" in enc:
                try:
                    raw = gzip.decompress(raw)
                except OSError:
                    pass
            return raw

    @staticmethod
    def _atomic_write_bytes(dest: Path, data: bytes) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(prefix=f".{dest.name}.", suffix=".tmp", dir=str(dest.parent))
        try:
            with os.fdopen(fd, "wb") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, dest)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def download_translator_pack(self, lang_code: str) -> dict[str, Any]:
        code = (lang_code or "").strip().lower()
        pack = None
        if code != "_engine":
            pack = next((p for p in TRANSLATOR_PACKS if p["code"] == code), None)
            if not pack:
                raise ValueError(f"Unknown language pack: {lang_code}")

        with self._translator_lock:
            tdir = self.get_translator_dir(create=True)
            engine_dir = tdir / "engine"

            engine_ok, _ = self._translator_engine_status(tdir)
            if not engine_ok or code == "_engine":
                for rel in BERGAMOT_ENGINE_FILES:
                    dest = engine_dir / rel
                    data = self._fetch_url_bytes(f"{BERGAMOT_ENGINE_BASE_URL}/{rel}", timeout=120.0)
                    if not data:
                        raise ValueError(f"Empty response downloading engine file: {rel}")
                    self._atomic_write_bytes(dest, data)

            if code == "_engine":
                return {"ok": True, "status": self.get_translator_status()}

            assert pack is not None
            reg_bytes = self._fetch_url_bytes(BERGAMOT_REGISTRY_URL, timeout=30.0)
            remote_registry = json.loads(reg_bytes.decode("utf-8"))

            created_dirs: list[Path] = []
            try:
                for pair in pack["pairs"]:
                    pair_entry = remote_registry.get(pair)
                    if not isinstance(pair_entry, dict):
                        raise ValueError(f"Language pair '{pair}' not found in Bergamot registry.")
                    pair_dir = tdir / "models" / pair
                    existed = pair_dir.exists()
                    pair_dir.mkdir(parents=True, exist_ok=True)
                    if not existed:
                        created_dirs.append(pair_dir)
                    saved_manifest: dict[str, Any] = {}
                    for part, info in pair_entry.items():
                        if not isinstance(info, dict) or not info.get("name"):
                            continue
                        fname = Path(info["name"]).name
                        file_url = f"{BERGAMOT_MODELS_BASE_URL}/{pair}/{fname}"
                        data = self._fetch_url_bytes(file_url, timeout=180.0)
                        expected_hash = (info.get("expectedSha256Hash") or "").strip().lower()
                        if expected_hash:
                            actual_hash = hashlib.sha256(data).hexdigest().lower()
                            if actual_hash != expected_hash:
                                raise ValueError(f"Checksum mismatch for {fname}")
                        self._atomic_write_bytes(pair_dir / fname, data)
                        saved_manifest[part] = dict(info, name=fname)
                    self._atomic_write_bytes(
                        pair_dir / "manifest.json",
                        json.dumps(saved_manifest, indent=2).encode("utf-8"),
                    )
            except Exception:
                for d in created_dirs:
                    shutil.rmtree(d, ignore_errors=True)
                raise

            return {"ok": True, "status": self.get_translator_status()}

    def delete_translator_pack(self, lang_code: str) -> dict[str, Any]:
        code = (lang_code or "").strip().lower()
        pack = None
        if code != "_engine":
            pack = next((p for p in TRANSLATOR_PACKS if p["code"] == code), None)
            if not pack:
                raise ValueError(f"Unknown language pack: {lang_code}")

        with self._translator_lock:
            tdir = self.get_translator_dir(create=False)
            if code == "_engine":
                engine_dir = tdir / "engine"
                if engine_dir.is_dir():
                    shutil.rmtree(engine_dir, ignore_errors=True)
                return {"ok": True, "status": self.get_translator_status()}

            assert pack is not None
            for pair in pack["pairs"]:
                pair_dir = tdir / "models" / pair
                if pair_dir.is_dir():
                    shutil.rmtree(pair_dir, ignore_errors=True)
            return {"ok": True, "status": self.get_translator_status()}

    def rescan_library(self) -> dict[str, Any]:
        self.sync_sources()
        self._refresh_spell_vocab()
        self._ensure_kiwix_running(force=False)
        return self.get_public_state()

    def pick_lucky_item(self) -> dict[str, Any]:
        with self.lock:
            enabled_map = {
                str(s.get("id") or ""): bool(s.get("enabled", True))
                for s in self.config.get("sources", [])
                if isinstance(s, dict)
            }
        candidates: list[dict[str, str]] = []
        if enabled_map.get("local_html", True):
            for app_item in self.discover_html_apps():
                candidates.append({
                    "title": app_item.get("name", "HTML App"),
                    "url": app_item.get("url", "/"),
                    "type": "Local HTML App",
                })
        if enabled_map.get("ducktube", True):
            for v in self.discover_videos("").get("videos", []):
                vid_id = v.get("id") or v.get("name") or ""
                if vid_id:
                    candidates.append({
                        "title": v.get("title") or v.get("name") or "DuckTube Video",
                        "url": f"/ducktube?v={urllib.parse.quote(str(vid_id))}",
                        "type": "DuckTube",
                    })
        if enabled_map.get("littlereads", True):
            for r in self.discover_reads("").get("items", []):
                rid = r.get("id") or ""
                if rid:
                    candidates.append({
                        "title": r.get("title") or r.get("name") or "Little Reads",
                        "url": f"/littlereads?r={urllib.parse.quote(str(rid))}",
                        "type": "Little Reads",
                    })
        if enabled_map.get("duckaudios", True):
            for a in self.discover_audio("").get("tracks", []):
                aid = a.get("id") or ""
                if aid:
                    candidates.append({
                        "title": a.get("title") or a.get("name") or "DuckAudios",
                        "url": f"/duckaudios?t={urllib.parse.quote(str(aid))}",
                        "type": "DuckAudios",
                    })
        if enabled_map.get("duckmaps", True):
            for m in self.discover_maps("").get("maps", []):
                mid = m.get("id") or ""
                if mid:
                    candidates.append({
                        "title": m.get("title") or m.get("name") or "DuckMaps",
                        "url": f"/maps?m={urllib.parse.quote(str(mid))}",
                        "type": "DuckMaps",
                    })
        if not candidates:
            return {"ok": False, "error": "No local apps, videos, books, audio, or maps found yet."}
        return {"ok": True, "item": random.choice(candidates)}

    @staticmethod
    def _dir_size_bytes(path: Path) -> int:
        if not path.exists():
            return 0
        total = 0
        try:
            for root, _dirs, files in os.walk(path):
                for fname in files:
                    try:
                        total += (Path(root) / fname).stat().st_size
                    except OSError:
                        pass
        except OSError:
            pass
        return total

    def get_storage_breakdown(self) -> dict[str, Any]:
        zims = self.discover_zim_files()
        kiwix_bytes = sum(z.get("size", 0) for z in zims)
        html_bytes = self._dir_size_bytes(resolve_dir(self.config.get("html_dir", DEFAULT_HTML_DIR)))
        vids_bytes = self.discover_videos("").get("storage", {}).get("total_bytes", 0)
        reads_bytes = self._dir_size_bytes(self.ensure_reads_dir())
        audio_bytes = self.discover_audio("").get("storage", {}).get("total_bytes", 0)
        maps_bytes = self._dir_size_bytes(self.ensure_maps_dir())
        tr_bytes = self.get_translator_status().get("total_bytes", 0)

        items = [
            {"id": "kiwix", "label": "Kiwix (.zim)", "bytes": kiwix_bytes, "size_label": format_bytes(kiwix_bytes)},
            {"id": "ducktube", "label": "DuckTube Videos", "bytes": vids_bytes, "size_label": format_bytes(vids_bytes)},
            {"id": "duckaudios", "label": "DuckAudios", "bytes": audio_bytes, "size_label": format_bytes(audio_bytes)},
            {"id": "littlereads", "label": "Little Reads", "bytes": reads_bytes, "size_label": format_bytes(reads_bytes)},
            {"id": "duckmaps", "label": "DuckMaps", "bytes": maps_bytes, "size_label": format_bytes(maps_bytes)},
            {"id": "html", "label": "Local HTML Apps", "bytes": html_bytes, "size_label": format_bytes(html_bytes)},
            {"id": "translator", "label": "Offline Translator", "bytes": tr_bytes, "size_label": format_bytes(tr_bytes)},
        ]
        total_bytes = sum(i["bytes"] for i in items)
        return {"items": items, "total_bytes": total_bytes, "total_size_label": format_bytes(total_bytes)}

    @staticmethod
    def find_libreoffice() -> str | None:
        for cmd in ("soffice", "soffice.exe", "libreoffice"):
            found = shutil.which(cmd)
            if found:
                return found
        if os.name == "nt":
            candidates = [
                Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "LibreOffice" / "program" / "soffice.exe",
                Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "LibreOffice" / "program" / "soffice.exe",
            ]
            for cand in candidates:
                if cand.is_file():
                    return str(cand)
        elif sys.platform == "darwin":
            mac_candidates = [
                Path("/Applications/LibreOffice.app/Contents/MacOS/soffice"),
                Path.home() / "Applications" / "LibreOffice.app" / "Contents" / "MacOS" / "soffice",
            ]
            for cand in mac_candidates:
                if cand.is_file():
                    return str(cand)
        return None

    def get_libreoffice_status(self) -> dict[str, Any]:
        exe = self.find_libreoffice()
        return {"installed": bool(exe), "path": exe or ""}

    def launch_libreoffice(self, mode: str = "writer") -> dict[str, Any]:
        exe = self.find_libreoffice()
        if not exe:
            return {"ok": False, "not_installed": True, "error": "LibreOffice is not installed on this PC."}
        flag_map = {
            "writer": "--writer",
            "calc": "--calc",
            "impress": "--impress",
            "draw": "--draw",
        }
        flag = flag_map.get((mode or "writer").strip().lower(), "--writer")
        try:
            subprocess.Popen([exe, flag], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {"ok": True, "mode": mode}
        except Exception as exc:
            return {"ok": False, "error": f"Could not launch LibreOffice: {exc}"}

    @staticmethod
    def _classify_audio(suffix: str) -> tuple[str, str]:
        ext = suffix.lower()
        if ext == ".mp3":
            return ("mp3", "MP3")
        if ext == ".wav":
            return ("wav", "WAV")
        if ext == ".flac":
            return ("flac", "FLAC")
        if ext in (".ogg", ".opus"):
            return ("ogg", ext.lstrip(".").upper())
        if ext in (".m4a", ".aac"):
            return ("m4a", ext.lstrip(".").upper())
        return ("other", ext.lstrip(".").upper() or "AUDIO")

    def discover_audio(self, query: str = "") -> dict[str, Any]:
        audio_dir = self.ensure_audio_dir()
        cat_stats: dict[str, dict[str, Any]] = {
            c: {"category": c, "count": 0, "bytes": 0, "size_label": format_bytes(0)}
            for c in AUDIO_CATEGORIES
        }
        tracks: list[dict[str, Any]] = []
        albums_set: set[str] = set()
        total_bytes = 0

        dir_entries: dict[Path, list[Path]] = {}
        try:
            for root, dirs, files in os.walk(audio_dir):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                root_path = Path(root)
                visible_files = [root_path / f for f in sorted(files, key=str.lower) if not f.startswith(".")]
                if visible_files:
                    dir_entries[root_path] = visible_files
        except OSError:
            dir_entries = {}

        used_ids: set[str] = set()
        for folder, files in dir_entries.items():
            audio_files = [f for f in files if f.suffix.lower() in AUDIO_EXTS]
            if not audio_files:
                continue
            covers_by_stem: dict[str, Path] = {}
            folder_cover: Path | None = None
            for f in files:
                if f.suffix.lower() in THUMB_EXTS:
                    key = normalize_title(f.stem) or f.stem.lower()
                    if key not in covers_by_stem:
                        covers_by_stem[key] = f
                    if folder_cover is None and f.stem.lower() in ALBUM_COVER_STEMS:
                        folder_cover = f

            for f in audio_files:
                ext = f.suffix.lower()
                try:
                    stat = f.stat()
                    size = stat.st_size
                    mtime = stat.st_mtime
                except OSError:
                    size = 0
                    mtime = 0.0

                rel = f.relative_to(audio_dir).as_posix()
                rel_parts = f.relative_to(audio_dir).parts
                album = humanize_name(rel_parts[0]) if len(rel_parts) > 1 else "General"
                albums_set.add(album)

                category, format_label = self._classify_audio(ext)
                url = "/audio/" + urllib.parse.quote(rel, safe="/")
                key = normalize_title(f.stem) or f.stem.lower()
                cover_file = covers_by_stem.get(key) or folder_cover
                cover_url = (
                    "/audio/" + urllib.parse.quote(cover_file.relative_to(audio_dir).as_posix(), safe="/")
                    if cover_file
                    else ""
                )

                base_id = re.sub(r"[^a-z0-9]+", "-", rel.lower()).strip("-") or urllib.parse.quote(rel)
                track_id = base_id
                suffix_num = 2
                while track_id in used_ids:
                    track_id = f"{base_id}-{suffix_num}"
                    suffix_num += 1
                used_ids.add(track_id)

                tracks.append(
                    {
                        "id": track_id,
                        "title": humanize_name(f.stem),
                        "stem": f.stem,
                        "filename": f.name,
                        "rel_path": rel,
                        "album": album,
                        "ext": ext.lstrip("."),
                        "category": category,
                        "format_label": format_label,
                        "url": url,
                        "cover_url": cover_url,
                        "size": size,
                        "size_label": format_bytes(size),
                        "mtime": mtime,
                    }
                )
                total_bytes += size
                cat_stats[category]["count"] += 1
                cat_stats[category]["bytes"] += size

        for stat_obj in cat_stats.values():
            stat_obj["size_label"] = format_bytes(stat_obj["bytes"])

        tracks.sort(key=lambda it: (0 if it["album"] == "General" else 1, it["album"].lower(), it["title"].lower()))
        total_tracks = len(tracks)

        q_norm = normalize_title(query)
        if q_norm:
            q_words = q_norm.split()
            tracks = [
                it
                for it in tracks
                if all(
                    w in f"{normalize_title(it['title'])} {it['filename'].lower()} {normalize_title(it['filename'])} {normalize_title(it['album'])} {it['ext']}"
                    for w in q_words
                )
            ]

        albums = sorted(albums_set, key=lambda s: (0 if s == "General" else 1, s.lower()))
        return {
            "audio_dir": str(audio_dir),
            "tracks": tracks,
            "albums": albums,
            "storage": {
                "total_bytes": total_bytes,
                "total_size_label": format_bytes(total_bytes),
                "total_tracks": total_tracks,
                "categories": cat_stats,
            },
        }

    @staticmethod
    def _tile_to_lon_lat(z: int, x: float, y: float) -> tuple[float, float]:
        n = float(1 << max(0, min(z, 22)))
        lon = (x / n) * 360.0 - 180.0
        lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n)))
        lat = math.degrees(lat_rad)
        return lon, lat

    def _inspect_mbtiles(self, path: Path) -> dict[str, Any] | None:
        meta: dict[str, str] = {}
        tile_count = 0
        min_z: int | None = None
        max_z: int | None = None
        detected_format = ""
        try:
            uri = f"file:{urllib.parse.quote(str(path.resolve()))}?mode=ro"
            conn = sqlite3.connect(uri, uri=True, timeout=3.0)
            try:
                cur = conn.cursor()
                tables = {
                    row[0].lower()
                    for row in cur.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'view')").fetchall()
                }
                if "tiles" not in tables:
                    return None
                if "metadata" in tables:
                    for name, value in cur.execute("SELECT name, value FROM metadata").fetchall():
                        if isinstance(name, str) and value is not None:
                            meta[name.strip().lower()] = str(value).strip()
                row = cur.execute(
                    "SELECT COUNT(*), MIN(zoom_level), MAX(zoom_level) FROM tiles"
                ).fetchone()
                if row:
                    tile_count = int(row[0] or 0)
                    if row[1] is not None:
                        min_z = int(row[1])
                    if row[2] is not None:
                        max_z = int(row[2])
                if not meta.get("format"):
                    sample = cur.execute("SELECT tile_data FROM tiles LIMIT 1").fetchone()
                    if sample and sample[0]:
                        head = bytes(sample[0][:8])
                        if head.startswith(b"\x89PNG"):
                            detected_format = "png"
                        elif head.startswith(b"\xff\xd8\xff"):
                            detected_format = "jpg"
                        elif head.startswith(b"RIFF") and bytes(sample[0][8:12]) == b"WEBP":
                            detected_format = "webp"
                        elif head.startswith(b"\x1f\x8b"):
                            detected_format = "pbf"
            finally:
                conn.close()
        except Exception as exc:
            print(f"[warn] Could not inspect MBTiles {path}: {exc}", file=sys.stderr)
            return None

        fmt = (meta.get("format") or detected_format or "png").lower()
        if fmt == "jpeg":
            fmt = "jpg"
        is_vector = fmt in ("pbf", "mvt")

        if min_z is None and meta.get("minzoom"):
            try:
                min_z = int(float(meta["minzoom"]))
            except ValueError:
                pass
        if max_z is None and meta.get("maxzoom"):
            try:
                max_z = int(float(meta["maxzoom"]))
            except ValueError:
                pass
        min_z = 0 if min_z is None else max(0, min(22, min_z))
        max_z = 18 if max_z is None else max(min_z, min(22, max_z))

        bounds: list[float] | None = None
        if meta.get("bounds"):
            parts = [p.strip() for p in meta["bounds"].split(",")]
            if len(parts) == 4:
                try:
                    bounds = [float(p) for p in parts]
                except ValueError:
                    bounds = None

        center: list[float] | None = None
        if meta.get("center"):
            parts = [p.strip() for p in meta["center"].split(",")]
            if len(parts) >= 2:
                try:
                    lon = float(parts[0])
                    lat = float(parts[1])
                    z = float(parts[2]) if len(parts) >= 3 else float(min(max(min_z, 2), max_z))
                    center = [lat, lon, z]
                except ValueError:
                    center = None
        if center is None and bounds is not None:
            center = [(bounds[1] + bounds[3]) / 2.0, (bounds[0] + bounds[2]) / 2.0, float(min_z)]

        try:
            st = path.stat()
            size = st.st_size
            mtime = st.st_mtime
        except OSError:
            size = 0
            mtime = 0.0

        title = meta.get("name") or humanize_name(path.stem)
        return {
            "kind": "mbtiles",
            "title": title,
            "description": meta.get("description", ""),
            "attribution": meta.get("attribution", ""),
            "format": fmt,
            "is_vector": is_vector,
            "scheme": "tms",
            "minzoom": min_z,
            "maxzoom": max_z,
            "bounds": bounds,
            "center": center,
            "tile_count": tile_count,
            "size": size,
            "size_label": format_bytes(size),
            "mtime": mtime,
            "path": path,
        }

    def _inspect_tile_folder(self, folder: Path) -> dict[str, Any] | None:
        zoom_dirs: list[tuple[int, Path]] = []
        try:
            for entry in folder.iterdir():
                if entry.is_dir() and entry.name.isdigit():
                    z = int(entry.name)
                    if 0 <= z <= 22:
                        zoom_dirs.append((z, entry))
        except OSError:
            return None
        if not zoom_dirs:
            return None

        zoom_dirs.sort(key=lambda t: t[0])
        min_z: int | None = None
        max_z: int | None = None
        tile_count = 0
        total_bytes = 0
        detected_format = ""
        sample_z: int | None = None
        min_x = max_x = min_y = max_y = None
        has_tiles = False
        newest_mtime = 0.0

        for z, zdir in zoom_dirs:
            try:
                x_entries = [p for p in zdir.iterdir() if p.is_dir() and p.name.isdigit()]
            except OSError:
                continue
            for xdir in x_entries:
                x_val = int(xdir.name)
                try:
                    for f in xdir.iterdir():
                        if not f.is_file():
                            continue
                        ext = f.suffix.lower()
                        if ext not in MAP_TILE_EXTS or not f.stem.isdigit():
                            continue
                        y_val = int(f.stem)
                        has_tiles = True
                        if min_z is None:
                            min_z = z
                            sample_z = z
                        max_z = z
                        tile_count += 1
                        if not detected_format:
                            detected_format = ext.lstrip(".").replace("jpeg", "jpg")
                        try:
                            st = f.stat()
                            total_bytes += st.st_size
                            if st.st_mtime > newest_mtime:
                                newest_mtime = st.st_mtime
                        except OSError:
                            pass
                        if z == sample_z:
                            min_x = x_val if min_x is None else min(min_x, x_val)
                            max_x = x_val if max_x is None else max(max_x, x_val)
                            min_y = y_val if min_y is None else min(min_y, y_val)
                            max_y = y_val if max_y is None else max(max_y, y_val)
                except OSError:
                    continue

        if not has_tiles or min_z is None or max_z is None or sample_z is None:
            return None

        bounds: list[float] | None = None
        center: list[float] | None = None
        if min_x is not None and max_x is not None and min_y is not None and max_y is not None:
            west, north = self._tile_to_lon_lat(sample_z, min_x, min_y)
            east, south = self._tile_to_lon_lat(sample_z, max_x + 1, max_y + 1)
            bounds = [west, south, east, north]
            center = [(north + south) / 2.0, (west + east) / 2.0, float(sample_z)]

        return {
            "kind": "tiles_dir",
            "title": humanize_name(folder.name),
            "description": "Local XYZ tile folder",
            "attribution": "",
            "format": detected_format or "png",
            "is_vector": False,
            "scheme": "xyz",
            "minzoom": min_z,
            "maxzoom": max_z,
            "bounds": bounds,
            "center": center,
            "tile_count": tile_count,
            "size": total_bytes,
            "size_label": format_bytes(total_bytes),
            "mtime": newest_mtime,
            "path": folder,
        }

    def discover_maps(self, query: str = "") -> dict[str, Any]:
        maps_dir = self.ensure_maps_dir()
        discovered: list[dict[str, Any]] = []
        registry: dict[str, dict[str, Any]] = {}
        used_ids: set[str] = set()
        total_bytes = 0

        def _alloc_id(rel_str: str) -> str:
            base = re.sub(r"[^a-z0-9]+", "-", rel_str.lower()).strip("-") or "map"
            cand = base
            num = 2
            while cand in used_ids:
                cand = f"{base}-{num}"
                num += 1
            used_ids.add(cand)
            return cand

        try:
            for root, dirs, files in os.walk(maps_dir):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                root_path = Path(root)

                # Discover .mbtiles files
                for fname in sorted(files, key=str.lower):
                    if fname.startswith("."):
                        continue
                    fpath = root_path / fname
                    if fpath.suffix.lower() == ".mbtiles":
                        info = self._inspect_mbtiles(fpath)
                        if info is None:
                            continue
                        rel = fpath.relative_to(maps_dir).as_posix()
                        map_id = _alloc_id(rel)
                        registry[map_id] = info
                        total_bytes += info["size"]
                        discovered.append(
                            {
                                "id": map_id,
                                "title": info["title"],
                                "filename": fpath.name,
                                "rel_path": rel,
                                "kind": info["kind"],
                                "type_label": "MBTILES",
                                "format": info["format"],
                                "is_vector": info["is_vector"],
                                "description": info["description"],
                                "attribution": info["attribution"],
                                "minzoom": info["minzoom"],
                                "maxzoom": info["maxzoom"],
                                "bounds": info["bounds"],
                                "center": info["center"],
                                "tile_count": info["tile_count"],
                                "size": info["size"],
                                "size_label": info["size_label"],
                                "mtime": info["mtime"],
                                "tile_url": f"/api/maps/tile/{urllib.parse.quote(map_id)}/{{z}}/{{x}}/{{y}}",
                            }
                        )

                # Discover {z}/{x}/{y}.ext tile folders without descending into zoom directories
                pruned_dirs: list[str] = []
                for dname in dirs:
                    dpath = root_path / dname
                    info = self._inspect_tile_folder(dpath)
                    if info is not None:
                        rel = dpath.relative_to(maps_dir).as_posix()
                        map_id = _alloc_id(rel)
                        registry[map_id] = info
                        total_bytes += info["size"]
                        discovered.append(
                            {
                                "id": map_id,
                                "title": info["title"],
                                "filename": dname,
                                "rel_path": rel,
                                "kind": info["kind"],
                                "type_label": "TILES",
                                "format": info["format"],
                                "is_vector": False,
                                "description": info["description"],
                                "attribution": info["attribution"],
                                "minzoom": info["minzoom"],
                                "maxzoom": info["maxzoom"],
                                "bounds": info["bounds"],
                                "center": info["center"],
                                "tile_count": info["tile_count"],
                                "size": info["size"],
                                "size_label": info["size_label"],
                                "mtime": info["mtime"],
                                "tile_url": f"/api/maps/tile/{urllib.parse.quote(map_id)}/{{z}}/{{x}}/{{y}}",
                            }
                        )
                    else:
                        pruned_dirs.append(dname)
                dirs[:] = pruned_dirs
        except OSError:
            pass

        with self.lock:
            self._maps_registry = registry

        discovered.sort(key=lambda m: (0 if not m["is_vector"] else 1, -m["mtime"], m["title"].lower()))
        total_maps = len(discovered)

        q_norm = normalize_title(query)
        if q_norm:
            q_words = q_norm.split()
            discovered = [
                m
                for m in discovered
                if all(
                    w in f"{normalize_title(m['title'])} {m['filename'].lower()} {normalize_title(m['filename'])} {m['format']} {normalize_title(m['description'])}"
                    for w in q_words
                )
            ]

        return {
            "maps_dir": str(maps_dir),
            "maps": discovered,
            "storage": {
                "total_bytes": total_bytes,
                "total_size_label": format_bytes(total_bytes),
                "total_maps": total_maps,
            },
        }

    def get_map_tile(self, map_id: str, z: int, x: int, y: int) -> tuple[bytes, str] | None:
        if z < 0 or z > 22 or x < 0 or y < 0:
            return None
        max_coord = 1 << z
        if x >= max_coord or y >= max_coord:
            return None

        with self.lock:
            entry = self._maps_registry.get(map_id)
        if entry is None:
            self.discover_maps()
            with self.lock:
                entry = self._maps_registry.get(map_id)
        if entry is None:
            return None

        path: Path = entry["path"]
        if entry["kind"] == "mbtiles":
            tms_y = (1 << z) - 1 - y
            try:
                uri = f"file:{urllib.parse.quote(str(path.resolve()))}?mode=ro"
                conn = sqlite3.connect(uri, uri=True, timeout=3.0)
                try:
                    row = conn.execute(
                        "SELECT tile_data FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=? LIMIT 1",
                        (z, x, tms_y),
                    ).fetchone()
                finally:
                    conn.close()
            except Exception:
                return None
            if not row or not row[0]:
                return None
            raw = bytes(row[0])
            fmt = entry.get("format", "png")
            if raw.startswith(b"\x1f\x8b") and fmt in ("png", "jpg", "webp"):
                try:
                    raw = gzip.decompress(raw)
                except OSError:
                    pass
            if raw.startswith(b"\x89PNG"):
                ctype = "image/png"
            elif raw.startswith(b"\xff\xd8\xff"):
                ctype = "image/jpeg"
            elif raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
                ctype = "image/webp"
            elif fmt in ("pbf", "mvt"):
                ctype = "application/x-protobuf"
            else:
                ctype = MAP_MIME_BY_EXT.get("." + fmt, "application/octet-stream")
            return raw, ctype

        # XYZ tile folder
        try:
            tile_base = path.resolve()
        except OSError:
            return None
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            candidate = (tile_base / str(z) / str(x) / f"{y}{ext}").resolve()
            if tile_base not in candidate.parents:
                return None
            if candidate.is_file():
                try:
                    return candidate.read_bytes(), MAP_MIME_BY_EXT[ext]
                except OSError:
                    return None
        return None

    def load_map_pins(self) -> list[dict[str, Any]]:
        with self.lock:
            if not MAPS_PINS_PATH.exists():
                return []
            try:
                data = json.loads(MAPS_PINS_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(data, list):
                    return [p for p in data if isinstance(p, dict) and p.get("id")]
            except Exception:
                pass
            return []

    def _save_map_pins(self, pins: list[dict[str, Any]]) -> None:
        MAPS_PINS_PATH.parent.mkdir(parents=True, exist_ok=True)
        data = json.dumps(pins, indent=2)
        fd, tmp_name = tempfile.mkstemp(prefix=".maps_pins.", suffix=".tmp", dir=str(MAPS_PINS_PATH.parent))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, MAPS_PINS_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def upsert_map_pin(self, payload: dict[str, Any]) -> dict[str, Any]:
        name = str(payload.get("name") or "").strip()[:120]
        if not name:
            raise ValueError("Pin name is required.")
        try:
            lat = float(payload["lat"])
            lon = float(payload["lon"])
        except (KeyError, TypeError, ValueError):
            raise ValueError("Valid latitude and longitude are required.")
        if not (math.isfinite(lat) and math.isfinite(lon)):
            raise ValueError("Valid finite latitude and longitude are required.")
        lat = max(-85.0511, min(85.0511, lat))
        lon = max(-180.0, min(180.0, lon))
        note = str(payload.get("note") or "").strip()[:500]
        color = str(payload.get("color") or "#2563eb").strip()
        if not re.match(r"^#[0-9a-fA-F]{6}$", color):
            color = "#2563eb"
        zoom_raw = payload.get("zoom")
        zoom = None
        if zoom_raw is not None:
            try:
                parsed_zoom = float(zoom_raw)
                if math.isfinite(parsed_zoom):
                    zoom = max(0.0, min(22.0, parsed_zoom))
            except (TypeError, ValueError):
                zoom = None
        pin_id = str(payload.get("id") or "").strip()
        now = time.time()

        with self.lock:
            pins = []
            if MAPS_PINS_PATH.exists():
                try:
                    loaded = json.loads(MAPS_PINS_PATH.read_text(encoding="utf-8-sig"))
                    if isinstance(loaded, list):
                        pins = [p for p in loaded if isinstance(p, dict) and p.get("id")]
                except Exception:
                    pins = []
            if pin_id:
                for p in pins:
                    if p.get("id") == pin_id:
                        p.update(
                            {
                                "name": name,
                                "note": note,
                                "lat": lat,
                                "lon": lon,
                                "color": color,
                                "zoom": zoom,
                                "updated_at": now,
                            }
                        )
                        self._save_map_pins(pins)
                        return p
            pin_id = f"pin-{hashlib.sha1(f'{name}:{lat}:{lon}:{now}'.encode('utf-8')).hexdigest()[:10]}"
            new_pin = {
                "id": pin_id,
                "name": name,
                "note": note,
                "lat": lat,
                "lon": lon,
                "color": color,
                "zoom": zoom,
                "created_at": now,
                "updated_at": now,
            }
            pins.insert(0, new_pin)
            self._save_map_pins(pins)
            return new_pin

    def delete_map_pin(self, pin_id: str) -> bool:
        with self.lock:
            if not MAPS_PINS_PATH.exists():
                return False
            try:
                loaded = json.loads(MAPS_PINS_PATH.read_text(encoding="utf-8-sig"))
                if not isinstance(loaded, list):
                    return False
            except Exception:
                return False
            new_pins = [p for p in loaded if isinstance(p, dict) and p.get("id") != pin_id]
            if len(new_pins) == len(loaded):
                return False
            self._save_map_pins(new_pins)
            return True

    def _classify_read(self, suffix: str) -> tuple[str, str]:
        ext = suffix.lower()
        if ext in READ_PDF_EXTS:
            return ("pdf", "PDF")
        if ext in READ_MD_EXTS:
            return ("markdown", "MD")
        if ext in READ_TEXT_EXTS:
            return ("text", ext.lstrip(".").upper() or "TXT")
        if ext in READ_HTML_EXTS:
            return ("html", "HTML")
        return ("image", ext.lstrip(".").upper() or "IMG")

    def discover_reads(self, query: str = "") -> dict[str, Any]:
        reads_dir = self.ensure_reads_dir()
        cat_stats: dict[str, dict[str, Any]] = {
            c: {"category": c, "count": 0, "bytes": 0, "size_label": format_bytes(0)}
            for c in READ_CATEGORIES
        }
        items: list[dict[str, Any]] = []
        shelves_set: set[str] = set()
        total_bytes = 0

        # Collect non-hidden files grouped by parent directory so matching covers can be paired
        dir_entries: dict[Path, list[Path]] = {}
        try:
            for root, dirs, files in os.walk(reads_dir):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                root_path = Path(root)
                visible_files = [root_path / f for f in sorted(files, key=str.lower) if not f.startswith(".")]
                if visible_files:
                    dir_entries[root_path] = visible_files
        except OSError:
            dir_entries = {}

        cover_paths: set[Path] = set()
        used_ids: set[str] = set()
        for folder, files in dir_entries.items():
            doc_stems = {
                (normalize_title(f.stem) or f.stem.lower())
                for f in files
                if f.suffix.lower() in READ_DOC_EXTS
            }
            covers_by_stem: dict[str, Path] = {}
            for f in files:
                if f.suffix.lower() in THUMB_EXTS:
                    key = normalize_title(f.stem) or f.stem.lower()
                    if key in doc_stems and key not in covers_by_stem:
                        covers_by_stem[key] = f
                        cover_paths.add(f)

            for f in files:
                if f in cover_paths:
                    continue
                ext = f.suffix.lower()
                if ext not in READ_ALL_EXTS:
                    continue
                try:
                    stat = f.stat()
                    size = stat.st_size
                    mtime = stat.st_mtime
                except OSError:
                    size = 0
                    mtime = 0.0

                rel = f.relative_to(reads_dir).as_posix()
                rel_parts = f.relative_to(reads_dir).parts
                shelf = humanize_name(rel_parts[0]) if len(rel_parts) > 1 else "General"
                shelves_set.add(shelf)

                category, type_label = self._classify_read(ext)
                url = "/reads/" + urllib.parse.quote(rel, safe="/")
                key = normalize_title(f.stem) or f.stem.lower()
                cover_file = covers_by_stem.get(key)
                if cover_file:
                    cover_rel = cover_file.relative_to(reads_dir).as_posix()
                    cover_url = "/reads/" + urllib.parse.quote(cover_rel, safe="/")
                elif category == "image":
                    cover_url = url
                else:
                    cover_url = ""

                base_id = re.sub(r"[^a-z0-9]+", "-", rel.lower()).strip("-") or urllib.parse.quote(rel)
                item_id = base_id
                suffix_num = 2
                while item_id in used_ids:
                    item_id = f"{base_id}-{suffix_num}"
                    suffix_num += 1
                used_ids.add(item_id)
                items.append(
                    {
                        "id": item_id,
                        "title": humanize_name(f.stem),
                        "filename": f.name,
                        "rel_path": rel,
                        "shelf": shelf,
                        "ext": ext.lstrip("."),
                        "category": category,
                        "type_label": type_label,
                        "url": url,
                        "cover_url": cover_url,
                        "size": size,
                        "size_label": format_bytes(size),
                        "mtime": mtime,
                    }
                )
                total_bytes += size
                cat_stats[category]["count"] += 1
                cat_stats[category]["bytes"] += size

        for stat_obj in cat_stats.values():
            stat_obj["size_label"] = format_bytes(stat_obj["bytes"])

        items.sort(key=lambda it: (-it["mtime"], it["title"].lower()))
        total_items = len(items)

        q_norm = normalize_title(query)
        if q_norm:
            q_words = q_norm.split()
            items = [
                it
                for it in items
                if all(
                    w in f"{normalize_title(it['title'])} {it['filename'].lower()} {normalize_title(it['filename'])} {normalize_title(it['shelf'])} {it['ext']}"
                    for w in q_words
                )
            ]

        shelves = sorted(shelves_set, key=lambda s: (0 if s == "General" else 1, s.lower()))
        return {
            "reads_dir": str(reads_dir),
            "items": items,
            "shelves": shelves,
            "storage": {
                "total_bytes": total_bytes,
                "total_size_label": format_bytes(total_bytes),
                "total_items": total_items,
                "categories": cat_stats,
            },
        }

    def discover_videos(self, query: str = "") -> dict[str, Any]:
        mode = self.get_ducktube_mode()
        vids_dir = self.ensure_vids_dirs()
        res_stats: dict[str, dict[str, Any]] = {}
        res_order: list[str] = []
        grouped: dict[str, dict[str, Any]] = {}
        folder_map: dict[str, Path] = {}
        total_bytes = 0

        # Build scan buckets depending on mode
        if mode == "advanced":
            configured = self.get_ducktube_folders()
            scan_buckets: list[tuple[str, str, Path]] = []
            for item in configured:
                p = resolve_dir(item["path"])
                fid = item["id"]
                folder_map[fid] = p
                scan_buckets.append((fid, item["label"], p))
        else:
            scan_buckets = [("_root", "Original", vids_dir)]
            folder_map["_root"] = vids_dir

        with self.lock:
            self._ducktube_folder_map = folder_map

        # Pre-index root thumbnails only when "_root" is mapped (simple mode)
        root_thumbs: dict[str, str] = {}
        if "_root" in folder_map:
            try:
                if vids_dir.is_dir():
                    for child in vids_dir.iterdir():
                        if child.is_file() and child.suffix.lower() in THUMB_EXTS:
                            tkey = normalize_title(child.stem) or child.stem.lower()
                            root_thumbs[tkey] = "/media/_root/" + urllib.parse.quote(child.name)
            except OSError:
                pass

        used_ids: set[str] = set()
        for bucket_id, res, res_dir in scan_buckets:
            if res not in res_order:
                res_order.append(res)
            res_bytes = res_stats.get(res, {}).get("bytes", 0)
            res_count = res_stats.get(res, {}).get("count", 0)
            res_thumbs: dict[str, str] = {}

            try:
                res_entries = list(res_dir.iterdir()) if res_dir.is_dir() else []
            except OSError:
                res_entries = []

            if res_entries:
                for child in res_entries:
                    if child.is_file() and child.suffix.lower() in THUMB_EXTS:
                        tkey = normalize_title(child.stem) or child.stem.lower()
                        res_thumbs[tkey] = f"/media/{bucket_id}/" + urllib.parse.quote(child.name)

                for child in sorted(res_entries, key=lambda p: p.name.lower()):
                    if not child.is_file() or child.name.startswith("."):
                        continue
                    if child.suffix.lower() not in VIDEO_EXTS:
                        continue
                    try:
                        size = child.stat().st_size
                        mtime = child.stat().st_mtime
                    except OSError:
                        size = 0
                        mtime = 0.0

                    res_bytes += size
                    res_count += 1
                    total_bytes += size

                    base_key = normalize_title(child.stem) or child.stem.lower()
                    vid_url = f"/media/{bucket_id}/" + urllib.parse.quote(child.name)
                    thumb_url = res_thumbs.get(base_key) or root_thumbs.get(base_key) or ""

                    vid_key = base_key
                    if vid_key in grouped and res in grouped[vid_key]["qualities"]:
                        ext_tag = child.suffix.lstrip(".").lower()
                        candidate = f"{base_key}-{ext_tag}" if ext_tag else f"{base_key}-2"
                        n = 2
                        while candidate in grouped and res in grouped[candidate]["qualities"]:
                            candidate = f"{base_key}-{n}"
                            n += 1
                        vid_key = candidate

                    if vid_key not in grouped:
                        base_id = vid_key.replace(" ", "-") or urllib.parse.quote(child.stem)
                        vid_id = base_id
                        suffix_num = 2
                        while vid_id in used_ids:
                            vid_id = f"{base_id}-{suffix_num}"
                            suffix_num += 1
                        used_ids.add(vid_id)
                        grouped[vid_key] = {
                            "id": vid_id,
                            "title": humanize_name(child.stem),
                            "stem": child.stem,
                            "thumb_url": thumb_url,
                            "qualities": {},
                            "total_bytes": 0,
                            "mtime": mtime,
                        }
                    entry = grouped[vid_key]
                    if not entry["thumb_url"] and thumb_url:
                        entry["thumb_url"] = thumb_url
                    if mtime > entry["mtime"]:
                        entry["mtime"] = mtime
                    entry["qualities"][res] = {
                        "resolution": res,
                        "filename": child.name,
                        "folder_label": res,
                        "url": vid_url,
                        "size": size,
                        "size_label": format_bytes(size),
                        "gb_label": format_gb(size),
                    }
                    entry["total_bytes"] += size

            res_stats[res] = {
                "resolution": res,
                "folder": str(res_dir),
                "count": res_count,
                "bytes": res_bytes,
                "size_label": format_bytes(res_bytes),
                "gb_label": format_gb(res_bytes),
            }

        res_order.sort(key=resolution_sort_key)
        videos = list(grouped.values())
        for v in videos:
            avail = sorted(v["qualities"].keys(), key=resolution_sort_key)
            v["available_resolutions"] = avail
            v["default_resolution"] = avail[-1] if avail else ""
            v["total_size_label"] = format_bytes(v["total_bytes"])
            v["total_gb_label"] = format_gb(v["total_bytes"])

        videos.sort(key=lambda v: (-v["mtime"], v["title"].lower()))

        q_norm = normalize_title(query)
        if q_norm:
            q_words = q_norm.split()
            videos = [
                v for v in videos
                if all(w in f"{normalize_title(v['title'])} {v['stem'].lower()}" for w in q_words)
            ]

        return {
            "mode": mode,
            "vids_dir": str(vids_dir),
            "folders": [
                {"id": bid, "label": label, "path": str(path)}
                for bid, label, path in scan_buckets
            ],
            "videos": videos,
            "storage": {
                "total_bytes": total_bytes,
                "total_size_label": format_bytes(total_bytes),
                "total_gb_label": format_gb(total_bytes),
                "total_videos": len(grouped),
                "res_order": res_order,
                "resolutions": res_stats,
            },
        }

    def discover_zim_files(self) -> list[dict[str, Any]]:
        kiwix_dir = resolve_dir(self.config["kiwix_dir"])
        try:
            if not kiwix_dir.exists() or not kiwix_dir.is_dir():
                return []
            entries = sorted(kiwix_dir.iterdir(), key=lambda p: default_zim_sort_key(p.name))
        except OSError:
            return []
        zims: list[dict[str, Any]] = []
        for entry in entries:
            if entry.is_file() and entry.name.lower().endswith(".zim"):
                try:
                    size = entry.stat().st_size
                except OSError:
                    size = 0
                zims.append(
                    {
                        "filename": entry.name,
                        "path": str(entry),
                        "size": size,
                        "size_label": format_bytes(size),
                        "name": friendly_zim_name(entry.name),
                    }
                )
        return zims

    def discover_html_apps(self) -> list[dict[str, Any]]:
        html_dir = resolve_dir(self.config["html_dir"])
        try:
            if not html_dir.exists() or not html_dir.is_dir():
                return []
            entries = sorted(html_dir.iterdir(), key=lambda p: p.name.lower())
        except OSError:
            return []

        apps: list[dict[str, Any]] = []
        for entry in entries:
            if entry.name.startswith("."):
                continue
            try:
                is_dir = entry.is_dir()
                is_file = entry.is_file()
            except OSError:
                continue
            if is_dir:
                entry_file = self._find_entry_html(entry)
                if not entry_file:
                    continue
                rel = entry_file.relative_to(html_dir).as_posix()
                display_name = humanize_name(entry.name)
                meta = self._read_html_meta(entry_file)
                apps.append(
                    {
                        "id": entry.name,
                        "folder": entry.name,
                        "name": display_name,
                        "search_name": re.sub(r"[_\-]+", " ", entry.name).lower().strip(),
                        "entry": rel,
                        "url": "/html/" + urllib.parse.quote(rel, safe="/"),
                        "description": meta["description"] or f"Local HTML folder: {entry.name}/",
                        "page_title": meta["title"],
                        "is_folder": True,
                    }
                )
            elif is_file and entry.suffix.lower() in (".html", ".htm"):
                rel = entry.relative_to(html_dir).as_posix()
                display_name = humanize_name(entry.stem)
                meta = self._read_html_meta(entry)
                apps.append(
                    {
                        "id": entry.name,
                        "folder": entry.name,
                        "name": display_name,
                        "search_name": re.sub(r"[_\-]+", " ", entry.stem).lower().strip(),
                        "entry": rel,
                        "url": "/html/" + urllib.parse.quote(rel, safe="/"),
                        "description": meta["description"] or f"Local HTML file: {entry.name}",
                        "page_title": meta["title"],
                        "is_folder": False,
                    }
                )
        return apps

    def _find_entry_html(self, folder: Path) -> Path | None:
        # Prefer index.html at the root of the folder
        try:
            children = list(folder.iterdir())
        except OSError:
            return None
        htmls: list[Path] = []
        for child in children:
            try:
                if not child.is_file():
                    continue
            except OSError:
                continue
            if child.name.lower() == "index.html":
                return child
            if child.suffix.lower() in (".html", ".htm"):
                htmls.append(child)
        # Fallback to first .html/.htm at root level
        if htmls:
            htmls.sort(key=lambda p: p.name.lower())
            return htmls[0]
        # Fallback to nested index.html or first html file
        nested: list[Path] = []
        try:
            for root, dirs, files in os.walk(folder):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                root_path = Path(root)
                for fname in files:
                    if Path(fname).suffix.lower() in (".html", ".htm"):
                        nested.append(root_path / fname)
        except OSError:
            pass
        if not nested:
            return None
        nested.sort(key=lambda p: (0 if p.name.lower() == "index.html" else 1, p.as_posix().lower()))
        return nested[0]

    def _read_html_meta(self, path: Path) -> dict[str, str]:
        parser = HtmlMetaParser()
        try:
            content = path.read_text(encoding="utf-8", errors="ignore")[:65536]
            parser.feed(content)
        except Exception:
            pass
        title = re.sub(r"\s+", " ", "".join(parser.title_parts)).strip()
        desc = re.sub(r"\s+", " ", parser.description).strip()
        return {"title": title, "description": desc}

    def sync_sources(self, save: bool = True) -> None:
        """Keep config['sources'] synchronized with discovered .zim files and local HTML."""
        with self.lock:
            zims = self.discover_zim_files()
            zim_map = {z["filename"]: z for z in zims}

            raw_sources = self.config.get("sources")
            existing_sources = raw_sources if isinstance(raw_sources, list) else []
            new_sources: list[dict[str, Any]] = []
            seen_ids: set[str] = set()

            for src in existing_sources:
                if not isinstance(src, dict):
                    continue
                sid = src.get("id", "")
                if sid == "local_html" and src.get("type") == "html":
                    new_sources.append(
                        {
                            "id": "local_html",
                            "type": "html",
                            "name": "Local HTML Files",
                            "enabled": bool(src.get("enabled", True)),
                        }
                    )
                    seen_ids.add(sid)
                elif sid == "ducktube" and src.get("type") == "ducktube":
                    new_sources.append(
                        {
                            "id": "ducktube",
                            "type": "ducktube",
                            "name": "DuckTube Videos",
                            "enabled": bool(src.get("enabled", True)),
                        }
                    )
                    seen_ids.add(sid)
                elif sid == "littlereads" and src.get("type") == "littlereads":
                    new_sources.append(
                        {
                            "id": "littlereads",
                            "type": "littlereads",
                            "name": "Little Reads",
                            "enabled": bool(src.get("enabled", True)),
                        }
                    )
                    seen_ids.add(sid)
                elif sid == "duckmaps" and src.get("type") == "duckmaps":
                    new_sources.append(
                        {
                            "id": "duckmaps",
                            "type": "duckmaps",
                            "name": "DuckMaps",
                            "enabled": bool(src.get("enabled", True)),
                        }
                    )
                    seen_ids.add(sid)
                elif sid == "duckaudios" and src.get("type") == "duckaudios":
                    new_sources.append(
                        {
                            "id": "duckaudios",
                            "type": "duckaudios",
                            "name": "DuckAudios",
                            "enabled": bool(src.get("enabled", True)),
                        }
                    )
                    seen_ids.add(sid)
                elif src.get("type") == "zim":
                    fname = src.get("filename") or sid
                    if fname in zim_map and fname not in seen_ids:
                        new_sources.append(
                            {
                                "id": fname,
                                "type": "zim",
                                "filename": fname,
                                "name": zim_map[fname]["name"],
                                "size_label": zim_map[fname]["size_label"],
                                "enabled": bool(src.get("enabled", True)),
                            }
                        )
                        seen_ids.add(fname)

            if "local_html" not in seen_ids:
                new_sources.insert(
                    0,
                    {
                        "id": "local_html",
                        "type": "html",
                        "name": "Local HTML Files",
                        "enabled": True,
                    },
                )
            if "ducktube" not in seen_ids:
                new_sources.append(
                    {
                        "id": "ducktube",
                        "type": "ducktube",
                        "name": "DuckTube Videos",
                        "enabled": True,
                    }
                )
            if "littlereads" not in seen_ids:
                new_sources.append(
                    {
                        "id": "littlereads",
                        "type": "littlereads",
                        "name": "Little Reads",
                        "enabled": True,
                    }
                )
            if "duckmaps" not in seen_ids:
                new_sources.append(
                    {
                        "id": "duckmaps",
                        "type": "duckmaps",
                        "name": "DuckMaps",
                        "enabled": True,
                    }
                )
            if "duckaudios" not in seen_ids:
                new_sources.append(
                    {
                        "id": "duckaudios",
                        "type": "duckaudios",
                        "name": "DuckAudios",
                        "enabled": True,
                    }
                )

            for z in zims:
                fname = z["filename"]
                if fname not in seen_ids:
                    new_sources.append(
                        {
                            "id": fname,
                            "type": "zim",
                            "filename": fname,
                            "name": z["name"],
                            "size_label": z["size_label"],
                            "enabled": True,
                        }
                    )
                    seen_ids.add(fname)

            changed = new_sources != existing_sources or not CONFIG_PATH.exists()
            self.config["sources"] = new_sources
            if save and changed:
                self._save_config()
        self._refresh_spell_vocab()

    def ensure_kiwix_synced_async(self) -> None:
        """If enabled ZIMs changed (e.g. newly dropped files), restart kiwix-serve in background."""
        with self.lock:
            if self._kiwix_starting:
                return
            kiwix_dir = resolve_dir(self.config["kiwix_dir"])
            enabled_zims: list[str] = []
            for src in self.config.get("sources", []):
                if src.get("type") == "zim" and src.get("enabled", True):
                    p = kiwix_dir / src["filename"]
                    if p.is_file():
                        enabled_zims.append(str(p))
            try:
                kport = int(self.config.get("kiwix_port", 8081))
            except (TypeError, ValueError):
                kport = 8081
            desired_key = (kport, tuple(sorted(enabled_zims)))
            if desired_key == self.kiwix_running_key and (
                not enabled_zims or (self.kiwix_proc and self.kiwix_proc.poll() is None)
            ):
                return
            if enabled_zims and not find_kiwix_serve():
                return
            if desired_key == self._kiwix_last_fail_key and (time.monotonic() - self._kiwix_last_fail_at) < 30.0:
                return
            self._kiwix_starting = True

        def _run_sync() -> None:
            try:
                self._ensure_kiwix_running(force=False)
                with self.lock:
                    if self.kiwix_error:
                        self._kiwix_last_fail_key = desired_key
                        self._kiwix_last_fail_at = time.monotonic()
                    else:
                        self._kiwix_last_fail_key = ()
            finally:
                with self.lock:
                    self._kiwix_starting = False

        threading.Thread(
            target=_run_sync,
            daemon=True,
            name="kiwix-resync",
        ).start()

    def shutdown(self) -> None:
        with self.lock:
            self._shutting_down = True
            self._stop_kiwix()

    def _stop_kiwix(self) -> None:
        with self.lock:
            if self.kiwix_proc and self.kiwix_proc.poll() is None:
                try:
                    self.kiwix_proc.terminate()
                    self.kiwix_proc.wait(timeout=3)
                except Exception:
                    try:
                        self.kiwix_proc.kill()
                        self.kiwix_proc.wait(timeout=3)
                    except Exception:
                        pass
            self.kiwix_proc = None
            self.kiwix_books = {}
            self.kiwix_running_key = ()

    def _ensure_kiwix_running(self, force: bool = False) -> None:
        with self.lock:
            if self._shutting_down:
                return
            kiwix_dir = resolve_dir(self.config["kiwix_dir"])
            enabled_zims: list[str] = []
            for src in self.config.get("sources", []):
                if isinstance(src, dict) and src.get("type") == "zim" and src.get("enabled", True):
                    p = kiwix_dir / src["filename"]
                    if p.is_file():
                        enabled_zims.append(str(p))

            try:
                kport_int = int(self.config.get("kiwix_port", 8081))
            except (TypeError, ValueError):
                kport_int = 8081
            key = (kport_int, tuple(sorted(enabled_zims)))
            if not enabled_zims:
                self._stop_kiwix()
                self.kiwix_error = ""
                self.kiwix_running_key = key
                return

            kiwix_bin = find_kiwix_serve()
            if not kiwix_bin:
                self._stop_kiwix()
                self.kiwix_error = "kiwix-serve is not installed or bundled. Install kiwix-tools (kiwix-serve.exe) or use the Offline Mallards installer."
                return

            if not force and key == self.kiwix_running_key and self.kiwix_proc and self.kiwix_proc.poll() is None:
                return

            self._stop_kiwix()
            self.kiwix_error = ""

            port = str(kport_int)
            cmd = [
                kiwix_bin,
                "--address",
                "127.0.0.1",
                "--port",
                port,
                "--threads",
                "12",
                "--nodatealiases",
                *enabled_zims,
            ]
            stderr_tail: collections.deque[str] = collections.deque(maxlen=50)
            try:
                popen_kwargs: dict[str, Any] = {
                    "stdout": subprocess.DEVNULL,
                    "stderr": subprocess.PIPE,
                }
                if sys.platform == "win32":
                    popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
                proc = subprocess.Popen(cmd, **popen_kwargs)
                self.kiwix_proc = proc
                self.kiwix_running_key = key
                self._kiwix_enabled_paths = list(enabled_zims)
            except Exception as exc:
                self.kiwix_error = f"Failed to start kiwix-serve: {exc}"
                return

            def _drain_stderr(pipe: Any, buf: collections.deque[str]) -> None:
                try:
                    for raw_line in iter(pipe.readline, b""):
                        line = raw_line.decode("utf-8", errors="ignore").strip()
                        if line:
                            buf.append(line)
                except Exception:
                    pass
                finally:
                    try:
                        pipe.close()
                    except Exception:
                        pass

            drain_thread = threading.Thread(
                target=_drain_stderr,
                args=(proc.stderr, stderr_tail),
                daemon=True,
                name="kiwix-stderr-drain",
            )
            drain_thread.start()

        # Wait briefly for kiwix-serve catalog to become ready without holding self.lock
        base = f"http://127.0.0.1:{port}"
        catalog_url = f"{base}/catalog/v2/entries"
        ready = False
        for _ in range(40):
            if proc.poll() is not None:
                drain_thread.join(timeout=0.5)
                err = "\n".join(stderr_tail).strip()
                with self.lock:
                    if self.kiwix_proc is proc:
                        self.kiwix_error = err or "kiwix-serve exited unexpectedly."
                return
            try:
                with _LOOPBACK_OPENER.open(catalog_url, timeout=1.0) as resp:
                    xml_bytes = resp.read()
                with self.lock:
                    if self.kiwix_proc is proc:
                        self._parse_kiwix_catalog(xml_bytes, enabled_zims)
                        self.kiwix_error = ""
                ready = True
                break
            except Exception:
                time.sleep(0.25)

        if not ready:
            with self.lock:
                if self.kiwix_proc is proc:
                    self.kiwix_error = "kiwix-serve started, still loading archives (try searching again in a moment)."

    def _parse_kiwix_catalog(self, xml_bytes: bytes, enabled_paths: list[str]) -> None:
        root = ET.fromstring(xml_bytes)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        books: dict[str, dict[str, str]] = {}

        # Fallback map by stem matching since Atom catalog doesn't expose raw file path directly
        stem_to_filename = {}
        for path_str in enabled_paths:
            fname = Path(path_str).name
            stem = fname[:-4] if fname.lower().endswith(".zim") else fname
            no_date = re.sub(r"_\d{4}-\d{2}$", "", stem)
            stem_to_filename[stem.lower()] = fname
            stem_to_filename[no_date.lower()] = fname

        for entry in root.findall("atom:entry", ns):
            title_el = entry.find("atom:title", ns)
            summary_el = entry.find("atom:summary", ns)
            name_el = entry.find("atom:name", ns)
            content_id = ""
            for link in entry.findall("atom:link", ns):
                href = link.attrib.get("href", "")
                if href.startswith("/content/"):
                    content_id = href[len("/content/") :].strip("/")
                    break
            if not content_id:
                continue

            book_title = (title_el.text or content_id).strip() if title_el is not None else content_id
            book_summary = (summary_el.text or "").strip() if summary_el is not None else ""
            book_name_attr = (name_el.text or "").strip() if name_el is not None else ""

            matched_fname = None
            cid_low = content_id.lower()
            no_date_cid = re.sub(r"_\d{4}-\d{2}$", "", cid_low)
            if cid_low in stem_to_filename:
                matched_fname = stem_to_filename[cid_low]
            elif no_date_cid in stem_to_filename:
                matched_fname = stem_to_filename[no_date_cid]
            elif book_name_attr.lower() in stem_to_filename:
                matched_fname = stem_to_filename[book_name_attr.lower()]
            else:
                # Best-effort match against filename prefixes, preferring the longest match
                best_len = 0
                for stem, fname in stem_to_filename.items():
                    if not stem:
                        continue
                    if (cid_low.startswith(stem)) or (no_date_cid and stem.startswith(no_date_cid)):
                        match_len = len(stem) if cid_low.startswith(stem) else len(no_date_cid)
                        if match_len > best_len:
                            best_len = match_len
                            matched_fname = fname

            if matched_fname:
                books[matched_fname] = {
                    "content_id": content_id,
                    "title": book_title,
                    "summary": book_summary,
                    "url": f"http://127.0.0.1:{self.config.get('kiwix_port', 8081)}/content/{urllib.parse.quote(content_id)}/",
                }
        self.kiwix_books = books
        self._refresh_spell_vocab()

    def _maybe_refresh_kiwix_catalog(self) -> None:
        """If kiwix-serve is running but catalog wasn't ready yet, retry once."""
        with self.lock:
            proc = self.kiwix_proc
            if not proc or proc.poll() is not None:
                return
            if self.kiwix_books or not self._kiwix_enabled_paths:
                return
            port = str(self.config.get("kiwix_port", 8081))
            enabled_paths = list(self._kiwix_enabled_paths)

        catalog_url = f"http://127.0.0.1:{port}/catalog/v2/entries"
        try:
            with _LOOPBACK_OPENER.open(catalog_url, timeout=1.5) as resp:
                xml_bytes = resp.read()
        except Exception:
            return

        with self.lock:
            if self.kiwix_proc is proc and not self.kiwix_books:
                try:
                    self._parse_kiwix_catalog(xml_bytes, enabled_paths)
                except Exception:
                    return
                if self.kiwix_books:
                    self.kiwix_error = ""

    # --- Profiles, Auth, App Engagement & DuckMail ---

    @staticmethod
    def _hash_password(password: str) -> str:
        salt = secrets.token_hex(16)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000)
        return f"pbkdf2_sha256${salt}${dk.hex()}"

    @staticmethod
    def _verify_password(password: str, stored_hash: str) -> bool:
        try:
            algo, salt, digest_hex = stored_hash.split("$", 2)
            if algo != "pbkdf2_sha256":
                return False
            dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000)
            return hmac.compare_digest(dk.hex(), digest_hex)
        except Exception:
            return False

    def _load_profiles_data(self) -> dict[str, Any]:
        if self._profiles_data is not None:
            return self._profiles_data
        default_data: dict[str, Any] = {"active_profile_id": None, "profiles": []}
        if PROFILES_PATH.exists():
            try:
                raw = json.loads(PROFILES_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(raw, dict):
                    profs = raw.get("profiles")
                    active_id = raw.get("active_profile_id")
                    if isinstance(profs, list):
                        default_data["profiles"] = [p for p in profs if isinstance(p, dict) and p.get("id") and p.get("email")]
                    if isinstance(active_id, str) and any(p["id"] == active_id for p in default_data["profiles"]):
                        default_data["active_profile_id"] = active_id
            except Exception:
                pass
        self._profiles_data = default_data
        return self._profiles_data

    def _save_profiles_data(self) -> None:
        data = self._load_profiles_data()
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        raw = json.dumps(data, indent=2)
        fd, tmp_name = tempfile.mkstemp(prefix=".profiles.", suffix=".tmp", dir=str(DATA_DIR))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(raw)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, PROFILES_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def _find_profile_by_id(self, pid: str | None) -> dict[str, Any] | None:
        if not pid:
            return None
        for p in self._load_profiles_data()["profiles"]:
            if p.get("id") == pid:
                return p
        return None

    def _find_profile_by_email(self, email: str | None) -> dict[str, Any] | None:
        em = (email or "").strip().lower()
        if not em:
            return None
        for p in self._load_profiles_data()["profiles"]:
            if str(p.get("email") or "").strip().lower() == em:
                return p
        return None

    def _get_unlocked_profile(self) -> dict[str, Any] | None:
        data = self._load_profiles_data()
        active_id = data.get("active_profile_id")
        if not active_id or active_id != self._unlocked_profile_id:
            return None
        return self._find_profile_by_id(active_id)

    def is_profile_locked(self) -> bool:
        with self.lock:
            data = self._load_profiles_data()
            active_id = data.get("active_profile_id")
            if not active_id:
                return False
            if self._find_profile_by_id(active_id) is None:
                return False
            return active_id != self._unlocked_profile_id

    def _load_duckmail_data(self) -> dict[str, Any]:
        if self._duckmail_data is not None:
            return self._duckmail_data
        default_mail: dict[str, Any] = {"messages": []}
        if DUCKMAIL_PATH.exists():
            try:
                raw = json.loads(DUCKMAIL_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(raw, dict) and isinstance(raw.get("messages"), list):
                    default_mail["messages"] = [m for m in raw["messages"] if isinstance(m, dict) and m.get("id")]
            except Exception:
                pass
        self._duckmail_data = default_mail
        return self._duckmail_data

    def _save_duckmail_data(self) -> None:
        data = self._load_duckmail_data()
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        raw = json.dumps(data, indent=2)
        fd, tmp_name = tempfile.mkstemp(prefix=".duckmail.", suffix=".tmp", dir=str(DATA_DIR))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(raw)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, DUCKMAIL_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def _unread_mail_count_for(self, profile: dict[str, Any]) -> int:
        em = str(profile.get("email") or "").strip().lower()
        pid = profile.get("id")
        if not em or not pid:
            return 0
        count = 0
        for msg in self._load_duckmail_data()["messages"]:
            if str(msg.get("to_email") or "").strip().lower() != em:
                continue
            if pid in (msg.get("deleted_by") or []):
                continue
            if pid not in (msg.get("read_by") or []):
                count += 1
        return count

    def _public_profile_summary(self, p: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": p["id"],
            "email": p["email"],
            "username": p.get("username", ""),
            "domain": p.get("domain", ""),
            "display_name": p.get("display_name") or p.get("username") or p["email"],
            "password_hint": p.get("password_hint", ""),
            "pfp_type": p.get("pfp_type", "default"),
            "pfp_value": p.get("pfp_value", ""),
            "created_at": p.get("created_at", 0),
        }

    def _public_profile_full(self, p: dict[str, Any]) -> dict[str, Any]:
        summary = self._public_profile_summary(p)
        summary["settings"] = dict(p.get("settings") or {})
        summary["app_logins"] = dict(p.get("app_logins") or {})
        summary["engagement"] = dict(p.get("engagement") or {})
        summary["duckie_papers"] = str(p.get("duckie_papers") or "")
        summary["unread_mail_count"] = self._unread_mail_count_for(p)
        return summary

    def _get_profile_state_unlocked(self) -> dict[str, Any]:
        data = self._load_profiles_data()
        active_id = data.get("active_profile_id")
        active_prof = self._find_profile_by_id(active_id)
        unlocked_prof = self._get_unlocked_profile()
        is_locked = bool(active_prof is not None and unlocked_prof is None)
        return {
            "guest": active_prof is None,
            "locked": is_locked,
            "unlocked": unlocked_prof is not None,
            "active_profile_id": active_id,
            "active_profile": self._public_profile_full(unlocked_prof) if unlocked_prof else None,
            "locked_profile": self._public_profile_summary(active_prof) if is_locked and active_prof else None,
            "profiles": [self._public_profile_summary(p) for p in data["profiles"]],
        }

    def get_profiles_state(self) -> dict[str, Any]:
        with self.lock:
            return self._get_profile_state_unlocked()

    def create_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        email = str(payload.get("email") or "").strip().lower()
        password = str(payload.get("password") or "")
        display_name = str(payload.get("display_name") or "").strip()
        password_hint = str(payload.get("password_hint") or "").strip()[:120]
        pfp_type = str(payload.get("pfp_type") or "default").strip().lower()
        pfp_value = str(payload.get("pfp_value") or "").strip()

        if not PROFILE_EMAIL_RE.match(email):
            raise ValueError("Enter a valid custom email like alex@duck.local.")
        if len(password) < 3:
            raise ValueError("Password must be at least 3 characters.")
        if pfp_type not in ("default", "emoji", "color", "image"):
            pfp_type = "default"
        if pfp_type == "color" and not re.fullmatch(r"#[0-9a-fA-F]{6}", pfp_value):
            pfp_value = "#2563eb"
        if pfp_type == "emoji":
            pfp_value = (pfp_value or "🦆")[:16]
        if pfp_type == "image":
            # New profiles cannot adopt arbitrary pre-existing avatar files; upload via /api/profiles/avatar after creation
            pfp_type = "default"
            pfp_value = ""

        username, domain = email.split("@", 1)
        if not display_name:
            display_name = username

        with self.lock:
            if self._find_profile_by_email(email) is not None:
                raise ValueError("A profile with that email already exists.")
            pid = f"prof_{secrets.token_hex(8)}"
            now = time.time()
            new_prof: dict[str, Any] = {
                "id": pid,
                "email": email,
                "username": username,
                "domain": domain,
                "display_name": display_name[:60],
                "password_hash": self._hash_password(password),
                "password_hint": password_hint,
                "pfp_type": pfp_type,
                "pfp_value": pfp_value,
                "created_at": now,
                "settings": {
                    "theme": self.config.get("theme", "light"),
                    "home_bg_mode": "default",
                    "home_bg_color": "#1e3a5f",
                    "home_wallpaper": "",
                    "home_wallpaper_dim": 35,
                    "search_history_mode": "off",
                    "search_history_days": 7,
                },
                "bookmarks": [],
                "search_history": [],
                "duckie_papers": "",
                "app_logins": {
                    "ducktube": True,
                    "littlereads": True,
                    "duckmaps": True,
                    "duckaudios": True,
                },
                "engagement": {
                    "ducktube": {"liked": [], "saved": []},
                    "duckaudios": {"liked": [], "saved": []},
                    "littlereads": {"liked": [], "saved": []},
                    "duckmaps": {"liked": [], "saved": []},
                },
            }
            data = self._load_profiles_data()
            data["profiles"].append(new_prof)
            data["active_profile_id"] = pid
            self._unlocked_profile_id = pid
            self._save_profiles_data()

            mail_data = self._load_duckmail_data()
            mail_data["messages"].insert(
                0,
                {
                    "id": f"msg_{secrets.token_hex(8)}",
                    "from_email": "mallards@offline.local",
                    "from_name": "Offline Mallards",
                    "to_email": email,
                    "subject": f"Welcome to Offline Mallards, {display_name}!",
                    "body": (
                        f"Your offline profile ({email}) is ready.\n\n"
                        "• Your theme, bookmarks, search history, and Duckie Papers are saved to this profile.\n"
                        "• Your profile password unlocks all built-in apps (DuckTube, Little Reads, DuckMaps, DuckAudios).\n"
                        "• You can send local DuckMail messages to any other profile on this PC!"
                    ),
                    "created_at": now,
                    "read_by": [],
                    "deleted_by": [],
                },
            )
            self._save_duckmail_data()
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def unlock_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        pid = str(payload.get("profile_id") or "").strip()
        email = str(payload.get("email") or "").strip().lower()
        password = str(payload.get("password") or "")
        with self.lock:
            prof = self._find_profile_by_id(pid) if pid else self._find_profile_by_email(email)
            if prof is None:
                raise ValueError("Profile not found.")
            if not self._verify_password(password, str(prof.get("password_hash") or "")):
                raise ValueError("Incorrect password.")
            data = self._load_profiles_data()
            data["active_profile_id"] = prof["id"]
            self._unlocked_profile_id = prof["id"]
            self._save_profiles_data()
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def lock_profile(self) -> dict[str, Any]:
        with self.lock:
            self._unlocked_profile_id = None
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def switch_to_guest(self) -> dict[str, Any]:
        with self.lock:
            data = self._load_profiles_data()
            data["active_profile_id"] = None
            self._unlocked_profile_id = None
            self._save_profiles_data()
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def _avatar_is_referenced(self, fname: str, exclude_pid: str | None = None) -> bool:
        target_url = f"/profile-avatars/{fname}"
        data = self._load_profiles_data()
        for p in data.get("profiles", []):
            if exclude_pid and p.get("id") == exclude_pid:
                continue
            if p.get("pfp_type") == "image" and str(p.get("pfp_value") or "") == target_url:
                return True
        return False

    def _unlink_avatar_if_unused(self, old_pfp: str, keep_fname: str = "", exclude_pid: str | None = None) -> None:
        if not old_pfp.startswith("/profile-avatars/"):
            return
        old_name = old_pfp[len("/profile-avatars/") :]
        if not old_name or old_name == keep_fname:
            return
        if self._avatar_is_referenced(old_name, exclude_pid=exclude_pid):
            return
        try:
            old_path = (PROFILE_AVATARS_DIR / old_name).resolve()
            old_path.relative_to(PROFILE_AVATARS_DIR.resolve())
            if old_path.is_file():
                old_path.unlink()
        except (ValueError, OSError):
            pass

    def update_profile(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Unlock a profile first.")
            new_pw_hash: str | None = None
            if payload.get("new_password"):
                cur_pw = str(payload.get("current_password") or "")
                new_pw = str(payload.get("new_password") or "")
                if not self._verify_password(cur_pw, str(prof.get("password_hash") or "")):
                    raise ValueError("Current password is incorrect.")
                if len(new_pw) < 3:
                    raise ValueError("New password must be at least 3 characters.")
                new_pw_hash = self._hash_password(new_pw)

            old_pfp = str(prof.get("pfp_value") or "") if prof.get("pfp_type") == "image" else ""
            if "display_name" in payload and isinstance(payload["display_name"], str):
                dn = payload["display_name"].strip()
                if dn:
                    prof["display_name"] = dn[:60]
            if "password_hint" in payload and isinstance(payload["password_hint"], str):
                prof["password_hint"] = payload["password_hint"].strip()[:120]
            if "pfp_type" in payload and payload["pfp_type"] in ("default", "emoji", "color", "image"):
                ptype = payload["pfp_type"]
                pval = str(payload.get("pfp_value") or "").strip()
                if ptype == "color" and not re.fullmatch(r"#[0-9a-fA-F]{6}", pval):
                    pval = "#2563eb"
                if ptype == "emoji":
                    pval = (pval or "🦆")[:16]
                if ptype == "image":
                    prefix = f"/profile-avatars/{prof['id']}_"
                    if not pval.startswith(prefix) or len(pval) > 256 or ".." in pval or "/" in pval[len("/profile-avatars/") :]:
                        ptype = "default"
                        pval = ""
                prof["pfp_type"] = ptype
                prof["pfp_value"] = pval
            if "duckie_papers" in payload and isinstance(payload["duckie_papers"], str):
                prof["duckie_papers"] = payload["duckie_papers"][:100000]
            if new_pw_hash is not None:
                prof["password_hash"] = new_pw_hash
            self._save_profiles_data()
            if old_pfp and (prof.get("pfp_type") != "image" or prof.get("pfp_value") != old_pfp):
                self._unlink_avatar_if_unused(old_pfp)
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def save_profile_avatar_data_url(self, data_url: str) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Unlock a profile first.")
            m = re.match(r"^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$", data_url.strip())
            if not m:
                raise ValueError("Invalid image format. Use PNG, JPG, WEBP, or GIF.")
            ext = "jpg" if m.group(1) == "jpeg" else m.group(1)
            raw = base64.b64decode(m.group(2))
            if len(raw) > 2 * 1024 * 1024:
                raise ValueError("Profile image must be 2 MB or smaller.")
            PROFILE_AVATARS_DIR.mkdir(parents=True, exist_ok=True)
            old_pfp = str(prof.get("pfp_value") or "")
            fname = f"{prof['id']}_{int(time.time() * 1000)}.{ext}"
            out_path = PROFILE_AVATARS_DIR / fname
            self._atomic_write_bytes(out_path, raw)
            url = f"/profile-avatars/{fname}"
            prof["pfp_type"] = "image"
            prof["pfp_value"] = url
            self._save_profiles_data()
            self._unlink_avatar_if_unused(old_pfp, keep_fname=fname)
            return {"ok": True, "url": url, "profile_state": self._get_profile_state_unlocked()}

    def app_login(self, payload: dict[str, Any]) -> dict[str, Any]:
        app_name = str(payload.get("app") or "").strip().lower()
        if app_name not in ("ducktube", "littlereads", "duckmaps", "duckaudios"):
            raise ValueError("Unknown app.")
        via = str(payload.get("via") or "email").strip().lower()
        email = str(payload.get("email") or "").strip().lower()
        password = str(payload.get("password") or "")

        with self.lock:
            unlocked = self._get_unlocked_profile()
            if via == "mallards":
                if unlocked is None:
                    return {"ok": False, "needs_unlock": True, "profile_state": self._get_profile_state_unlocked()}
                unlocked.setdefault("app_logins", {})[app_name] = True
                self._save_profiles_data()
                return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

            if not email:
                raise ValueError("Enter your email or use Login with Duck Mallards.")
            target = self._find_profile_by_email(email)
            if target is None:
                raise ValueError("No profile found with that email.")
            if unlocked is not None and unlocked["id"] == target["id"]:
                target.setdefault("app_logins", {})[app_name] = True
                self._save_profiles_data()
                return {"ok": True, "profile_state": self._get_profile_state_unlocked()}
            if not password:
                return {
                    "ok": False,
                    "needs_password": True,
                    "hint": target.get("password_hint", ""),
                    "profile_id": target["id"],
                    "display_name": target.get("display_name") or target["email"],
                }
            if not self._verify_password(password, str(target.get("password_hash") or "")):
                raise ValueError("Incorrect password for that profile.")
            data = self._load_profiles_data()
            data["active_profile_id"] = target["id"]
            self._unlocked_profile_id = target["id"]
            target.setdefault("app_logins", {})[app_name] = True
            self._save_profiles_data()
            return {"ok": True, "profile_state": self._get_profile_state_unlocked()}

    def get_app_engagement(self, app_name: str) -> dict[str, Any]:
        app_key = app_name.strip().lower()
        if app_key not in ("ducktube", "littlereads", "duckmaps", "duckaudios"):
            raise ValueError("Unknown app.")
        with self.lock:
            prof = self._get_unlocked_profile()
            pstate = self._get_profile_state_unlocked()
            if prof is None:
                return {"logged_in": False, "liked": [], "saved": [], "profile_state": pstate}
            logged_in = bool((prof.get("app_logins") or {}).get(app_key, False))
            eng = (prof.get("engagement") or {}).get(app_key) or {}
            return {
                "logged_in": logged_in,
                "liked": list(eng.get("liked") or []),
                "saved": list(eng.get("saved") or []),
                "profile_state": pstate,
            }

    def toggle_app_engagement(self, payload: dict[str, Any]) -> dict[str, Any]:
        app_key = str(payload.get("app") or "").strip().lower()
        action = str(payload.get("action") or "").strip().lower()
        item_id = str(payload.get("item_id") or "").strip()
        if app_key not in ("ducktube", "littlereads", "duckmaps", "duckaudios"):
            raise ValueError("Unknown app.")
        if action not in ("like", "save"):
            raise ValueError("Invalid action.")
        if not item_id:
            raise ValueError("Missing item_id.")
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Sign in to a profile first.")
            if not (prof.get("app_logins") or {}).get(app_key, False):
                raise ValueError("Please log in to this app first.")
            eng = prof.setdefault("engagement", {}).setdefault(app_key, {"liked": [], "saved": []})
            bucket_key = "liked" if action == "like" else "saved"
            bucket: list[str] = list(eng.get(bucket_key) or [])
            if item_id in bucket:
                bucket = [x for x in bucket if x != item_id]
                active = False
            else:
                bucket.insert(0, item_id)
                active = True
            eng[bucket_key] = bucket
            self._save_profiles_data()
            return {"ok": True, "active": active, "liked": list(eng.get("liked") or []), "saved": list(eng.get("saved") or [])}

    def get_duckmail(self) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                return {"ok": False, "locked": True, "inbox": [], "sent": [], "contacts": []}
            em = str(prof["email"]).strip().lower()
            pid = prof["id"]
            msgs = self._load_duckmail_data()["messages"]
            inbox: list[dict[str, Any]] = []
            sent: list[dict[str, Any]] = []
            for m in msgs:
                if pid in (m.get("deleted_by") or []):
                    continue
                item = {
                    "id": m["id"],
                    "from_email": m.get("from_email", ""),
                    "from_name": m.get("from_name", ""),
                    "to_email": m.get("to_email", ""),
                    "subject": m.get("subject", "(no subject)"),
                    "body": m.get("body", ""),
                    "created_at": m.get("created_at", 0),
                    "read": pid in (m.get("read_by") or []),
                }
                if str(m.get("to_email") or "").strip().lower() == em:
                    inbox.append(item)
                if str(m.get("from_email") or "").strip().lower() == em:
                    sent.append(item)
            contacts = [
                {"email": p["email"], "display_name": p.get("display_name") or p["email"]}
                for p in self._load_profiles_data()["profiles"]
            ]
            return {"ok": True, "email": prof["email"], "inbox": inbox, "sent": sent, "contacts": contacts}

    def send_duckmail(self, payload: dict[str, Any]) -> dict[str, Any]:
        to_email = str(payload.get("to_email") or "").strip().lower()
        subject = str(payload.get("subject") or "").strip()[:140] or "(no subject)"
        body = str(payload.get("body") or "").strip()[:10000]
        if not to_email:
            raise ValueError("Recipient email is required.")
        if not body:
            raise ValueError("Message body cannot be empty.")
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Sign in to send DuckMail.")
            recipient = self._find_profile_by_email(to_email)
            if recipient is None:
                raise ValueError(f"No local profile found for {to_email}.")
            mail_data = self._load_duckmail_data()
            msg = {
                "id": f"msg_{secrets.token_hex(8)}",
                "from_email": prof["email"],
                "from_name": prof.get("display_name") or prof["email"],
                "to_email": recipient["email"],
                "subject": subject,
                "body": body,
                "created_at": time.time(),
                "read_by": [prof["id"]] if recipient["id"] == prof["id"] else [],
                "deleted_by": [],
            }
            mail_data["messages"].insert(0, msg)
            self._save_duckmail_data()
            return {"ok": True, "message": msg}

    def mark_duckmail_read(self, msg_id: str) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Sign in first.")
            pid = prof["id"]
            mail_data = self._load_duckmail_data()
            for m in mail_data["messages"]:
                if m.get("id") == msg_id:
                    rb = list(m.get("read_by") or [])
                    if pid not in rb:
                        rb.append(pid)
                        m["read_by"] = rb
                        self._save_duckmail_data()
                    break
            return {"ok": True, "unread_mail_count": self._unread_mail_count_for(prof)}

    def delete_duckmail(self, msg_id: str) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is None:
                raise ValueError("Sign in first.")
            pid = prof["id"]
            mail_data = self._load_duckmail_data()
            for m in mail_data["messages"]:
                if m.get("id") == msg_id:
                    db = list(m.get("deleted_by") or [])
                    if pid not in db:
                        db.append(pid)
                        m["deleted_by"] = db
                        self._save_duckmail_data()
                    break
            return {"ok": True, "unread_mail_count": self._unread_mail_count_for(prof)}

    def get_public_state(self) -> dict[str, Any]:
        self._maybe_refresh_kiwix_catalog()
        with self.lock:
            zims = self.discover_zim_files()
            total_zim_bytes = sum(z["size"] for z in zims)
            html_apps = self.discover_html_apps()
            sources = []
            for idx, src in enumerate(self.config.get("sources", [])):
                item = dict(src)
                item["priority"] = idx + 1
                if item.get("type") == "zim":
                    book = self.kiwix_books.get(item.get("filename", ""))
                    if book:
                        item["book_title"] = book["title"]
                        item["open_url"] = book["url"]
                        item["content_id"] = book["content_id"]
                sources.append(item)

            active_profile = self._get_unlocked_profile()
            settings_src = active_profile["settings"] if active_profile else self.config
            wallpaper_name = settings_src.get("home_wallpaper", self.config.get("home_wallpaper", ""))
            wallpaper_url = ""
            if wallpaper_name and (WALLPAPERS_DIR / wallpaper_name).is_file():
                wallpaper_url = f"/wallpapers/{urllib.parse.quote(wallpaper_name)}"
            bg_mode = settings_src.get("home_bg_mode", self.config.get("home_bg_mode"))
            if bg_mode not in ("default", "image", "color"):
                bg_mode = "image" if wallpaper_url else "default"
            if bg_mode == "image" and not wallpaper_url:
                bg_mode = "default"
            bg_color = settings_src.get("home_bg_color", self.config.get("home_bg_color", "#1e3a5f"))

            return {
                "config": {
                    "kiwix_dir": self.config["kiwix_dir"],
                    "html_dir": self.config["html_dir"],
                    "vids_dir": self.config.get("vids_dir", DEFAULT_VIDS_DIR),
                    "ducktube_mode": self.get_ducktube_mode(),
                    "ducktube_folders": self.get_ducktube_folders(),
                    "reads_dir": self.config.get("reads_dir", DEFAULT_READS_DIR),
                    "maps_dir": self.config.get("maps_dir", DEFAULT_MAPS_DIR),
                    "audio_dir": self.config.get("audio_dir", DEFAULT_AUDIO_DIR),
                    "translator_enabled": bool(self.config.get("translator_enabled", False)),
                    "translator_dir": self.config.get("translator_dir", DEFAULT_TRANSLATOR_DIR),
                    "theme": settings_src.get("theme", self.config.get("theme", "light")),
                    "duplicate_label": self.config.get("duplicate_label", "Show other results with same name"),
                    "shortcut_exts": self.get_shortcut_exts(),
                    "home_wallpaper": wallpaper_name if wallpaper_url else "",
                    "home_wallpaper_url": wallpaper_url,
                    "home_wallpaper_dim": max(0, min(80, self._safe_int(settings_src.get("home_wallpaper_dim", self.config.get("home_wallpaper_dim", 35)), 35))),
                    "home_bg_mode": bg_mode,
                    "home_bg_color": bg_color,
                    "ollama_enabled": bool(self.config.get("ollama_enabled", False)),
                    "ollama_url": self.config.get("ollama_url", DEFAULT_OLLAMA_URL),
                    "ollama_model": self.config.get("ollama_model", ""),
                    "ollama_search_zim": self.config.get("ollama_search_zim", ""),
                    "ollama_math_mode": self.config.get("ollama_math_mode", "latex")
                    if self.config.get("ollama_math_mode") in ("latex", "unicode")
                    else "latex",
                    "search_history_mode": self.get_search_history_mode(),
                    "search_history_days": self.get_search_history_days(),
                    "port": self.config.get("port", 8080),
                    "kiwix_port": self.config.get("kiwix_port", 8081),
                },
                "sources": sources,
                "html_apps": html_apps,
                "stats": {
                    "zim_count": len(zims),
                    "enabled_zim_count": sum(1 for s in sources if s.get("type") == "zim" and s.get("enabled")),
                    "zim_total_size": format_bytes(total_zim_bytes),
                    "html_app_count": len(html_apps),
                },
                "kiwix": {
                    "running": bool(self.kiwix_proc and self.kiwix_proc.poll() is None),
                    "error": self.kiwix_error,
                    "port": self.config.get("kiwix_port", 8081),
                },
                "profile": self._get_profile_state_unlocked(),
            }

    @staticmethod
    def _safe_int(value: Any, default: int) -> int:
        try:
            return int(value)
        except (TypeError, ValueError):
            return default

    def get_search_history_mode(self) -> str:
        prof = self._get_unlocked_profile()
        src = prof["settings"] if prof else self.config
        mode = src.get("search_history_mode", self.config.get("search_history_mode", "off"))
        return mode if mode in ("off", "ram", "disk") else "off"

    def get_search_history_days(self) -> int:
        prof = self._get_unlocked_profile()
        src = prof["settings"] if prof else self.config
        days = self._safe_int(src.get("search_history_days", self.config.get("search_history_days", 7)), 7)
        return max(1, min(3650, days))

    def _prune_history_items(self, items: list[dict[str, Any]], days: int) -> tuple[list[dict[str, Any]], bool]:
        cutoff = time.time() - (days * 86400)
        kept: list[dict[str, Any]] = []
        changed = False
        for item in items:
            if not isinstance(item, dict):
                changed = True
                continue
            q = str(item.get("query") or "").strip()
            try:
                ts = float(item.get("ts") or 0)
            except (TypeError, ValueError):
                ts = 0.0
            if not q or ts < cutoff:
                changed = True
                continue
            kept.append({"query": q, "ts": ts})
        return kept, changed

    def _load_disk_search_history(self) -> list[dict[str, Any]]:
        if self._disk_search_history is not None:
            pruned, changed = self._prune_history_items(self._disk_search_history, self.get_search_history_days())
            if changed:
                self._disk_search_history = pruned
                self._save_disk_search_history(pruned)
            return self._disk_search_history

        items: list[dict[str, Any]] = []
        if SEARCH_HISTORY_PATH.exists():
            try:
                raw = json.loads(SEARCH_HISTORY_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(raw, list):
                    items = raw
            except Exception:
                items = []
        pruned, changed = self._prune_history_items(items, self.get_search_history_days())
        self._disk_search_history = pruned
        if changed and SEARCH_HISTORY_PATH.exists():
            self._save_disk_search_history(pruned)
        return self._disk_search_history

    def _save_disk_search_history(self, items: list[dict[str, Any]]) -> None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        data = json.dumps(items, indent=2)
        fd, tmp_name = tempfile.mkstemp(prefix=".search_history.", suffix=".tmp", dir=str(DATA_DIR))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, SEARCH_HISTORY_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def record_search_history(self, query: str) -> None:
        q = query.strip()
        if not q or len(q) > 500:
            return
        with self.lock:
            if self.is_profile_locked():
                return
            mode = self.get_search_history_mode()
            if mode == "off":
                return
            now = time.time()
            q_lower = q.lower()
            prof = self._get_unlocked_profile()
            if prof is not None:
                pid = prof["id"]
                if mode == "ram":
                    ram_list = [
                        item for item in self._profile_ram_history.get(pid, [])
                        if str(item.get("query") or "").strip().lower() != q_lower
                    ]
                    ram_list.insert(0, {"query": q, "ts": now})
                    self._profile_ram_history[pid] = ram_list[:200]
                    return
                items, _ = self._prune_history_items(list(prof.get("search_history") or []), self.get_search_history_days())
                updated = [
                    item for item in items
                    if str(item.get("query") or "").strip().lower() != q_lower
                ]
                updated.insert(0, {"query": q, "ts": now})
                prof["search_history"] = updated[:500]
                self._save_profiles_data()
                return
            if mode == "ram":
                self._ram_search_history = [
                    item for item in self._ram_search_history
                    if str(item.get("query") or "").strip().lower() != q_lower
                ]
                self._ram_search_history.insert(0, {"query": q, "ts": now})
                if len(self._ram_search_history) > 200:
                    self._ram_search_history = self._ram_search_history[:200]
                return
            items = self._load_disk_search_history()
            updated = [
                item for item in items
                if str(item.get("query") or "").strip().lower() != q_lower
            ]
            updated.insert(0, {"query": q, "ts": now})
            if len(updated) > 500:
                updated = updated[:500]
            self._disk_search_history = updated
            self._save_disk_search_history(updated)

    def get_search_history(self, filter_q: str = "", limit: int = 20) -> dict[str, Any]:
        with self.lock:
            mode = self.get_search_history_mode()
            days = self.get_search_history_days()
            if mode == "off":
                return {"mode": "off", "days": days, "items": []}
            prof = self._get_unlocked_profile()
            if prof is not None:
                pid = prof["id"]
                if mode == "ram":
                    items = list(self._profile_ram_history.get(pid, []))
                else:
                    items, changed = self._prune_history_items(list(prof.get("search_history") or []), days)
                    if changed:
                        prof["search_history"] = items
                        self._save_profiles_data()
            else:
                items = list(self._ram_search_history) if mode == "ram" else list(self._load_disk_search_history())
            fq = filter_q.strip().lower()
            if fq:
                starts = [it for it in items if it["query"].lower().startswith(fq)]
                contains = [it for it in items if fq in it["query"].lower() and not it["query"].lower().startswith(fq)]
                items = starts + contains
            lim = max(1, min(100, limit))
            return {"mode": mode, "days": days, "items": items[:lim]}

    def delete_search_history_item(self, query: str) -> dict[str, Any]:
        q_lower = query.strip().lower()
        with self.lock:
            mode = self.get_search_history_mode()
            prof = self._get_unlocked_profile()
            if prof is not None:
                pid = prof["id"]
                if mode == "ram":
                    self._profile_ram_history[pid] = [
                        it for it in self._profile_ram_history.get(pid, []) if it["query"].lower() != q_lower
                    ]
                elif mode == "disk":
                    prof["search_history"] = [
                        it for it in (prof.get("search_history") or []) if str(it.get("query") or "").strip().lower() != q_lower
                    ]
                    self._save_profiles_data()
                return self.get_search_history()
            if mode == "ram":
                self._ram_search_history = [
                    it for it in self._ram_search_history if it["query"].lower() != q_lower
                ]
            elif mode == "disk":
                items = self._load_disk_search_history()
                updated = [it for it in items if it["query"].lower() != q_lower]
                self._disk_search_history = updated
                self._save_disk_search_history(updated)
            return self.get_search_history()

    def clear_search_history(self) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is not None:
                self._profile_ram_history[prof["id"]] = []
                prof["search_history"] = []
                self._save_profiles_data()
                return {"ok": True, "mode": self.get_search_history_mode(), "days": self.get_search_history_days(), "items": []}
            self._ram_search_history.clear()
            self._disk_search_history = []
            try:
                if SEARCH_HISTORY_PATH.exists():
                    SEARCH_HISTORY_PATH.unlink()
            except OSError:
                pass
            return {"ok": True, "mode": self.get_search_history_mode(), "days": self.get_search_history_days(), "items": []}

    def _load_bookmarks(self) -> list[dict[str, Any]]:
        prof = self._get_unlocked_profile()
        if prof is not None:
            raw = prof.get("bookmarks")
            if not isinstance(raw, list):
                prof["bookmarks"] = []
            return prof["bookmarks"]
        if self._bookmarks_cache is not None:
            return self._bookmarks_cache
        items: list[dict[str, Any]] = []
        if BOOKMARKS_PATH.exists():
            try:
                raw = json.loads(BOOKMARKS_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(raw, list):
                    for it in raw:
                        if not isinstance(it, dict):
                            continue
                        url = str(it.get("url") or "").strip()
                        if not url:
                            continue
                        items.append(
                            {
                                "id": str(it.get("id") or f"bm-{len(items)+1}"),
                                "url": url,
                                "title": str(it.get("title") or url).strip() or url,
                                "icon": str(it.get("icon") or "🌐").strip() or "🌐",
                                "favorite": bool(it.get("favorite", False)),
                                "created_at": float(it.get("created_at") or time.time()),
                            }
                        )
            except Exception:
                items = []
        self._bookmarks_cache = items
        return self._bookmarks_cache

    def _save_bookmarks(self, items: list[dict[str, Any]]) -> None:
        prof = self._get_unlocked_profile()
        if prof is not None:
            prof["bookmarks"] = items
            self._save_profiles_data()
            return
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        data = json.dumps(items, indent=2)
        fd, tmp_name = tempfile.mkstemp(prefix=".bookmarks.", suffix=".tmp", dir=str(DATA_DIR))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, BOOKMARKS_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def get_bookmarks(self) -> dict[str, Any]:
        with self.lock:
            return {"items": list(self._load_bookmarks())}

    def toggle_bookmark(self, url: str, title: str = "", icon: str = "🌐") -> dict[str, Any]:
        clean_url = url.strip()
        if not clean_url:
            raise ValueError("Bookmark URL cannot be empty.")
        clean_title = (title or clean_url).strip()[:120] or clean_url
        clean_icon = (icon or "🌐").strip()[:8] or "🌐"
        with self.lock:
            items = list(self._load_bookmarks())
            existing_idx = next((i for i, it in enumerate(items) if it["url"] == clean_url), -1)
            if existing_idx >= 0:
                removed = items.pop(existing_idx)
                if self._get_unlocked_profile() is None:
                    self._bookmarks_cache = items
                self._save_bookmarks(items)
                return {"bookmarked": False, "removed": removed, "items": items}
            new_item = {
                "id": f"bm-{int(time.time() * 1000)}-{len(items) + 1}",
                "url": clean_url,
                "title": clean_title,
                "icon": clean_icon,
                "favorite": False,
                "created_at": time.time(),
            }
            items.insert(0, new_item)
            if self._get_unlocked_profile() is None:
                self._bookmarks_cache = items
            self._save_bookmarks(items)
            return {"bookmarked": True, "item": new_item, "items": items}

    def update_bookmark(self, bookmark_id: str, title: str | None = None, favorite: bool | None = None) -> dict[str, Any]:
        bid = bookmark_id.strip()
        with self.lock:
            items = list(self._load_bookmarks())
            target = next((it for it in items if it["id"] == bid), None)
            if not target:
                raise ValueError("Bookmark not found.")
            if title is not None:
                clean_title = title.strip()[:120]
                if clean_title:
                    target["title"] = clean_title
            if favorite is not None:
                target["favorite"] = bool(favorite)
            if self._get_unlocked_profile() is None:
                self._bookmarks_cache = items
            self._save_bookmarks(items)
            return {"item": target, "items": items}

    def delete_bookmark(self, bookmark_id: str) -> dict[str, Any]:
        bid = bookmark_id.strip()
        with self.lock:
            items = [it for it in self._load_bookmarks() if it["id"] != bid]
            if self._get_unlocked_profile() is None:
                self._bookmarks_cache = items
            self._save_bookmarks(items)
            return {"items": items}

    def _search_favorite_bookmarks(self, query: str) -> list[dict[str, Any]]:
        q_lower = query.strip().lower()
        if not q_lower:
            return []
        show_all_favs = q_lower in ("favorites", "favorite", "starred", "bookmarks")
        tokens = [t for t in re.split(r"\s+", q_lower) if t]
        matches: list[dict[str, Any]] = []
        with self.lock:
            if self.is_profile_locked():
                return []
            items = list(self._load_bookmarks())
        for it in items:
            if not it.get("favorite"):
                continue
            title_l = it["title"].lower()
            url_l = it["url"].lower()
            hay = f"{title_l} {url_l}"
            if show_all_favs or q_lower in hay or (tokens and all(t in hay for t in tokens)):
                matches.append(
                    {
                        "title": it["title"],
                        "norm_title": f"__fav__{it['id']}",
                        "url": it["url"],
                        "snippet": f"Favorited bookmark · {it['url']}",
                        "source_id": "favorites",
                        "source_name": "⭐ Favorite",
                        "source_type": "favorite",
                        "priority": -1,
                        "match_score": -1,
                        "is_favorite": True,
                    }
                )
        return matches

    def get_shortcut_exts(self) -> dict[str, str]:
        raw = self.config.get("shortcut_exts")
        result = dict(DEFAULT_SHORTCUT_EXTS)
        if isinstance(raw, dict):
            for key, default_val in DEFAULT_SHORTCUT_EXTS.items():
                val = raw.get(key)
                if isinstance(val, str):
                    cleaned = val.strip().lstrip(".").lower()
                    if SHORTCUT_EXT_RE.match(cleaned):
                        result[key] = cleaned
                    else:
                        result[key] = default_val
        return result

    def update_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            active_prof = self._get_unlocked_profile()
            guest_snapshot = {k: self.config.get(k) for k in PROFILE_SETTING_KEYS} if active_prof is not None else None
            # Validate inputs that can raise ValueError before mutating self.config or disk state
            validated_exts: dict[str, str] | None = None
            if "shortcut_exts" in payload and isinstance(payload["shortcut_exts"], dict):
                current_exts = self.get_shortcut_exts()
                updated_exts = dict(current_exts)
                labels = {
                    "html": "Local HTML",
                    "wiki": "Kiwix",
                    "watch": "DuckTube",
                    "read": "Little Reads",
                    "map": "DuckMaps",
                    "listen": "DuckAudios",
                }
                for key in DEFAULT_SHORTCUT_EXTS:
                    if key in payload["shortcut_exts"]:
                        raw_val = payload["shortcut_exts"][key]
                        if not isinstance(raw_val, str):
                            raise ValueError(f"{labels[key]} extension must be text.")
                        cleaned = raw_val.strip().lstrip(".").lower()
                        if not SHORTCUT_EXT_RE.match(cleaned):
                            raise ValueError(
                                f"{labels[key]} extension must be 1–20 letters or numbers with no spaces."
                            )
                        updated_exts[key] = cleaned
                seen_exts: dict[str, str] = {}
                for key, val in updated_exts.items():
                    if val in seen_exts:
                        other = labels[seen_exts[val]]
                        raise ValueError(
                            f"Duplicate extension '.{val}': {labels[key]} and {other} cannot use the same ending."
                        )
                    seen_exts[val] = key
                validated_exts = updated_exts

            validated_ollama_url: str | None = None
            if "ollama_url" in payload and isinstance(payload["ollama_url"], str):
                candidate_url = (payload["ollama_url"].strip() or DEFAULT_OLLAMA_URL).rstrip("/")
                if not candidate_url.startswith(("http://", "https://")):
                    raise ValueError("Ollama URL must start with http:// or https://")
                validated_ollama_url = candidate_url

            validated_history_days: int | None = None
            if "search_history_days" in payload:
                days_val = self._safe_int(payload["search_history_days"], 7)
                if days_val < 1 or days_val > 3650:
                    raise ValueError("Search history retention days must be between 1 and 3650.")
                validated_history_days = days_val

            config_rollback = json.loads(json.dumps(self.config))
            try:
                if active_prof is not None:
                    prof_settings = active_prof.get("settings") or {}
                    for k in PROFILE_SETTING_KEYS:
                        if k in prof_settings:
                            self.config[k] = prof_settings[k]

                old_kiwix_dir = self.config.get("kiwix_dir")
                old_enabled = [
                    s.get("filename")
                    for s in self.config.get("sources", [])
                    if s.get("type") == "zim" and s.get("enabled")
                ]

                dir_defaults = {
                    "kiwix_dir": DEFAULT_KIWIX_DIR,
                    "html_dir": DEFAULT_HTML_DIR,
                    "vids_dir": DEFAULT_VIDS_DIR,
                    "reads_dir": DEFAULT_READS_DIR,
                    "maps_dir": DEFAULT_MAPS_DIR,
                    "audio_dir": DEFAULT_AUDIO_DIR,
                    "translator_dir": DEFAULT_TRANSLATOR_DIR,
                }
                for key in ("kiwix_dir", "html_dir", "vids_dir", "reads_dir", "maps_dir", "audio_dir", "translator_dir", "theme", "duplicate_label"):
                    if key in payload and isinstance(payload[key], str):
                        val = payload[key].strip()
                        if key == "theme" and val not in ("light", "dark"):
                            continue
                        if key == "duplicate_label" and not val:
                            val = "Show other results with same name"
                        if key in dir_defaults and not val:
                            val = dir_defaults[key]
                        self.config[key] = val

                if "ducktube_mode" in payload and payload["ducktube_mode"] in ("simple", "advanced"):
                    self.config["ducktube_mode"] = payload["ducktube_mode"]

                if "ducktube_folders" in payload and isinstance(payload["ducktube_folders"], list):
                    cleaned_folders: list[dict[str, str]] = []
                    for item in payload["ducktube_folders"]:
                        if not isinstance(item, dict):
                            continue
                        path = str(item.get("path") or "").strip()
                        label = str(item.get("label") or "").strip()
                        if not path:
                            continue
                        if not label:
                            label = Path(path).name or "Video"
                        cleaned_folders.append({"label": label, "path": path})
                    cleaned_folders.sort(key=lambda x: resolution_sort_key(x["label"]))
                    self.config["ducktube_folders"] = cleaned_folders

                if "vids_dir" in payload or "ducktube_mode" in payload or "ducktube_folders" in payload:
                    vids_root = self.ensure_vids_dirs()
                    if self.get_ducktube_mode() == "advanced":
                        self._ducktube_folder_map = {
                            item["id"]: resolve_dir(item["path"]) for item in self.get_ducktube_folders()
                        }
                    else:
                        self._ducktube_folder_map = {"_root": vids_root}
                if "reads_dir" in payload:
                    self.ensure_reads_dir()
                if "maps_dir" in payload:
                    self.ensure_maps_dir()
                    with self.lock:
                        self._maps_registry = {}
                if "audio_dir" in payload:
                    self.ensure_audio_dir()
            except Exception:
                self.config = config_rollback
                raise

            if validated_exts is not None:
                self.config["shortcut_exts"] = validated_exts

            if "home_wallpaper_dim" in payload:
                try:
                    dim = int(payload["home_wallpaper_dim"])
                    self.config["home_wallpaper_dim"] = max(0, min(80, dim))
                except (TypeError, ValueError):
                    pass

            if "home_bg_mode" in payload and payload["home_bg_mode"] in ("default", "image", "color"):
                self.config["home_bg_mode"] = payload["home_bg_mode"]

            if "ollama_enabled" in payload:
                self.config["ollama_enabled"] = bool(payload["ollama_enabled"])

            if "translator_enabled" in payload:
                self.config["translator_enabled"] = bool(payload["translator_enabled"])

            if validated_ollama_url is not None:
                self.config["ollama_url"] = validated_ollama_url

            for key in ("ollama_model", "ollama_search_zim"):
                if key in payload and isinstance(payload[key], str):
                    self.config[key] = payload[key].strip()

            if "ollama_math_mode" in payload and payload["ollama_math_mode"] in ("latex", "unicode"):
                self.config["ollama_math_mode"] = payload["ollama_math_mode"]

            if "search_history_mode" in payload and payload["search_history_mode"] in ("off", "ram", "disk"):
                self.config["search_history_mode"] = payload["search_history_mode"]
                if payload["search_history_mode"] == "off":
                    if active_prof is not None:
                        self._profile_ram_history.pop(active_prof["id"], None)
                    else:
                        self._ram_search_history.clear()

            if validated_history_days is not None:
                self.config["search_history_days"] = validated_history_days

            if "home_bg_color" in payload and isinstance(payload["home_bg_color"], str):
                color_val = payload["home_bg_color"].strip()
                if re.fullmatch(r"#[0-9a-fA-F]{6}", color_val):
                    self.config["home_bg_color"] = color_val.lower()
                else:
                    m = re.fullmatch(r"rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)", color_val, re.IGNORECASE)
                    if m:
                        r, g, b = (max(0, min(255, int(v))) for v in m.groups())
                        self.config["home_bg_color"] = f"#{r:02x}{g:02x}{b:02x}"

            if isinstance(payload.get("sources"), list):
                cleaned: list[dict[str, Any]] = []
                for s in payload["sources"]:
                    if not isinstance(s, dict):
                        continue
                    stype = s.get("type")
                    sid = s.get("id")
                    if stype == "html" and sid == "local_html":
                        cleaned.append(
                            {
                                "id": "local_html",
                                "type": "html",
                                "name": "Local HTML Files",
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                    elif stype == "ducktube" and sid == "ducktube":
                        cleaned.append(
                            {
                                "id": "ducktube",
                                "type": "ducktube",
                                "name": "DuckTube Videos",
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                    elif stype == "littlereads" and sid == "littlereads":
                        cleaned.append(
                            {
                                "id": "littlereads",
                                "type": "littlereads",
                                "name": "Little Reads",
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                    elif stype == "duckmaps" and sid == "duckmaps":
                        cleaned.append(
                            {
                                "id": "duckmaps",
                                "type": "duckmaps",
                                "name": "DuckMaps",
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                    elif stype == "duckaudios" and sid == "duckaudios":
                        cleaned.append(
                            {
                                "id": "duckaudios",
                                "type": "duckaudios",
                                "name": "DuckAudios",
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                    elif stype == "zim" and sid:
                        cleaned.append(
                            {
                                "id": sid,
                                "type": "zim",
                                "filename": s.get("filename") or sid,
                                "name": s.get("name") or friendly_zim_name(sid),
                                "enabled": bool(s.get("enabled", True)),
                            }
                        )
                self.config["sources"] = cleaned

            if active_prof is not None and guest_snapshot is not None:
                settings = active_prof.setdefault("settings", {})
                for k in PROFILE_SETTING_KEYS:
                    if k in payload and k in self.config:
                        settings[k] = self.config[k]
                    if k in guest_snapshot:
                        self.config[k] = guest_snapshot[k]
                if validated_history_days is not None and self.get_search_history_mode() == "disk":
                    raw_hist = active_prof.get("search_history")
                    if isinstance(raw_hist, list):
                        pruned, _ = self._prune_history_items(raw_hist, validated_history_days)
                        active_prof["search_history"] = pruned
                self._save_profiles_data()
            elif validated_history_days is not None and self.get_search_history_mode() == "disk":
                self._load_disk_search_history()

            self.sync_sources(save=False)
            self._save_config()

            new_kiwix_dir = self.config.get("kiwix_dir")
            new_enabled = [
                s.get("filename")
                for s in self.config.get("sources", [])
                if s.get("type") == "zim" and s.get("enabled")
            ]
            needs_kiwix_restart = new_kiwix_dir != old_kiwix_dir or set(new_enabled) != set(old_enabled)

        self._ensure_kiwix_running(force=needs_kiwix_restart)

        return self.get_public_state()

    def _wallpaper_is_referenced(self, name: str) -> bool:
        if not name:
            return False
        if self.config.get("home_wallpaper") == name:
            return True
        for p in self._load_profiles_data().get("profiles", []):
            if (p.get("settings") or {}).get("home_wallpaper") == name:
                return True
        return False

    def set_home_wallpaper(self, filename: str, raw_bytes: bytes) -> dict[str, Any]:
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_WALLPAPER_EXTS:
            raise ValueError("Unsupported image type. Use PNG, JPG, JPEG, WEBP, GIF, BMP, or AVIF.")
        if not raw_bytes:
            raise ValueError("Image file is empty.")
        if len(raw_bytes) > MAX_WALLPAPER_BYTES:
            raise ValueError("Image is too large (max 25 MB).")

        with self.lock:
            WALLPAPERS_DIR.mkdir(parents=True, exist_ok=True)
            prof = self._get_unlocked_profile()
            if prof is not None:
                settings = prof.setdefault("settings", {})
                old_name = str(settings.get("home_wallpaper") or "")
            else:
                old_name = str(self.config.get("home_wallpaper") or "")
            new_name = f"wallpaper_{int(time.time() * 1000)}{ext}"
            target = WALLPAPERS_DIR / new_name
            self._atomic_write_bytes(target, raw_bytes)
            if prof is not None:
                settings = prof.setdefault("settings", {})
                settings["home_wallpaper"] = new_name
                settings["home_bg_mode"] = "image"
                self._save_profiles_data()
            else:
                self.config["home_wallpaper"] = new_name
                self.config["home_bg_mode"] = "image"
                self._save_config()

            if old_name and old_name != new_name and not self._wallpaper_is_referenced(old_name):
                old_path = (WALLPAPERS_DIR / old_name).resolve()
                try:
                    old_path.relative_to(WALLPAPERS_DIR.resolve())
                    if old_path.is_file():
                        old_path.unlink()
                except (ValueError, OSError):
                    pass
            return self.get_public_state()

    def clear_home_wallpaper(self) -> dict[str, Any]:
        with self.lock:
            prof = self._get_unlocked_profile()
            if prof is not None:
                settings = prof.setdefault("settings", {})
                old_name = str(settings.get("home_wallpaper") or "")
                settings["home_wallpaper"] = ""
                if settings.get("home_bg_mode") == "image":
                    settings["home_bg_mode"] = "default"
                self._save_profiles_data()
            else:
                old_name = str(self.config.get("home_wallpaper") or "")
                self.config["home_wallpaper"] = ""
                if self.config.get("home_bg_mode") == "image":
                    self.config["home_bg_mode"] = "default"
                self._save_config()
            if old_name and not self._wallpaper_is_referenced(old_name):
                old_path = (WALLPAPERS_DIR / old_name).resolve()
                try:
                    old_path.relative_to(WALLPAPERS_DIR.resolve())
                    if old_path.is_file():
                        old_path.unlink()
                except (ValueError, OSError):
                    pass
            return self.get_public_state()

    def _match_score(self, query_norm: str, title_norm: str, extra_text: str = "") -> int:
        """Lower is better (0 = exact match, 1 = prefix, 2 = phrase, 3 = all words, 4 = body/partial)."""
        if not query_norm:
            return 4
        if title_norm == query_norm:
            return 0
        if title_norm.startswith(query_norm):
            return 1
        if query_norm in title_norm:
            return 2
        q_words = query_norm.split()
        if q_words and all(w in title_norm.split() for w in q_words):
            return 3
        if q_words and all(w in (title_norm + " " + extra_text.lower()) for w in q_words):
            return 4
        return 5

    def _search_local_html(self, query: str, priority: int) -> list[dict[str, Any]]:
        q_norm = normalize_title(query)
        if not q_norm:
            return []
        q_words = q_norm.split()
        results: list[dict[str, Any]] = []

        for app in self.discover_html_apps():
            title_norm = normalize_title(app["name"])
            raw_norm = normalize_title(app["folder"])
            haystack = f"{title_norm} {raw_norm} {app['description']} {app['page_title']}".lower()
            if not all(w in haystack for w in q_words):
                continue
            score = min(
                self._match_score(q_norm, title_norm, app["description"]),
                self._match_score(q_norm, raw_norm, app["description"]),
            )
            results.append(
                {
                    "title": app["name"],
                    "norm_title": title_norm,
                    "url": app["url"],
                    "snippet": app["description"],
                    "source_id": "local_html",
                    "source_type": "html",
                    "source_name": "Local HTML",
                    "display_path": f"html_files/{app['folder']}",
                    "priority": priority,
                    "match_score": score,
                }
            )
        return results

    def _search_ducktube(self, query: str, priority: int) -> list[dict[str, Any]]:
        q_norm = normalize_title(query)
        if not q_norm:
            return []
        data = self.discover_videos(query)
        results: list[dict[str, Any]] = []
        for vid in data.get("videos", []):
            title_norm = normalize_title(vid["title"])
            stem_norm = normalize_title(vid["stem"])
            res_list = ", ".join(vid.get("available_resolutions", []))
            score = min(
                self._match_score(q_norm, title_norm, res_list),
                self._match_score(q_norm, stem_norm, res_list),
            )
            results.append(
                {
                    "title": vid["title"],
                    "norm_title": title_norm,
                    "url": "/ducktube?v=" + urllib.parse.quote(vid["id"]),
                    "snippet": f"DuckTube video · {res_list} · {vid['total_size_label']}",
                    "source_id": "ducktube",
                    "source_type": "ducktube",
                    "source_name": "DuckTube",
                    "display_path": f"vids/ ({res_list})",
                    "priority": priority,
                    "match_score": score,
                }
            )
        return results

    def _search_littlereads(self, query: str, priority: int) -> list[dict[str, Any]]:
        q_norm = normalize_title(query)
        if not q_norm:
            return []
        data = self.discover_reads(query)
        results: list[dict[str, Any]] = []
        for it in data.get("items", []):
            title_norm = normalize_title(it["title"])
            stem_norm = normalize_title(Path(it["filename"]).stem)
            extra = f"{it['shelf']} {it['ext']} {it['type_label']}"
            score = min(
                self._match_score(q_norm, title_norm, extra),
                self._match_score(q_norm, stem_norm, extra),
            )
            results.append(
                {
                    "title": it["title"],
                    "norm_title": title_norm,
                    "url": "/littlereads?r=" + urllib.parse.quote(it["id"]),
                    "snippet": f"Little Reads {it['type_label']} · {it['shelf']} · {it['size_label']}",
                    "source_id": "littlereads",
                    "source_type": "littlereads",
                    "source_name": "Little Reads",
                    "display_path": f"reads/{it['rel_path']}",
                    "priority": priority,
                    "match_score": score,
                }
            )
        return results

    def _search_duckaudios(self, query: str, priority: int) -> list[dict[str, Any]]:
        q_norm = normalize_title(query)
        if not q_norm:
            return []
        data = self.discover_audio(query)
        results: list[dict[str, Any]] = []
        for it in data.get("tracks", []):
            title_norm = normalize_title(it["title"])
            stem_norm = normalize_title(it["stem"])
            extra = f"{it['album']} {it['ext']} {it['format_label']}"
            score = min(
                self._match_score(q_norm, title_norm, extra),
                self._match_score(q_norm, stem_norm, extra),
            )
            results.append(
                {
                    "title": it["title"],
                    "norm_title": title_norm,
                    "url": "/duckaudios?t=" + urllib.parse.quote(it["id"]),
                    "snippet": f"DuckAudios {it['format_label']} · {it['album']} · {it['size_label']}",
                    "source_id": "duckaudios",
                    "source_type": "duckaudios",
                    "source_name": "DuckAudios",
                    "display_path": f"audio/{it['rel_path']}",
                    "priority": priority,
                    "match_score": score,
                }
            )
        return results

    def _search_duckmaps(self, query: str, priority: int) -> list[dict[str, Any]]:
        q_norm = normalize_title(query)
        if not q_norm:
            return []
        q_words = q_norm.split()
        results: list[dict[str, Any]] = []
        data = self.discover_maps(query)
        for m in data.get("maps", []):
            title_norm = normalize_title(m["title"])
            extra = f"{m['type_label']} {m['format']} {m['description']}"
            score = self._match_score(q_norm, title_norm, extra)
            results.append(
                {
                    "title": m["title"],
                    "norm_title": title_norm,
                    "url": "/maps?m=" + urllib.parse.quote(m["id"]),
                    "snippet": f"DuckMaps {m['type_label']} ({m['format'].upper()}) · z{m['minzoom']}-{m['maxzoom']} · {m['size_label']}",
                    "source_id": "duckmaps",
                    "source_type": "duckmaps",
                    "source_name": "DuckMaps",
                    "display_path": f"maps/{m['rel_path']}",
                    "priority": priority,
                    "match_score": score,
                }
            )
        for pin in self.load_map_pins():
            pname = str(pin.get("name") or "")
            pnote = str(pin.get("note") or "")
            hay = f"{normalize_title(pname)} {normalize_title(pnote)}"
            if all(w in hay for w in q_words):
                title_norm = normalize_title(pname)
                score = self._match_score(q_norm, title_norm, pnote)
                results.append(
                    {
                        "title": pname,
                        "norm_title": title_norm,
                        "url": "/maps?pin=" + urllib.parse.quote(str(pin["id"])),
                        "snippet": f"DuckMaps Pin · {pin['lat']:.4f}, {pin['lon']:.4f}" + (f" · {pnote[:80]}" if pnote else ""),
                        "source_id": "duckmaps",
                        "source_type": "duckmaps",
                        "source_name": "DuckMaps",
                        "display_path": "maps/pins",
                        "priority": priority,
                        "match_score": score,
                    }
                )
        return results

    def _search_single_zim(
        self,
        src: dict[str, Any],
        query: str,
        priority: int,
        errors_out: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        fname = src.get("filename", "")
        book = self.kiwix_books.get(fname)
        source_label = (book.get("title") if book else None) or src.get("name") or friendly_zim_name(fname)
        if not book:
            if errors_out is not None and self.kiwix_error:
                errors_out.append(self.kiwix_error)
            return []
        port = self.config.get("kiwix_port", 8081)
        content_id = book["content_id"]
        q_norm = normalize_title(query)
        params = urllib.parse.urlencode(
            {
                "content": content_id,
                "pattern": query,
                "start": 0,
                "pageLength": 15,
            }
        )
        url = f"http://127.0.0.1:{port}/search?{params}"
        try:
            with urllib.request.urlopen(url, timeout=12.0) as resp:
                body = resp.read().decode("utf-8", errors="ignore")
        except Exception as exc:
            if errors_out is not None:
                errors_out.append(f"Could not search {source_label} (kiwix-serve unreachable: {exc})")
            return []

        parser = KiwixSearchParser()
        parser.feed(body)
        results: list[dict[str, Any]] = []

        for item in parser.results:
            href = item["href"]
            if href.startswith("/"):
                full_url = f"http://127.0.0.1:{port}{href}"
            elif href.startswith("http"):
                full_url = href
            else:
                full_url = f"http://127.0.0.1:{port}/{href.lstrip('/')}"
            t_norm = normalize_title(item["title"])
            results.append(
                {
                    "title": item["title"],
                    "norm_title": t_norm,
                    "url": full_url,
                    "snippet": item["snippet"],
                    "source_id": fname,
                    "source_type": "zim",
                    "source_name": source_label,
                    "display_path": fname,
                    "priority": priority,
                    "match_score": self._match_score(q_norm, t_norm, item["snippet"]),
                }
            )
        return results

    def resolve_shortcut(self, raw_input: str) -> dict[str, Any]:
        """Resolve URL-style shortcuts like duck_soccer.com or duck.wiki."""
        cleaned = raw_input.strip()
        # Strip optional scheme, www., and trailing slashes/paths
        stripped = re.sub(r"^https?://", "", cleaned, flags=re.IGNORECASE)
        stripped = re.sub(r"^www\.", "", stripped, flags=re.IGNORECASE)
        stripped = stripped.split("/", 1)[0].strip()
        low = stripped.lower()

        exts = self.get_shortcut_exts()
        html_suffix = "." + exts["html"]
        wiki_suffix = "." + exts["wiki"]
        watch_suffix = "." + exts["watch"]
        read_suffix = "." + exts["read"]
        map_suffix = "." + exts["map"]
        listen_suffix = "." + exts["listen"]

        if low.endswith(html_suffix):
            name = stripped[: -len(html_suffix)].strip()
            if not name:
                return {"type": "search", "raw": cleaned}
            norm = normalize_title(name)
            if norm in ("ducktube", "duck tube"):
                return {
                    "type": "html_redirect",
                    "raw": cleaned,
                    "name": "DuckTube",
                    "folder": "ducktube",
                    "url": "/ducktube",
                }
            if norm in ("littlereads", "little reads", "little read"):
                return {
                    "type": "html_redirect",
                    "raw": cleaned,
                    "name": "Little Reads",
                    "folder": "littlereads",
                    "url": "/littlereads",
                }
            if norm in ("duckmaps", "duck maps", "duck map", "maps"):
                return {
                    "type": "html_redirect",
                    "raw": cleaned,
                    "name": "DuckMaps",
                    "folder": "duckmaps",
                    "url": "/maps",
                }
            if norm in ("duckaudios", "duck audios", "duckaudio", "duck audio", "audio", "music"):
                return {
                    "type": "html_redirect",
                    "raw": cleaned,
                    "name": "DuckAudios",
                    "folder": "duckaudios",
                    "url": "/duckaudios",
                }
            for app in self.discover_html_apps():
                if (
                    app["folder"].lower() == name.lower()
                    or app["id"].lower() == name.lower()
                    or normalize_title(app["name"]) == norm
                    or normalize_title(app["folder"]) == norm
                ):
                    return {
                        "type": "html_redirect",
                        "raw": cleaned,
                        "name": app["name"],
                        "folder": app["folder"],
                        "url": app["url"],
                    }
            return {
                "type": "html_not_found",
                "raw": cleaned,
                "term": re.sub(r"[_\-]+", " ", name).strip() or name,
            }

        if low.endswith(watch_suffix):
            name = stripped[: -len(watch_suffix)].strip()
            # Spaces are intentionally disallowed in watch shortcuts; use - or _
            if not name or re.search(r"\s", name):
                return {"type": "search", "raw": cleaned}
            norm = normalize_title(name)
            for vid in self.discover_videos().get("videos", []):
                if (
                    vid["stem"].lower() == name.lower()
                    or normalize_title(vid["title"]) == norm
                    or normalize_title(vid["stem"]) == norm
                ):
                    return {
                        "type": "watch_redirect",
                        "raw": cleaned,
                        "name": vid["title"],
                        "url": "/ducktube?v=" + urllib.parse.quote(vid["id"]),
                    }
            return {
                "type": "watch_not_found",
                "raw": cleaned,
                "term": re.sub(r"[_\-]+", " ", name).strip() or name,
            }

        if low.endswith(read_suffix):
            name = stripped[: -len(read_suffix)].strip()
            # Spaces are intentionally disallowed in read shortcuts; use - or _
            if not name or re.search(r"\s", name):
                return {"type": "search", "raw": cleaned}
            norm = normalize_title(name)
            for it in self.discover_reads().get("items", []):
                stem = Path(it["filename"]).stem
                if (
                    stem.lower() == name.lower()
                    or normalize_title(it["title"]) == norm
                    or normalize_title(stem) == norm
                ):
                    return {
                        "type": "read_redirect",
                        "raw": cleaned,
                        "name": it["title"],
                        "url": "/littlereads?r=" + urllib.parse.quote(it["id"]),
                    }
            return {
                "type": "read_not_found",
                "raw": cleaned,
                "term": re.sub(r"[_\-]+", " ", name).strip() or name,
            }

        if low.endswith(map_suffix):
            name = stripped[: -len(map_suffix)].strip()
            if not name or re.search(r"\s", name):
                return {"type": "search", "raw": cleaned}
            norm = normalize_title(name)
            for m in self.discover_maps().get("maps", []):
                stem = Path(m["filename"]).stem
                if (
                    m["id"].lower() == name.lower()
                    or stem.lower() == name.lower()
                    or normalize_title(m["title"]) == norm
                    or normalize_title(stem) == norm
                ):
                    return {
                        "type": "map_redirect",
                        "raw": cleaned,
                        "name": m["title"],
                        "url": "/maps?m=" + urllib.parse.quote(m["id"]),
                    }
            for pin in self.load_map_pins():
                pname = str(pin.get("name") or "")
                if normalize_title(pname) == norm:
                    return {
                        "type": "map_redirect",
                        "raw": cleaned,
                        "name": pname,
                        "url": "/maps?pin=" + urllib.parse.quote(str(pin["id"])),
                    }
            return {
                "type": "map_not_found",
                "raw": cleaned,
                "term": re.sub(r"[_\-]+", " ", name).strip() or name,
            }

        if low.endswith(listen_suffix):
            name = stripped[: -len(listen_suffix)].strip()
            if not name or re.search(r"\s", name):
                return {"type": "search", "raw": cleaned}
            norm = normalize_title(name)
            for track in self.discover_audio().get("tracks", []):
                if (
                    track["stem"].lower() == name.lower()
                    or normalize_title(track["title"]) == norm
                    or normalize_title(track["stem"]) == norm
                ):
                    return {
                        "type": "listen_redirect",
                        "raw": cleaned,
                        "name": track["title"],
                        "url": "/duckaudios?t=" + urllib.parse.quote(track["id"]),
                    }
            return {
                "type": "listen_not_found",
                "raw": cleaned,
                "term": re.sub(r"[_\-]+", " ", name).strip() or name,
            }

        if low.endswith(wiki_suffix):
            term_raw = stripped[: -len(wiki_suffix)].strip()
            if not term_raw:
                return {"type": "search", "raw": cleaned}
            term = re.sub(r"[_\-]+", " ", term_raw).strip()
            norm = normalize_title(term)
            self._maybe_refresh_kiwix_catalog()

            with self.lock:
                zim_sources = [
                    (idx, dict(s))
                    for idx, s in enumerate(self.config.get("sources", []))
                    if s.get("type") == "zim" and s.get("enabled", True)
                ]

            matches: list[dict[str, Any]] = []
            kiwix_errors: list[str] = []
            with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
                futures = {
                    pool.submit(self._search_single_zim, src, term, priority, kiwix_errors): (priority, src)
                    for priority, src in zim_sources
                }
                for fut in concurrent.futures.as_completed(futures):
                    try:
                        items = fut.result()
                    except Exception:
                        continue
                    # Pick exact normalized title match first; ignore non-exact hits for the picker
                    exact = [it for it in items if it["norm_title"] == norm]
                    if exact:
                        matches.append(exact[0])

            matches.sort(key=lambda r: (r["priority"], r["source_name"].lower()))
            return {
                "type": "wiki_picker",
                "raw": cleaned,
                "term": term or term_raw,
                "matches": matches,
                "kiwix_error": kiwix_errors[0] if kiwix_errors else "",
            }

        return {"type": "search", "raw": cleaned}

    def _refresh_spell_vocab(self) -> None:
        if not hasattr(self, "spell_corrector"):
            return
        terms: list[str] = []
        try:
            for app in self.discover_html_apps():
                terms.append(app.get("name", ""))
                terms.append(app.get("folder", ""))
        except Exception:
            pass
        try:
            with self.lock:
                for src in self.config.get("sources", []):
                    terms.append(src.get("name", ""))
                    terms.append(src.get("book_title", ""))
                for book in self.kiwix_books.values():
                    terms.append(book.get("title", ""))
        except Exception:
            pass
        try:
            self.spell_corrector.register_terms(terms)
        except Exception:
            pass

    def autocorrect(self, query: str) -> dict[str, Any]:
        return self.spell_corrector.correct_query(query)

    def ignore_autocorrect_words(self, words: list[str]) -> dict[str, Any]:
        with self.lock:
            added = self.spell_corrector.add_ignored_words(words)
            total = len(self.spell_corrector._ignored_words)
        return {"ok": True, "added": added, "ignored_count": total}

    # --- Setup Advisor (specs scan, cached catalogs, live update, recommender) ---

    def _load_advisor_cache(self) -> dict[str, Any]:
        if ADVISOR_CACHE_PATH.is_file():
            try:
                data = json.loads(ADVISOR_CACHE_PATH.read_text(encoding="utf-8-sig"))
                if isinstance(data, dict):
                    ollama_list = data.get("ollama_models")
                    kiwix_list = data.get("kiwix_archives")
                    local_bench = data.get("local_benchmarks")
                    if isinstance(ollama_list, list) and isinstance(kiwix_list, list):
                        return {
                            "last_updated": str(data.get("last_updated") or ""),
                            "source": str(data.get("source") or "live"),
                            "ollama_models": ollama_list if ollama_list else list(DEFAULT_OLLAMA_CATALOG),
                            "kiwix_archives": kiwix_list if kiwix_list else list(DEFAULT_KIWIX_CATALOG),
                            "local_benchmarks": local_bench if isinstance(local_bench, dict) else {},
                        }
            except Exception:
                pass
        return {
            "last_updated": "",
            "source": "starter",
            "ollama_models": list(DEFAULT_OLLAMA_CATALOG),
            "kiwix_archives": list(DEFAULT_KIWIX_CATALOG),
            "local_benchmarks": {},
        }

    def _save_advisor_cache(self, cache: dict[str, Any]) -> None:
        ADVISOR_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(cache, indent=2)
        fd, tmp_name = tempfile.mkstemp(
            prefix=".advisor_cache.", suffix=".tmp", dir=str(ADVISOR_CACHE_PATH.parent)
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(payload)
            os.replace(tmp_name, ADVISOR_CACHE_PATH)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def get_advisor_state(self) -> dict[str, Any]:
        cache = self._load_advisor_cache()
        local_bench = cache.get("local_benchmarks") or {}
        return {
            "last_updated": cache.get("last_updated", ""),
            "source": cache.get("source", "starter"),
            "ollama_count": len(cache.get("ollama_models", [])),
            "kiwix_count": len(cache.get("kiwix_archives", [])),
            "local_benchmark_count": len(local_bench),
        }

    @staticmethod
    def _speed_tier_from_tps(tps: float) -> str:
        if tps >= 18.0:
            return "Fast"
        if tps >= 7.0:
            return "Balanced"
        return "Slow"

    def _estimate_community_benchmark(self, model: dict[str, Any], fits_vram: bool) -> dict[str, Any]:
        """Return reference speed estimate + credibility rank when no local test exists."""
        params_b = float(model.get("params_b") or (float(model.get("size_gb") or 3.0) * 1.5))
        verified_live = bool(model.get("verified_live", False))
        # Typical consumer hardware throughput approximations (quantized Q4)
        if fits_vram:
            est_tps = round(max(6.0, min(95.0, 140.0 / max(params_b, 1.5))), 1)
            env_label = "GPU est."
        else:
            est_tps = round(max(1.5, min(35.0, 36.0 / max(params_b, 1.5))), 1)
            env_label = "CPU/RAM est."
        if model.get("id") in {m["id"] for m in DEFAULT_OLLAMA_CATALOG}:
            return {
                "source": "community",
                "credibility_rank": 2,
                "credibility_label": "Reference Benchmark" if not verified_live else "Verified Reference",
                "tokens_per_sec": est_tps,
                "env_label": env_label,
                "speed_tier": self._speed_tier_from_tps(est_tps),
            }
        return {
            "source": "spec_estimate",
            "credibility_rank": 3,
            "credibility_label": "Spec Estimate",
            "tokens_per_sec": est_tps,
            "env_label": env_label,
            "speed_tier": self._speed_tier_from_tps(est_tps),
        }

    def benchmark_ollama_models(self, max_models: int = 5) -> dict[str, Any]:
        """Run a fast, real-life speed test against locally installed Ollama models."""
        base_url = (self.config.get("ollama_url") or DEFAULT_OLLAMA_URL).strip().rstrip("/")
        models_info = self.get_ollama_models(base_url)
        if not models_info.get("running"):
            return {
                "ok": False,
                "error": models_info.get("error") or f"Could not reach Ollama at {base_url}.",
                "results": [],
                "state": self.get_advisor_state(),
            }

        installed = [m["name"] for m in (models_info.get("models") or []) if m.get("name")]
        if not installed:
            return {
                "ok": False,
                "error": "No Ollama models are installed yet. Pull a model first (e.g. ollama pull llama3.2:3b).",
                "results": [],
                "state": self.get_advisor_state(),
            }

        cache = self._load_advisor_cache()
        local_bench = dict(cache.get("local_benchmarks") or {})
        now_str = time.strftime("%Y-%m-%d %H:%M")
        results: list[dict[str, Any]] = []
        errors: list[str] = []
        prompt = "Give one short sentence explaining what a duck is."

        for model_name in installed[:max_models]:
            def _open_gen(include_think: bool):
                body_obj: dict[str, Any] = {
                    "model": model_name,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"num_predict": 40, "temperature": 0.2},
                }
                if include_think:
                    body_obj["think"] = False
                req = urllib.request.Request(
                    f"{base_url}/api/generate",
                    data=json.dumps(body_obj).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                return urllib.request.urlopen(req, timeout=60.0)

            try:
                try:
                    with _open_gen(include_think=True) as resp:
                        data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                except urllib.error.HTTPError as exc:
                    try:
                        err_body = exc.read().decode("utf-8", errors="ignore")
                    finally:
                        exc.close()
                    if exc.code == 400 and "think" in err_body.lower():
                        with _open_gen(include_think=False) as resp:
                            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                    else:
                        raise
                eval_count = int(data.get("eval_count") or 0)
                eval_ns = float(data.get("eval_duration") or 0)
                load_ns = float(data.get("load_duration") or 0)
                total_ns = float(data.get("total_duration") or 0)
                tps = round(eval_count / (eval_ns / 1e9), 1) if eval_count > 0 and eval_ns > 0 else 0.0
                load_sec = round(load_ns / 1e9, 2)
                total_sec = round(total_ns / 1e9, 2)
                entry = {
                    "model": model_name,
                    "tokens_per_sec": tps,
                    "load_sec": load_sec,
                    "total_sec": total_sec,
                    "speed_tier": self._speed_tier_from_tps(tps),
                    "measured_at": now_str,
                    "source": "local_benchmark",
                    "credibility_rank": 1,
                    "credibility_label": "Tested on this PC",
                }
                local_bench[model_name.lower()] = entry
                results.append(entry)
            except Exception as exc:
                errors.append(f"{model_name}: {exc}")

        if results:
            results.sort(key=lambda r: -float(r.get("tokens_per_sec") or 0))
            with self.lock:
                latest_cache = self._load_advisor_cache()
                merged_bench = dict(latest_cache.get("local_benchmarks") or {})
                merged_bench.update(local_bench)
                latest_cache["local_benchmarks"] = merged_bench
                self._save_advisor_cache(latest_cache)

        return {
            "ok": bool(results),
            "results": results,
            "errors": errors,
            "state": self.get_advisor_state(),
        }

    def get_advisor_specs(self) -> dict[str, Any]:
        kiwix_dir_raw = self.config.get("kiwix_dir") or ""
        storage_path = resolve_dir(kiwix_dir_raw) if kiwix_dir_raw else DATA_DIR
        return detect_system_specs(storage_path)

    def _fetch_live_kiwix_catalog(self) -> list[dict[str, Any]]:
        url = "https://library.kiwix.org/catalog/v2/entries?lang=eng&count=120"
        req = urllib.request.Request(url, headers={"User-Agent": "OfflineMallards/1.0"})
        with urllib.request.urlopen(req, timeout=12.0) as resp:
            raw_xml = resp.read()
        root = ET.fromstring(raw_xml)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        items: list[dict[str, Any]] = []
        for entry in root.findall("atom:entry", ns):
            title = (entry.findtext("atom:title", default="", namespaces=ns) or "").strip()
            summary = (entry.findtext("atom:summary", default="", namespaces=ns) or "").strip()
            updated = (entry.findtext("atom:updated", default="", namespaces=ns) or "").strip()[:10]
            name = (entry.findtext("{http://kiwix.org/opds/v1.0}name", default="", namespaces=ns) or "").strip()
            category = ""
            cat_el = entry.find("atom:category", ns)
            if cat_el is not None:
                category = cat_el.attrib.get("term", "")
            # Also look at OPDS acquisition link for exact byte length + download URL
            dl_url = ""
            size_bytes = 0
            for link in entry.findall("atom:link", ns):
                rel = link.attrib.get("rel", "")
                ltype = link.attrib.get("type", "")
                href = link.attrib.get("href", "")
                if "acquisition" in rel or ltype == "application/x-zim":
                    if href:
                        dl_url = href.replace(".meta4", "")
                    raw_len = link.attrib.get("length", "0")
                    try:
                        size_bytes = int(raw_len)
                    except ValueError:
                        size_bytes = 0
                    break
            if not title or size_bytes <= 0:
                continue
            size_gb = round(size_bytes / (1024 ** 3), 2)
            if size_gb < 0.05:
                continue
            topic, family, tier = _classify_kiwix_topic(title, name or title, category)
            items.append(
                {
                    "id": name or re.sub(r"[^a-z0-9_]", "_", title.lower())[:40],
                    "family": family,
                    "title": title,
                    "topic": topic,
                    "size_gb": size_gb,
                    "updated": updated,
                    "summary": summary[:180],
                    "url": dl_url or f"https://library.kiwix.org/#lang=eng&q={urllib.parse.quote(title)}",
                    "tier": tier,
                }
            )
        return items

    def _fetch_live_ollama_notes(self, base_models: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], bool]:
        """Refresh official Ollama library reachability and keep tagged metadata fresh."""
        url = "https://ollama.com/library"
        req = urllib.request.Request(url, headers={"User-Agent": "OfflineMallards/1.0"})
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            page_html = resp.read(300_000).decode("utf-8", errors="ignore")
        known_families = set(re.findall(r'href="/library/([a-z0-9._-]+)"', page_html, flags=re.I))
        if not known_families:
            return base_models, False
        refreshed = [dict(m) for m in base_models]
        for m in refreshed:
            fam = str(m.get("id", "")).split(":")[0].lower()
            if fam in known_families:
                m["verified_live"] = True
        return refreshed, True

    def update_advisor_catalog(self) -> dict[str, Any]:
        cache = self._load_advisor_cache()
        kiwix_items = cache.get("kiwix_archives") or list(DEFAULT_KIWIX_CATALOG)
        ollama_items = cache.get("ollama_models") or list(DEFAULT_OLLAMA_CATALOG)
        kiwix_ok = False
        ollama_ok = False
        notes: list[str] = []

        try:
            fetched_kiwix = self._fetch_live_kiwix_catalog()
            if fetched_kiwix:
                kiwix_items = fetched_kiwix
                kiwix_ok = True
        except Exception as exc:
            notes.append(f"Kiwix live check failed ({exc}).")

        try:
            fetched_ollama, ok = self._fetch_live_ollama_notes(list(DEFAULT_OLLAMA_CATALOG))
            if ok:
                ollama_items = fetched_ollama
                ollama_ok = True
        except Exception as exc:
            notes.append(f"Ollama live check failed ({exc}).")

        if not kiwix_ok and not ollama_ok:
            return {
                "ok": False,
                "error": "Could not reach Kiwix or Ollama online. Keeping saved list. " + " ".join(notes),
                "state": self.get_advisor_state(),
            }

        now_str = time.strftime("%Y-%m-%d %H:%M")
        with self.lock:
            latest_cache = self._load_advisor_cache()
            new_cache = {
                "last_updated": now_str,
                "source": "live",
                "ollama_models": ollama_items,
                "kiwix_archives": kiwix_items,
                "local_benchmarks": latest_cache.get("local_benchmarks") or {},
            }
            self._save_advisor_cache(new_cache)
        return {
            "ok": True,
            "kiwix_updated": kiwix_ok,
            "ollama_updated": ollama_ok,
            "notes": notes,
            "state": self.get_advisor_state(),
        }

    def recommend_setup(self, payload: dict[str, Any]) -> dict[str, Any]:
        cache = self._load_advisor_cache()
        specs = payload.get("specs") if isinstance(payload.get("specs"), dict) else {}
        prefs = payload.get("prefs") if isinstance(payload.get("prefs"), dict) else {}
        kiwix_plan = payload.get("kiwix_plan") if isinstance(payload.get("kiwix_plan"), dict) else {}

        raw_ram = specs.get("ram_gb")
        ram_gb = max(1.0, float(8.0 if raw_ram is None or raw_ram == "" else raw_ram))
        raw_vram = specs.get("vram_gb")
        vram_gb = max(0.0, float(0.0 if raw_vram is None or raw_vram == "" else raw_vram))
        raw_budget = kiwix_plan.get("budget_gb")
        budget_gb = max(0.5, float(20.0 if raw_budget is None or raw_budget == "" else raw_budget))
        topics_raw = kiwix_plan.get("topics")
        selected_topics = {
            str(t).strip().lower() for t in (topics_raw if isinstance(topics_raw, list) else []) if str(t).strip()
        }
        if not selected_topics:
            selected_topics = {"wikipedia", "simple_wiki", "books", "howto", "medical", "tech", "science", "reference"}

        chat_style = str(prefs.get("chat_style") or "straightforward").lower()
        is_coder = bool(prefs.get("is_coder", False))
        speed = str(prefs.get("speed") or "balanced").lower()

        # Effective memory headroom: if user has a dedicated GPU >= 4GB, prioritize VRAM + small RAM spill
        effective_mem = (vram_gb * 0.9 + max(0.0, ram_gb * 0.15)) if vram_gb >= 4 else (ram_gb * 0.65)

        local_benchmarks = cache.get("local_benchmarks") if isinstance(cache.get("local_benchmarks"), dict) else {}
        ollama_candidates: list[tuple[float, dict[str, Any]]] = []
        for m in cache.get("ollama_models", DEFAULT_OLLAMA_CATALOG):
            size_gb = float(m.get("size_gb") or 2.0)
            min_ram = float(m.get("min_ram_gb") or 4.0)
            rec_vram = float(m.get("recommended_vram_gb") or 2.0)
            tags = set(m.get("tags") or [])
            params_b = float(m.get("params_b") or size_gb * 1.5)
            model_id_low = str(m.get("id") or "").lower()
            local_bench = local_benchmarks.get(model_id_low)

            # Skip models that clearly exceed available memory (unless actually benchmarked on this PC)
            fits_vram = vram_gb >= rec_vram
            fits_ram = ram_gb >= min_ram
            if not (fits_vram or fits_ram or local_bench):
                continue

            if local_bench:
                bench_info = dict(local_bench)
                cred_bonus = 20.0
            else:
                bench_info = self._estimate_community_benchmark(m, fits_vram)
                cred_bonus = 8.0 if bench_info["credibility_rank"] == 2 else 0.0

            score = 50.0 + cred_bonus
            if fits_vram:
                score += 18.0
            if is_coder and "coding" in tags:
                score += 32.0
            elif not is_coder and "coding" in tags and "general" not in tags:
                score -= 20.0

            if chat_style == "long":
                if "long" in tags:
                    score += 18.0
                if "reasoning" in tags:
                    score += 8.0
            else:
                if "concise" in tags or "fast" in tags:
                    score += 16.0

            eff_tps = float(bench_info.get("tokens_per_sec") or 0.0)
            if speed == "fast":
                score += min(28.0, eff_tps * 0.9)
                if "fast" in tags:
                    score += 10.0
            elif speed == "thorough":
                score += min(30.0, params_b * 1.4)
                if "thorough" in tags or "reasoning" in tags:
                    score += 14.0
            else:
                # Balanced sweet spot around 4B–8B
                score += max(0.0, 18.0 - abs(params_b - min(effective_mem, 9.0)) * 2.0)
                if "balanced" in tags:
                    score += 12.0

            fit_label = "Runs on GPU (fast)" if fits_vram else "Runs on RAM / CPU"
            reason_bits = [fit_label]
            if is_coder and "coding" in tags:
                reason_bits.append("tuned for coding")
            if chat_style == "long" and "long" in tags:
                reason_bits.append("strong for long chats")
            elif chat_style == "straightforward" and ("concise" in tags or "fast" in tags):
                reason_bits.append("great for quick Q&A")
            if "reasoning" in tags and speed == "thorough":
                reason_bits.append("deep reasoning")

            enriched = dict(m)
            enriched["fit_label"] = fit_label
            enriched["why"] = " · ".join(reason_bits)
            enriched["benchmark"] = bench_info
            ollama_candidates.append((score, enriched))

        ollama_candidates.sort(
            key=lambda x: (
                -x[0],
                int((x[1].get("benchmark") or {}).get("credibility_rank") or 3),
                float(x[1].get("size_gb") or 99),
            )
        )
        ollama_recs = [item for _, item in ollama_candidates[:3]]
        if not ollama_recs:
            # Always fall back to smallest model for very low-spec devices
            smallest = min(cache.get("ollama_models", DEFAULT_OLLAMA_CATALOG), key=lambda m: float(m.get("size_gb") or 99))
            fallback = dict(smallest)
            fallback["fit_label"] = "Lightest option"
            fallback["why"] = "Best fit for limited RAM"
            fallback["benchmark"] = self._estimate_community_benchmark(smallest, False)
            ollama_recs = [fallback]

        suggested_thinking = chat_style == "long" or speed == "thorough"
        suggested_ai_settings = {
            "thinking_default": suggested_thinking,
            "tip": (
                "Keep Thinking ON for deeper multi-step answers and longer conversations."
                if suggested_thinking
                else "Turn Thinking OFF for faster, more direct answers to straightforward questions."
            ),
        }

        # Kiwix "Best fit for N GB" planner
        # Priority order leans toward user checkboxes + coder preference
        topic_priority = {
            "wikipedia": 100,
            "simple_wiki": 82,
            "books": 88,
            "howto": 84,
            "medical": 86,
            "tech": 95 if is_coder else 72,
            "science": 80,
            "reference": 70,
        }
        pool = [
            dict(z) for z in cache.get("kiwix_archives", DEFAULT_KIWIX_CATALOG)
            if str(z.get("topic") or "reference") in selected_topics
        ]
        # Group by family so we pick at most one tier of Wikipedia / Simple Wiki etc.
        by_family: dict[str, list[dict[str, Any]]] = {}
        for z in pool:
            fam = str(z.get("family") or z.get("id") or z.get("title"))
            by_family.setdefault(fam, []).append(z)

        # Pick best fitting tier per family (e.g. don't suggest 109 GB Wikipedia if budget is 20 GB)
        # Allow a single family to use up to ~65% of budget if multiple topics are selected
        multi_topic = len(selected_topics) >= 3
        max_single_share = budget_gb * 0.65 if multi_topic else budget_gb
        chosen_candidates: list[tuple[float, dict[str, Any]]] = []
        skipped_too_large: list[dict[str, Any]] = []

        for fam, variants in by_family.items():
            variants.sort(key=lambda x: (int(x.get("tier") or 1), float(x.get("size_gb") or 0)))
            fitting = [v for v in variants if float(v.get("size_gb") or 0) <= max_single_share]
            if not fitting:
                # If nothing fits under the share cap, check if smallest fits full budget
                fitting = [v for v in variants if float(v.get("size_gb") or 0) <= budget_gb]
            if fitting:
                best_var = fitting[-1]
                prio = topic_priority.get(str(best_var.get("topic") or "reference"), 60)
                chosen_candidates.append((prio + int(best_var.get("tier") or 1), best_var))
            else:
                skipped_too_large.append(variants[0])

        chosen_candidates.sort(key=lambda x: (-x[0], float(x[1].get("size_gb") or 0)))
        bundle: list[dict[str, Any]] = []
        used_gb = 0.0
        for _, item in chosen_candidates:
            sz = float(item.get("size_gb") or 0)
            if used_gb + sz <= budget_gb + 1e-6:
                bundle.append(item)
                used_gb += sz
            else:
                # If this was a high-tier variant, try stepping down to a smaller variant of the same family
                fam = str(item.get("family") or "")
                smaller = [
                    v for v in by_family.get(fam, [])
                    if float(v.get("size_gb") or 0) + used_gb <= budget_gb + 1e-6
                ]
                if smaller:
                    smaller.sort(key=lambda x: float(x.get("size_gb") or 0))
                    pick = smaller[-1]
                    bundle.append(pick)
                    used_gb += float(pick.get("size_gb") or 0)
                else:
                    skipped_too_large.append(item)

        used_gb = round(used_gb, 2)
        return {
            "ollama_recommendations": ollama_recs,
            "suggested_ai_settings": suggested_ai_settings,
            "kiwix_bundle": bundle,
            "kiwix_skipped": skipped_too_large[:5],
            "budget_gb": round(budget_gb, 2),
            "used_gb": used_gb,
            "remaining_gb": round(max(0.0, budget_gb - used_gb), 2),
            "cache_state": self.get_advisor_state(),
        }

    def search(self, query: str) -> dict[str, Any]:
        t0 = time.perf_counter()
        query = query.strip()
        if not query:
            return {"query": "", "results": [], "elapsed_ms": 0, "total_raw": 0, "total_grouped": 0}

        self.record_search_history(query)
        self._maybe_refresh_kiwix_catalog()
        with self.lock:
            sources = [dict(s) for s in self.config.get("sources", []) if s.get("enabled", True)]

        raw_results: list[dict[str, Any]] = []
        kiwix_errors: list[str] = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            futures = []
            for priority, src in enumerate(sources):
                stype = src.get("type")
                if stype == "html":
                    futures.append(pool.submit(self._search_local_html, query, priority))
                elif stype == "ducktube":
                    futures.append(pool.submit(self._search_ducktube, query, priority))
                elif stype == "littlereads":
                    futures.append(pool.submit(self._search_littlereads, query, priority))
                elif stype == "duckmaps":
                    futures.append(pool.submit(self._search_duckmaps, query, priority))
                elif stype == "duckaudios":
                    futures.append(pool.submit(self._search_duckaudios, query, priority))
                elif stype == "zim":
                    futures.append(pool.submit(self._search_single_zim, src, query, priority, kiwix_errors))
            for fut in concurrent.futures.as_completed(futures):
                try:
                    raw_results.extend(fut.result())
                except Exception:
                    pass

        # Group by normalized title so same-name items collapse under the highest-priority source
        groups: dict[str, list[dict[str, Any]]] = {}
        for item in raw_results:
            key = item["norm_title"] or item["title"].lower()
            groups.setdefault(key, []).append(item)

        grouped_output: list[dict[str, Any]] = []
        for items in groups.values():
            # Inside each same-name group, hierarchy priority strictly wins
            items.sort(key=lambda r: (r["priority"], r["match_score"]))
            primary = dict(items[0])
            primary["other_versions"] = items[1:]
            grouped_output.append(primary)

        # Rank groups: best match quality first, then hierarchy priority breaks ties
        grouped_output.sort(key=lambda r: (r["match_score"], r["priority"], r["title"].lower()))

        fav_results = self._search_favorite_bookmarks(query)
        if fav_results:
            grouped_output = fav_results + grouped_output

        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "query": query,
            "results": grouped_output[:40],
            "elapsed_ms": elapsed_ms,
            "total_raw": len(raw_results) + len(fav_results),
            "total_grouped": len(grouped_output),
            "duplicate_label": self.config.get("duplicate_label", "Show other results with same name"),
            "kiwix_error": kiwix_errors[0] if kiwix_errors else "",
        }

    def get_ollama_models(self, override_url: str | None = None) -> dict[str, Any]:
        base_url = (override_url or self.config.get("ollama_url") or DEFAULT_OLLAMA_URL).strip().rstrip("/")
        if not base_url.startswith(("http://", "https://")):
            return {"running": False, "models": [], "url": base_url, "error": "Ollama URL must start with http:// or https://"}
        try:
            with urllib.request.urlopen(f"{base_url}/api/tags", timeout=3.0) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
        except Exception as exc:
            return {
                "running": False,
                "models": [],
                "url": base_url,
                "error": f"Could not reach Ollama at {base_url}. Make sure Ollama is running ({exc}).",
            }
        models: list[dict[str, Any]] = []
        for m in data.get("models", []) if isinstance(data, dict) else []:
            name = m.get("name") or ""
            if not name:
                continue
            size = int(m.get("size") or 0)
            details = m.get("details") if isinstance(m.get("details"), dict) else {}
            models.append(
                {
                    "name": name,
                    "size_label": format_bytes(size) if size else "",
                    "family": details.get("family", ""),
                    "parameter_size": details.get("parameter_size", ""),
                }
            )
        return {"running": True, "models": models, "url": base_url, "error": ""}

    def _fetch_article_excerpt(self, url: str, max_chars: int = 1800) -> str:
        try:
            with urllib.request.urlopen(url, timeout=6.0) as resp:
                raw_html = resp.read(250_000).decode("utf-8", errors="ignore")
        except Exception:
            return ""
        extractor = ArticleTextExtractor(max_chars=max_chars)
        try:
            extractor.feed(raw_html)
        except Exception:
            pass
        return extractor.get_text()

    def _plan_ollama_search_queries(self, ollama_url: str, model: str, user_query: str) -> list[str]:
        """Ask Ollama for up to 5 clean, typo-fixed Kiwix search queries, or [] for NONE."""
        planner_prompt = (
            "You generate short Wikipedia/encyclopedia search queries for an offline search engine.\n"
            "Given the user's message:\n"
            "- Fix any spelling typos (for example, \"intergration by parts\" -> \"integration by parts\").\n"
            "- Output 1 to 5 short, focused search queries, one per line.\n"
            "- Do NOT number them or add bullets, quotes, or explanations.\n"
            "- If no encyclopedia lookup is needed (for example greetings like \"hi\", \"thanks\", or casual chitchat), output only: NONE"
        )
        base_body: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": planner_prompt},
                {"role": "user", "content": user_query},
            ],
            "stream": False,
            "options": {"temperature": 0, "num_predict": 80},
        }

        def _call(include_think: bool) -> dict[str, Any]:
            body = dict(base_body)
            if include_think:
                body["think"] = False
            req = urllib.request.Request(
                f"{ollama_url}/api/chat",
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30.0) as resp:
                return json.loads(resp.read().decode("utf-8", errors="ignore"))

        try:
            try:
                data = _call(include_think=True)
            except urllib.error.HTTPError as exc:
                try:
                    err_body = exc.read().decode("utf-8", errors="ignore")
                finally:
                    exc.close()
                if exc.code == 400 and "think" in err_body.lower():
                    data = _call(include_think=False)
                else:
                    return [user_query]
        except Exception:
            return [user_query]

        raw = ((data.get("message") or {}).get("content") or "").strip()
        # Strip any accidental <think>...</think> blocks
        raw = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE).strip()
        if not raw:
            return [user_query]
        if raw.upper().strip(" .!`\"'") == "NONE":
            return []

        queries: list[str] = []
        seen: set[str] = set()
        for line in raw.splitlines():
            cleaned = line.strip()
            cleaned = re.sub(r"^(?:[-*•]+|\d+[.)])\s*", "", cleaned).strip()
            cleaned = cleaned.strip("\"'`").strip()
            if not cleaned or len(cleaned) > 80:
                continue
            low = cleaned.lower()
            if low == "none":
                continue
            if low.startswith(("here are", "sure", "okay", "search queries")):
                continue
            if low in seen:
                continue
            seen.add(low)
            queries.append(cleaned)
            if len(queries) >= 5:
                break

        return queries if queries else [user_query]

    def _judge_ollama_search_hits(
        self,
        ollama_url: str,
        model: str,
        user_query: str,
        hits: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        """Ask Ollama which candidate Kiwix hits actually relate to the user's question."""
        if not hits or not ollama_url or not model:
            return hits[:5]

        lines: list[str] = []
        for idx, hit in enumerate(hits, start=1):
            title = str(hit.get("title") or "").strip()
            snippet = re.sub(r"\s+", " ", str(hit.get("snippet") or "")).strip()
            if len(snippet) > 220:
                snippet = snippet[:217].rstrip() + "..."
            entry = f"{idx}. {title}"
            if snippet:
                entry += f" — {snippet}"
            lines.append(entry)

        judge_prompt = (
            "You filter encyclopedia search results for relevance to a user's question.\n"
            "Given the user's question and a numbered list of candidate articles (title and snippet):\n"
            "- Select ONLY the articles that directly help answer or explain the user's question.\n"
            "- Drop articles that are unrelated, off-topic, or only share a coincidental word.\n"
            "- Output ONLY the relevant item numbers separated by commas (for example: 1, 3).\n"
            "- If NONE of the articles are relevant, output only: NONE\n"
            "- Do NOT include explanations, titles, or extra text."
        )
        base_body: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": judge_prompt},
                {
                    "role": "user",
                    "content": f"Question: {user_query}\n\nCandidates:\n" + "\n".join(lines),
                },
            ],
            "stream": False,
            "options": {"temperature": 0, "num_predict": 40},
        }

        def _call(include_think: bool) -> dict[str, Any]:
            body = dict(base_body)
            if include_think:
                body["think"] = False
            req = urllib.request.Request(
                f"{ollama_url}/api/chat",
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30.0) as resp:
                return json.loads(resp.read().decode("utf-8", errors="ignore"))

        try:
            try:
                data = _call(include_think=True)
            except urllib.error.HTTPError as exc:
                try:
                    err_body = exc.read().decode("utf-8", errors="ignore")
                finally:
                    exc.close()
                if exc.code == 400 and "think" in err_body.lower():
                    data = _call(include_think=False)
                else:
                    return hits[:3]
        except Exception:
            return hits[:3]

        raw = ((data.get("message") or {}).get("content") or "").strip()
        raw = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE).strip()
        if not raw:
            return hits[:3]
        if raw.upper().strip(" .!`\"'") == "NONE":
            return []

        selected: list[dict[str, Any]] = []
        seen_idx: set[int] = set()
        for tok in re.findall(r"\b(\d+)\b", raw):
            num = int(tok)
            if 1 <= num <= len(hits) and num not in seen_idx:
                seen_idx.add(num)
                selected.append(hits[num - 1])
                if len(selected) >= 5:
                    break

        return selected if selected else hits[:3]

    def _search_zim_for_ai(
        self,
        query: str,
        override_zim: str | None = None,
        queries: list[str] | None = None,
        ollama_url: str = "",
        model: str = "",
        status_cb: Any = None,
    ) -> tuple[list[dict[str, Any]], str, str]:
        """Search the single configured (or per-chat selected) Kiwix archive for AI Mode grounding."""
        self._maybe_refresh_kiwix_catalog()
        with self.lock:
            target_zim = (
                override_zim.strip()
                if override_zim is not None
                else self.config.get("ollama_search_zim", "").strip()
            )
            sources = [dict(s) for s in self.config.get("sources", []) if s.get("type") == "zim"]

        if not target_zim:
            return ([], "", "No Kiwix archive selected for AI Web Search in Settings.")

        src = next((s for s in sources if s.get("filename") == target_zim or s.get("id") == target_zim), None)
        if not src:
            return ([], "", f"Selected archive ({target_zim}) was not found.")

        fname = src.get("filename", "")
        book = self.kiwix_books.get(fname)
        if not book:
            return ([], "", f"{src.get('name') or fname} is not loaded in Kiwix right now. Enable it in Settings.")

        label = book.get("title") or src.get("name") or friendly_zim_name(fname)
        search_terms = [q.strip() for q in (queries if queries is not None else [query]) if q and q.strip()][:5]
        if not search_terms:
            return ([], label, "")

        max_candidates = 6
        search_errors: list[str] = []
        if len(search_terms) == 1:
            per_query_hits = [self._search_single_zim(src, search_terms[0], 0, search_errors)[:5]]
        else:
            def _run_one(term: str) -> tuple[list[dict[str, Any]], list[str]]:
                errs: list[str] = []
                res = self._search_single_zim(src, term, 0, errs)[:5]
                return res, errs

            per_query_hits = []
            with concurrent.futures.ThreadPoolExecutor(max_workers=len(search_terms)) as pool:
                for res, errs in pool.map(_run_one, search_terms):
                    per_query_hits.append(res)
                    search_errors.extend(errs)
        hits: list[dict[str, Any]] = []
        seen_urls: set[str] = set()
        # Interleave hits across queries so multiple topics are represented fairly
        for rank in range(5):
            for group in per_query_hits:
                if rank >= len(group):
                    continue
                h = group[rank]
                u = h.get("url", "")
                if not u or u in seen_urls:
                    continue
                seen_urls.add(u)
                hits.append(h)
                if len(hits) >= max_candidates:
                    break
            if len(hits) >= max_candidates:
                break

        if not hits:
            if search_errors:
                return ([], label, search_errors[0])
            return ([], label, "")

        if ollama_url and model:
            if status_cb:
                status_cb(f"Checking {len(hits)} candidate source{'s' if len(hits) != 1 else ''} for relevance...")
            hits = self._judge_ollama_search_hits(ollama_url, model, query, hits)
            if not hits:
                return ([], label, "")

        # Fetch plain-text excerpts for all approved hits in parallel
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(len(hits), 5)) as pool:
            futs = [pool.submit(self._fetch_article_excerpt, h["url"], 1800) for h in hits]
            excerpts = []
            for fut in futs:
                try:
                    excerpts.append(fut.result())
                except Exception:
                    excerpts.append("")

        enriched: list[dict[str, Any]] = []
        for idx, hit in enumerate(hits):
            excerpt = excerpts[idx] if idx < len(excerpts) else ""
            enriched.append(
                {
                    "index": idx + 1,
                    "title": hit["title"],
                    "url": hit["url"],
                    "snippet": hit["snippet"],
                    "source_name": label,
                    "display_path": fname,
                    "excerpt": excerpt or hit["snippet"],
                }
            )
        return (enriched, label, "")


APP = DuckSearchApp()
atexit.register(APP._stop_kiwix)


class DuckRequestHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep console output quiet except for errors
        pass

    def _send_json(self, data: Any, status: int = 200) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        try:
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _serve_file(self, base_dir: Path, rel_path: str, sandbox: bool = False) -> None:
        try:
            base_resolved = base_dir.resolve()
            target = (base_dir / rel_path).resolve()
        except (ValueError, OSError):
            self.send_error(400, "Bad Request")
            return
        try:
            target.relative_to(base_resolved)
        except ValueError:
            self.send_error(403, "Forbidden")
            return
        try:
            if target.is_dir():
                index = (target / "index.html").resolve()
                try:
                    index.relative_to(base_resolved)
                except ValueError:
                    self.send_error(403, "Forbidden")
                    return
                if index.is_file():
                    parsed_req = urllib.parse.urlparse(self.path)
                    if not parsed_req.path.endswith("/"):
                        redirect_to = parsed_req.path + "/"
                        if parsed_req.query:
                            redirect_to += "?" + parsed_req.query
                        self.send_response(301)
                        self.send_header("Location", redirect_to)
                        self.end_headers()
                        return
                    target = index
                else:
                    self.send_error(404, "Not found")
                    return
            if not target.is_file():
                self.send_error(404, "Not found")
                return
            data = target.read_bytes()
        except OSError:
            self.send_error(404, "Not found")
            return

        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("X-Content-Type-Options", "nosniff")
        if sandbox:
            self.send_header("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-popups")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _serve_media_range(
        self,
        base_dir: Path,
        rel_path: str,
        allowed_exts: set[str] | None = None,
        sandbox_exts: set[str] | None = None,
    ) -> None:
        try:
            base_resolved = base_dir.resolve()
            target = (base_dir / rel_path).resolve()
        except (ValueError, OSError):
            self.send_error(400, "Bad Request")
            return
        try:
            target.relative_to(base_resolved)
        except ValueError:
            self.send_error(403, "Forbidden")
            return
        ext_low = target.suffix.lower()
        if allowed_exts is not None and ext_low not in allowed_exts:
            self.send_error(403, "Forbidden")
            return
        try:
            if not target.is_file():
                self.send_error(404, "Not found")
                return
            file_size = target.stat().st_size
        except OSError:
            self.send_error(404, "Not found")
            return
        ctype, _ = mimetypes.guess_type(str(target))
        if not ctype:
            ctype = "application/octet-stream"

        range_header = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status = 200

        if range_header and range_header.startswith("bytes=") and file_size > 0:
            range_spec = range_header[len("bytes=") :].split(",", 1)[0].strip()
            if "-" in range_spec:
                start_s, end_s = range_spec.split("-", 1)
                try:
                    if start_s == "":
                        suffix_len = int(end_s)
                        start = max(0, file_size - suffix_len)
                        end = file_size - 1
                    else:
                        start = int(start_s)
                        end = int(end_s) if end_s else file_size - 1
                except ValueError:
                    self.send_error(416, "Range Not Satisfiable")
                    return
                if start >= file_size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.end_headers()
                    return
                end = min(end, file_size - 1)
                status = 206

        length = max(0, end - start + 1) if file_size > 0 else 0
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("X-Content-Type-Options", "nosniff")
        if sandbox_exts and ext_low in sandbox_exts:
            self.send_header("Content-Security-Policy", "sandbox allow-scripts allow-forms")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.end_headers()

        if length == 0:
            return
        remaining = length
        try:
            with target.open("rb") as fh:
                fh.seek(start)
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/" or path == "/index.html":
            self._serve_file(STATIC_DIR, "index.html")
            return
        if path == "/ducktube" or path == "/ducktube/":
            self._serve_file(STATIC_DIR, "ducktube.html")
            return
        if path == "/littlereads" or path == "/littlereads/":
            self._serve_file(STATIC_DIR, "littlereads.html")
            return
        if path.startswith("/reads/"):
            rel = urllib.parse.unquote(path[len("/reads/") :])
            reads_dir = APP.ensure_reads_dir()
            self._serve_media_range(
                reads_dir,
                rel,
                sandbox_exts={".html", ".htm", ".svg", ".xhtml", ".xht", ".xml"},
            )
            return
        if path == "/api/littlereads":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.discover_reads(q))
            return
        if path == "/duckaudios" or path == "/duckaudios/":
            self._serve_file(STATIC_DIR, "duckaudios.html")
            return
        if path.startswith("/audio/"):
            rel = urllib.parse.unquote(path[len("/audio/") :])
            audio_dir = APP.ensure_audio_dir()
            self._serve_media_range(
                audio_dir,
                rel,
                allowed_exts=AUDIO_EXTS | THUMB_EXTS,
            )
            return
        if path == "/api/duckaudios":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.discover_audio(q))
            return
        if path == "/maps" or path == "/maps/":
            self._serve_file(STATIC_DIR, "duckmaps.html")
            return
        if path == "/api/maps":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.discover_maps(q))
            return
        if path == "/api/maps/pins":
            self._send_json({"pins": APP.load_map_pins()})
            return
        if path.startswith("/api/maps/tile/"):
            rest = path[len("/api/maps/tile/") :]
            parts = rest.split("/")
            if len(parts) != 4:
                self.send_error(404, "Invalid tile path")
                return
            map_id = urllib.parse.unquote(parts[0])
            try:
                z = int(parts[1])
                x = int(parts[2])
                y_str = parts[3].split(".", 1)[0]
                y = int(y_str)
            except ValueError:
                self.send_error(400, "Invalid tile coordinates")
                return
            tile = APP.get_map_tile(map_id, z, x, y)
            if tile is None:
                self.send_response(204)
                self.send_header("Cache-Control", "public, max-age=300")
                self.end_headers()
                return
            data, ctype = tile
            try:
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                if data.startswith(b"\x1f\x8b"):
                    self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self.end_headers()
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            return
        if path.startswith("/media/"):
            rel = urllib.parse.unquote(path[len("/media/") :])
            parts = rel.split("/", 1)
            if len(parts) != 2:
                self.send_error(404, "Not found")
                return
            bucket, filename = parts
            vids_dir = APP.ensure_vids_dirs()
            media_exts = VIDEO_EXTS | THUMB_EXTS
            if bucket == "_root":
                self._serve_media_range(vids_dir, filename, allowed_exts=media_exts)
                return
            folder_map = APP.get_ducktube_folder_map()
            if bucket in folder_map:
                self._serve_media_range(folder_map[bucket], filename, allowed_exts=media_exts)
                return
            if bucket in DUCKTUBE_RESOLUTIONS:
                self._serve_media_range(vids_dir / bucket, filename, allowed_exts=media_exts)
                return
            self.send_error(404, "Not found")
            return
        if path in (
            "/api/rescan", "/api/storage", "/api/libreoffice/status",
            "/api/config", "/api/history", "/api/bookmarks",
            "/api/profiles", "/api/apps/engagement", "/api/mail",
            "/api/maps/pins", "/api/advisor/specs", "/api/ollama/models",
        ) and self._is_blocked_html_referer():
            self._send_json({"error": "Forbidden from this origin."}, status=403)
            return
        if path in ("/api/history", "/api/bookmarks", "/api/mail", "/api/rescan") and APP.is_profile_locked():
            self._send_json({"error": "Profile is locked. Unlock your profile or continue as Guest.", "locked": True}, status=423)
            return
        if path == "/api/ducktube":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.discover_videos(q))
            return
        if path == "/api/rescan":
            self._send_json(APP.rescan_library())
            return
        if path == "/api/lucky":
            self._send_json(APP.pick_lucky_item())
            return
        if path == "/api/storage":
            self._send_json(APP.get_storage_breakdown())
            return
        if path == "/api/libreoffice/status":
            self._send_json(APP.get_libreoffice_status())
            return
        if path == "/api/translator/status":
            self._send_json(APP.get_translator_status())
            return
        if path == "/api/translator/registry.json":
            self._send_json(APP.get_translator_registry())
            return
        if path.startswith("/translator-assets/"):
            rel = urllib.parse.unquote(path[len("/translator-assets/") :])
            tdir = APP.get_translator_dir(create=False)
            self._serve_file(tdir, rel)
            return
        if path.startswith("/static/"):
            rel = urllib.parse.unquote(path[len("/static/") :])
            self._serve_file(STATIC_DIR, rel)
            return
        if path.startswith("/wallpapers/"):
            rel = urllib.parse.unquote(path[len("/wallpapers/") :])
            self._serve_file(WALLPAPERS_DIR, rel)
            return
        if path.startswith("/profile-avatars/"):
            rel = urllib.parse.unquote(path[len("/profile-avatars/") :])
            self._serve_file(PROFILE_AVATARS_DIR, rel)
            return
        if path.startswith("/html/"):
            rel = urllib.parse.unquote(path[len("/html/") :])
            html_dir = resolve_dir(APP.config["html_dir"])
            self._serve_file(html_dir, rel, sandbox=True)
            return
        if path == "/api/health":
            self._send_json({"app": "offline-mallards", "ok": True})
            return
        if path == "/api/config":
            APP.sync_sources()
            APP.ensure_kiwix_synced_async()
            self._send_json(APP.get_public_state())
            return
        if path == "/api/advisor/state":
            self._send_json(APP.get_advisor_state())
            return
        if path == "/api/advisor/specs":
            self._send_json(APP.get_advisor_specs())
            return
        if path == "/api/autocorrect":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.autocorrect(q))
            return
        if path == "/api/search":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            self._send_json(APP.search(q))
            return
        if path == "/api/history":
            qs = urllib.parse.parse_qs(parsed.query)
            q = qs.get("q", [""])[0]
            try:
                limit = int(qs.get("limit", ["20"])[0])
            except ValueError:
                limit = 20
            self._send_json(APP.get_search_history(q, limit))
            return
        if path == "/api/bookmarks":
            self._send_json(APP.get_bookmarks())
            return
        if path == "/api/profiles":
            self._send_json(APP.get_profiles_state())
            return
        if path == "/api/apps/engagement":
            qs = urllib.parse.parse_qs(parsed.query)
            app_name = qs.get("app", [""])[0]
            try:
                self._send_json(APP.get_app_engagement(app_name))
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
            return
        if path == "/api/mail":
            self._send_json(APP.get_duckmail())
            return
        if path == "/api/resolve":
            qs = urllib.parse.parse_qs(parsed.query)
            raw = qs.get("input", [""])[0]
            self._send_json(APP.resolve_shortcut(raw))
            return
        if path == "/api/browse":
            state = APP.get_public_state()
            self._send_json(
                {
                    "html_apps": state["html_apps"],
                    "zims": [s for s in state["sources"] if s.get("type") == "zim"],
                    "stats": state["stats"],
                }
            )
            return
        if path == "/api/ollama/models":
            qs = urllib.parse.parse_qs(parsed.query)
            override_url = qs.get("url", [None])[0]
            if override_url and self._is_blocked_html_referer():
                self._send_json({"error": "Forbidden from this origin."}, status=403)
                return
            self._send_json(APP.get_ollama_models(override_url))
            return

        self.send_error(404, "Not found")

    def _read_content_length(self, max_bytes: int | None = None) -> int | None:
        raw_len = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_len)
        except (TypeError, ValueError):
            self._send_json({"error": "Invalid Content-Length header."}, status=400)
            return None
        if length < 0:
            self._send_json({"error": "Invalid Content-Length header."}, status=400)
            return None
        if max_bytes is not None and length > max_bytes:
            self._send_json({"error": "Request body is too large."}, status=413)
            return None
        return length

    def _is_blocked_html_referer(self) -> bool:
        sec_fetch_site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if sec_fetch_site and sec_fetch_site not in ("same-origin", "none"):
            return True

        host_hdr = (self.headers.get("Host") or "").strip().lower()
        origin = (self.headers.get("Origin") or "").strip()
        if origin:
            try:
                parsed_origin = urllib.parse.urlparse(origin)
                origin_netloc = parsed_origin.netloc.lower()
                if parsed_origin.scheme not in ("http", "https") or not origin_netloc:
                    return True
                if host_hdr and origin_netloc != host_hdr:
                    return True
            except Exception:
                return True

        referer = (self.headers.get("Referer") or "").strip()
        if not referer:
            # Allow same-origin / direct-navigation requests when a privacy browser strips Referer
            if sec_fetch_site in ("same-origin", "none"):
                return False
            return bool(self.headers.get("Sec-Fetch-Mode"))
        try:
            parsed_ref = urllib.parse.urlparse(referer)
            ref_netloc = parsed_ref.netloc.lower()
            if parsed_ref.scheme not in ("http", "https") or not ref_netloc:
                return True
            if host_hdr and ref_netloc != host_hdr:
                return True
            ref_path = parsed_ref.path
        except Exception:
            return True
        return ref_path.startswith(("/html/", "/reads/", "/audio/", "/media/", "/wallpapers/", "/profile-avatars/"))

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in (
            "/api/config", "/api/wallpaper", "/api/ai/chat", "/api/pick-folder", "/api/maps/pins",
            "/api/autocorrect/ignore", "/api/advisor/update", "/api/advisor/recommend", "/api/advisor/benchmark",
            "/api/translator/download", "/api/translator/delete", "/api/libreoffice/launch",
            "/api/history", "/api/history/delete", "/api/history/clear",
            "/api/bookmarks/toggle", "/api/bookmarks/update", "/api/bookmarks/delete",
            "/api/profiles/create", "/api/profiles/unlock", "/api/profiles/lock", "/api/profiles/guest",
            "/api/profiles/update", "/api/profiles/avatar", "/api/profiles/app-login",
            "/api/apps/engagement", "/api/mail/send", "/api/mail/read", "/api/mail/delete",
        ) and self._is_blocked_html_referer():
            self._send_json({"error": "Forbidden from this origin."}, status=403)
            return

        if parsed.path not in (
            "/api/profiles/unlock", "/api/profiles/lock", "/api/profiles/guest", "/api/profiles/create", "/api/profiles/app-login",
        ) and APP.is_profile_locked():
            self._send_json({"error": "Profile is locked. Unlock your profile or continue as Guest.", "locked": True}, status=423)
            return

        if parsed.path in (
            "/api/profiles/create", "/api/profiles/unlock", "/api/profiles/lock", "/api/profiles/guest",
            "/api/profiles/update", "/api/profiles/avatar", "/api/profiles/app-login",
            "/api/apps/engagement", "/api/mail/send", "/api/mail/read", "/api/mail/delete",
        ):
            max_len = 4 * 1024 * 1024 if parsed.path == "/api/profiles/avatar" else MAX_JSON_BODY_BYTES
            length = self._read_content_length(max_len)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                payload = {}
            try:
                if parsed.path == "/api/profiles/create":
                    self._send_json(APP.create_profile(payload))
                elif parsed.path == "/api/profiles/unlock":
                    self._send_json(APP.unlock_profile(payload))
                elif parsed.path == "/api/profiles/lock":
                    self._send_json(APP.lock_profile())
                elif parsed.path == "/api/profiles/guest":
                    self._send_json(APP.switch_to_guest())
                elif parsed.path == "/api/profiles/update":
                    self._send_json(APP.update_profile(payload))
                elif parsed.path == "/api/profiles/avatar":
                    self._send_json(APP.save_profile_avatar_data_url(str(payload.get("data_url") or "")))
                elif parsed.path == "/api/profiles/app-login":
                    self._send_json(APP.app_login(payload))
                elif parsed.path == "/api/apps/engagement":
                    self._send_json(APP.toggle_app_engagement(payload))
                elif parsed.path == "/api/mail/send":
                    self._send_json(APP.send_duckmail(payload))
                elif parsed.path == "/api/mail/read":
                    self._send_json(APP.mark_duckmail_read(str(payload.get("id") or "")))
                elif parsed.path == "/api/mail/delete":
                    self._send_json(APP.delete_duckmail(str(payload.get("id") or "")))
            except ValueError as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=400)
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=500)
            return

        if parsed.path == "/api/libreoffice/launch":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                payload = {}
            mode = str(payload.get("mode") or "writer").strip() if isinstance(payload, dict) else "writer"
            res = APP.launch_libreoffice(mode)
            err_status = 404 if res.get("not_installed") else 500
            self._send_json(res, status=200 if res.get("ok") else err_status)
            return

        if parsed.path == "/api/translator/download":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            lang = str(payload.get("lang") or "").strip() if isinstance(payload, dict) else ""
            if not lang:
                self._send_json({"error": "Missing 'lang' parameter"}, status=400)
                return
            try:
                self._send_json(APP.download_translator_pack(lang))
            except ValueError as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=400)
            except Exception as exc:
                self._send_json({"ok": False, "error": f"Download failed: {exc}"}, status=500)
            return

        if parsed.path == "/api/translator/delete":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            lang = str(payload.get("lang") or "").strip() if isinstance(payload, dict) else ""
            if not lang:
                self._send_json({"error": "Missing 'lang' parameter"}, status=400)
                return
            try:
                self._send_json(APP.delete_translator_pack(lang))
            except ValueError as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=400)
            except Exception as exc:
                self._send_json({"ok": False, "error": f"Delete failed: {exc}"}, status=500)
            return

        if parsed.path == "/api/advisor/benchmark":
            try:
                self._send_json(APP.benchmark_ollama_models())
            except Exception as exc:
                self._send_json({"ok": False, "error": f"Benchmark failed: {exc}"}, status=500)
            return

        if parsed.path == "/api/advisor/update":
            self._send_json(APP.update_advisor_catalog())
            return

        if parsed.path == "/api/advisor/recommend":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                self._send_json({"error": "JSON body must be an object"}, status=400)
                return
            try:
                self._send_json(APP.recommend_setup(payload))
            except (ValueError, TypeError) as exc:
                self._send_json({"error": f"Invalid recommendation input: {exc}"}, status=400)
            except Exception as exc:
                self._send_json({"error": f"Could not generate recommendations: {exc}"}, status=500)
            return

        if parsed.path == "/api/autocorrect/ignore":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            words = payload.get("words") if isinstance(payload, dict) else None
            if not isinstance(words, list):
                self._send_json({"error": "'words' must be a list of strings"}, status=400)
                return
            try:
                res = APP.ignore_autocorrect_words(words)
            except Exception as exc:
                self._send_json({"error": f"Could not save ignored words: {exc}"}, status=500)
                return
            self._send_json(res)
            return

        if parsed.path == "/api/config":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                self._send_json({"error": "JSON body must be an object"}, status=400)
                return
            try:
                state = APP.update_config(payload)
            except (ValueError, OSError) as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            self._send_json(state)
            return

        if parsed.path == "/api/history":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            q = str(payload.get("query") or "").strip() if isinstance(payload, dict) else ""
            if q:
                APP.record_search_history(q)
            self._send_json(APP.get_search_history())
            return

        if parsed.path == "/api/history/delete":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            q = str(payload.get("query") or "").strip() if isinstance(payload, dict) else ""
            self._send_json(APP.delete_search_history_item(q))
            return

        if parsed.path == "/api/history/clear":
            self._send_json(APP.clear_search_history())
            return

        if parsed.path == "/api/bookmarks/toggle":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                self._send_json({"error": "JSON body must be an object"}, status=400)
                return
            try:
                res = APP.toggle_bookmark(
                    str(payload.get("url") or ""),
                    str(payload.get("title") or ""),
                    str(payload.get("icon") or "🌐"),
                )
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            self._send_json(res)
            return

        if parsed.path == "/api/bookmarks/update":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                self._send_json({"error": "JSON body must be an object"}, status=400)
                return
            try:
                res = APP.update_bookmark(
                    str(payload.get("id") or ""),
                    payload.get("title") if isinstance(payload.get("title"), str) else None,
                    payload.get("favorite") if "favorite" in payload else None,
                )
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            self._send_json(res)
            return

        if parsed.path == "/api/bookmarks/delete":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            bid = str(payload.get("id") or "") if isinstance(payload, dict) else ""
            self._send_json(APP.delete_bookmark(bid))
            return

        if parsed.path == "/api/wallpaper":
            length = self._read_content_length()
            if length is None:
                return
            if length <= 0:
                self._send_json({"error": "No image data received."}, status=400)
                return
            if length > MAX_WALLPAPER_BYTES:
                self._send_json({"error": "Image is too large (max 25 MB)."}, status=413)
                return
            raw_bytes = self.rfile.read(length)
            raw_name = self.headers.get("X-Filename", "wallpaper.png")
            filename = urllib.parse.unquote(raw_name)
            try:
                state = APP.set_home_wallpaper(filename, raw_bytes)
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            except OSError as exc:
                self._send_json({"error": f"Could not save wallpaper: {exc}"}, status=500)
                return
            self._send_json(state)
            return

        if parsed.path == "/api/pick-folder":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                payload = {}
            initial_dir = str(payload.get("initial_dir") or "").strip() if isinstance(payload, dict) else ""
            title = str(payload.get("title") or "Select Folder").strip() if isinstance(payload, dict) else "Select Folder"
            try:
                selected = pick_folder_dialog(initial_dir=initial_dir, title=title)
            except RuntimeError as exc:
                self._send_json({"error": str(exc)}, status=501)
                return
            except Exception as exc:
                self._send_json({"error": f"Could not open folder picker: {exc}"}, status=500)
                return
            if not selected:
                self._send_json({"path": "", "cancelled": True})
                return
            self._send_json({"path": str(Path(selected)), "cancelled": False})
            return

        if parsed.path == "/api/maps/pins":
            length = self._read_content_length(MAX_JSON_BODY_BYTES)
            if length is None:
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json({"error": "Invalid JSON"}, status=400)
                return
            if not isinstance(payload, dict):
                self._send_json({"error": "JSON body must be an object"}, status=400)
                return
            try:
                pin = APP.upsert_map_pin(payload)
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            except OSError as exc:
                self._send_json({"error": f"Could not save map pin: {exc}"}, status=500)
                return
            self._send_json({"pin": pin, "pins": APP.load_map_pins()})
            return

        if parsed.path == "/api/ai/chat":
            self._handle_ai_chat()
            return

        self.send_error(404, "Not found")

    def _emit_ndjson(self, obj: dict[str, Any]) -> bool:
        try:
            line = (json.dumps(obj) + "\n").encode("utf-8")
            self.wfile.write(line)
            self.wfile.flush()
            return True
        except (BrokenPipeError, ConnectionResetError, OSError):
            return False

    def _handle_ai_chat(self) -> None:
        length = self._read_content_length(MAX_JSON_BODY_BYTES)
        if length is None:
            return
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json({"error": "Invalid JSON"}, status=400)
            return
        if not isinstance(payload, dict):
            self._send_json({"error": "JSON body must be an object"}, status=400)
            return

        if not APP.config.get("ollama_enabled", False):
            self._send_json({"error": "Ollama AI Mode is disabled in Settings."}, status=400)
            return

        raw_model = payload.get("model")
        if raw_model is not None and not isinstance(raw_model, str):
            self._send_json({"error": "Model must be a string."}, status=400)
            return
        model = (raw_model or str(APP.config.get("ollama_model") or "")).strip()
        if not model:
            self._send_json({"error": "No Ollama model selected. Choose a default model in Settings."}, status=400)
            return

        raw_messages = payload.get("messages")
        if not isinstance(raw_messages, list) or not raw_messages:
            self._send_json({"error": "Messages list is required."}, status=400)
            return

        messages: list[dict[str, str]] = []
        for m in raw_messages:
            if isinstance(m, dict) and m.get("role") in ("user", "assistant", "system") and isinstance(m.get("content"), str):
                messages.append({"role": m["role"], "content": m["content"]})
        if not messages:
            self._send_json({"error": "No valid messages provided."}, status=400)
            return

        use_thinking = bool(payload.get("thinking", True))
        use_web_search = bool(payload.get("web_search", True))
        if "search_zim" in payload and isinstance(payload["search_zim"], str):
            override_zim: str | None = payload["search_zim"].strip()
        else:
            override_zim = None
        effective_zim = (
            override_zim
            if override_zim is not None
            else str(APP.config.get("ollama_search_zim", "") or "").strip()
        )
        math_mode = APP.config.get("ollama_math_mode", "latex")
        if math_mode not in ("latex", "unicode"):
            math_mode = "latex"
        ollama_url = (APP.config.get("ollama_url") or DEFAULT_OLLAMA_URL).strip().rstrip("/")
        if not ollama_url.startswith(("http://", "https://")):
            self._send_json({"error": "Ollama URL must start with http:// or https://"}, status=400)
            return

        if math_mode == "unicode":
            math_instruction = (
                "When writing math, use clean, readable Unicode characters (for example: ∫, ∑, √, π, →, ≤, ≥, ×, ÷, x², eˣ). "
                "Do NOT use raw LaTeX syntax such as \\int, \\frac, \\[, \\], \\(, \\), or $$."
            )
        else:
            math_instruction = (
                "When writing math, format equations using standard LaTeX delimiters: "
                "\\(...\\) for inline math and \\[...\\] for display equations."
            )

        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        grounding_block = ""
        if use_web_search:
            last_user = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "").strip()
            if not effective_zim:
                if override_zim == "":
                    self._emit_ndjson({"type": "status", "text": "Answering directly (no Kiwix source selected)..."})
                else:
                    self._emit_ndjson({"type": "warning", "text": "No Kiwix archive selected for AI Web Search in Settings."})
            elif last_user:
                self._emit_ndjson({"type": "status", "text": "Planning search queries..."})
                planned_queries = APP._plan_ollama_search_queries(ollama_url, model, last_user)
                if not planned_queries:
                    self._emit_ndjson({"type": "status", "text": "Answering directly (no lookup needed)..."})
                else:
                    shown = ", ".join(planned_queries[:3])
                    suffix = "..." if len(planned_queries) > 3 else ""
                    self._emit_ndjson({"type": "status", "text": f"Searching offline Kiwix for: {shown}{suffix}"})
                    sources, label, warn_msg = APP._search_zim_for_ai(
                        last_user,
                        override_zim=override_zim,
                        queries=planned_queries,
                        ollama_url=ollama_url,
                        model=model,
                        status_cb=lambda msg: self._emit_ndjson({"type": "status", "text": msg}),
                    )
                    if warn_msg:
                        self._emit_ndjson({"type": "warning", "text": warn_msg})
                    elif sources:
                        public_sources = [
                            {
                                "index": s["index"],
                                "title": s["title"],
                                "url": s["url"],
                                "snippet": s["snippet"],
                                "source_name": s["source_name"],
                                "display_path": s["display_path"],
                            }
                            for s in sources
                        ]
                        self._emit_ndjson({"type": "sources", "sources": public_sources, "archive_name": label})
                        context_blocks = []
                        for s in sources:
                            context_blocks.append(f"[{s['index']}] {s['title']} ({s['source_name']})\n{s['excerpt']}")
                        grounding_block = (
                            f"Use the following relevant search results from the local Kiwix archive \"{label}\" to ground your answer. "
                            f"Cite only the sources you actually use inline with [1], [2], etc. If the sources do not fully answer the question, say so clearly and supplement carefully.\n\n"
                            + "\n\n---\n\n".join(context_blocks)
                        )
                    else:
                        self._emit_ndjson({"type": "status", "text": f"No relevant pages in {label}; answering directly..."})

        system_parts = ["You are Offline Mallards AI, a helpful offline assistant.", math_instruction]
        if grounding_block:
            system_parts.append(grounding_block)
        messages = [{"role": "system", "content": "\n\n".join(system_parts)}, *messages]

        self._emit_ndjson({"type": "status", "text": "Thinking..." if use_thinking else "Generating..."})

        def _open_ollama(include_think: bool) -> Any:
            body_obj: dict[str, Any] = {
                "model": model,
                "messages": messages,
                "stream": True,
            }
            if include_think:
                body_obj["think"] = use_thinking
            req = urllib.request.Request(
                f"{ollama_url}/api/chat",
                data=json.dumps(body_obj).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            return urllib.request.urlopen(req, timeout=180.0)

        def _parse_http_err(exc: urllib.error.HTTPError) -> str:
            try:
                err_body = exc.read().decode("utf-8", errors="ignore")
            finally:
                exc.close()
            try:
                parsed_err = json.loads(err_body).get("error", err_body)
            except Exception:
                parsed_err = err_body or f"Ollama HTTP {exc.code}"
            return str(parsed_err)

        resp = None
        try:
            try:
                resp = _open_ollama(include_think=True)
            except urllib.error.HTTPError as exc:
                try:
                    err_body = exc.read().decode("utf-8", errors="ignore")
                finally:
                    exc.close()
                if exc.code == 400 and "think" in err_body.lower():
                    try:
                        resp = _open_ollama(include_think=False)
                    except urllib.error.HTTPError as retry_exc:
                        self._emit_ndjson({"type": "error", "error": _parse_http_err(retry_exc)})
                        return
                    except Exception as retry_exc:
                        self._emit_ndjson({"type": "error", "error": f"Could not connect to Ollama at {ollama_url}: {retry_exc}"})
                        return
                else:
                    try:
                        parsed_err = json.loads(err_body).get("error", err_body)
                    except Exception:
                        parsed_err = err_body or f"Ollama HTTP {exc.code}"
                    self._emit_ndjson({"type": "error", "error": parsed_err})
                    return
            except Exception as exc:
                self._emit_ndjson({"type": "error", "error": f"Could not connect to Ollama at {ollama_url}: {exc}"})
                return

            with resp:
                for raw_line in resp:
                    if not raw_line:
                        continue
                    line = raw_line.decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                    except Exception:
                        continue
                    if chunk.get("error"):
                        self._emit_ndjson({"type": "error", "error": str(chunk["error"])})
                        return
                    msg = chunk.get("message") or {}
                    thinking_delta = msg.get("thinking")
                    if thinking_delta:
                        if not self._emit_ndjson({"type": "thinking", "delta": thinking_delta}):
                            return
                    content_delta = msg.get("content")
                    if content_delta:
                        if not self._emit_ndjson({"type": "content", "delta": content_delta}):
                            return
                    if chunk.get("done"):
                        break

            self._emit_ndjson({"type": "done"})
        except Exception as exc:
            self._emit_ndjson({"type": "error", "error": f"Stream interrupted: {exc}"})

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if APP.is_profile_locked():
            self._send_json({"error": "Profile is locked. Unlock your profile or continue as Guest.", "locked": True}, status=423)
            return
        if parsed.path == "/api/wallpaper":
            if self._is_blocked_html_referer():
                self._send_json({"error": "Forbidden from local HTML app."}, status=403)
                return
            state = APP.clear_home_wallpaper()
            self._send_json(state)
            return

        if parsed.path.startswith("/api/maps/pins/"):
            if self._is_blocked_html_referer():
                self._send_json({"error": "Forbidden from local HTML app."}, status=403)
                return
            pin_id = urllib.parse.unquote(parsed.path[len("/api/maps/pins/") :])
            if not pin_id:
                self._send_json({"error": "Pin ID is required."}, status=400)
                return
            try:
                deleted = APP.delete_map_pin(pin_id)
            except OSError as exc:
                self._send_json({"error": f"Could not delete map pin: {exc}"}, status=500)
                return
            if not deleted:
                self._send_json({"error": "Pin not found."}, status=404)
                return
            self._send_json({"deleted": True, "pins": APP.load_map_pins()})
            return

        self.send_error(404, "Not found")


class DuckHTTPServer(ThreadingHTTPServer):
    # On Windows, SO_REUSEADDR allows binding on top of another process listening on the same port.
    allow_reuse_address = False
    daemon_threads = True

    def server_bind(self) -> None:
        if sys.platform == "win32" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            try:
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            except OSError:
                pass
        super().server_bind()


def is_offline_mallards_running(port: int, timeout: float = 0.5) -> bool:
    """Return True only if an Offline Mallards server responds on 127.0.0.1:port."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=timeout) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            return isinstance(data, dict) and data.get("app") == "offline-mallards"
    except Exception:
        return False


def is_port_accepting_connections(port: int, timeout: float = 0.2) -> bool:
    """Detect if any local service (IPv4 or IPv6 wildcard) is already listening on port."""
    for host in ("127.0.0.1", "::1"):
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def bind_duck_server(preferred_port: int, skip_ports: set[int] | None = None) -> tuple[DuckHTTPServer, int]:
    """Bind DuckHTTPServer to preferred_port, or fall back to the next free local port."""
    skip = set(skip_ports or ())
    candidates = ([preferred_port] if preferred_port not in skip else []) + [
        p for p in range(max(1024, preferred_port + 1), min(65535, preferred_port + 120))
        if p not in skip
    ]
    last_err: OSError | None = None
    for candidate in candidates:
        if is_port_accepting_connections(candidate):
            continue
        try:
            httpd = DuckHTTPServer(("127.0.0.1", candidate), DuckRequestHandler)
            return httpd, candidate
        except OSError as exc:
            last_err = exc
            continue
    # Final fallback: let the OS choose an ephemeral port
    try:
        httpd = DuckHTTPServer(("127.0.0.1", 0), DuckRequestHandler)
        return httpd, int(httpd.server_address[1])
    except OSError as exc:
        raise last_err or exc


def main(open_browser: bool | None = None) -> None:
    try:
        preferred_port = int(APP.config.get("port", 8080))
        if not (1 <= preferred_port <= 65535):
            preferred_port = 8080
    except (TypeError, ValueError):
        preferred_port = 8080
    try:
        kiwix_port = int(APP.config.get("kiwix_port", 8081))
        if not (1 <= kiwix_port <= 65535):
            kiwix_port = 8081
    except (TypeError, ValueError):
        kiwix_port = 8081
    server, port = bind_duck_server(preferred_port, skip_ports={kiwix_port})
    url = f"http://127.0.0.1:{port}"
    threading.Thread(target=APP.start, daemon=True, name="kiwix-startup").start()
    if port != preferred_port:
        print(f"[info] Port {preferred_port} is in use by another app; using {port} instead.")
    print(f"Offline Mallards running at {url}")
    print(f"Data folder: {DATA_DIR}")

    should_open = open_browser if open_browser is not None else (IS_FROZEN or "--open-browser" in sys.argv)
    if should_open:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()

    def handle_sig(signum: int, frame: Any) -> None:
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_sig)
    signal.signal(signal.SIGTERM, handle_sig)

    try:
        server.serve_forever()
    finally:
        APP.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
