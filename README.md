# Offline Mallards

An offline, Google-style search engine that searches your **local HTML folders** and **Kiwix `.zim` archives** together—with a customizable **source hierarchy**, **per-file toggles**, and **grouped same-name results**.

## Features
- **Local HTML Apps (`html_files/`):** Drop multi-file HTML projects/games into subfolders. Underscores and hyphens become spaces (e.g., `duck_soccer/` shows up as **Duck Soccer** and matches searching `duck soccer`).
- **Kiwix `.zim` Search:** Automatically discovers `.zim` files in your configured Kiwix folder and runs a local `kiwix-serve` process behind the scenes.
- **Hierarchy & Deduplication:** Reorder sources from Settings (⚙️). When multiple sources have a result with the same name, only the highest-priority copy appears by default with an expandable toggle underneath (`Show other results with same name`, customizable!).
- **Browse Launcher:** Quickly open any local HTML app or Kiwix archive straight from Offline Mallards.
- **Light / Dark Mode:** Toggle anytime in Settings.
- **Zero Python dependencies:** Uses only Python's standard library plus `kiwix-serve`.

## Requirements
- Python 3.10+
- `kiwix-serve` (from `kiwix-tools`)

## Quick Start

### Linux / macOS
```bash
./duck.sh
```
Or run directly:
```bash
python3 server.py
```

### Windows
Double-click **`duck.bat`** (or run `python server.py` in Command Prompt / PowerShell).
Make sure **Python 3.10+** and **`kiwix-serve.exe`** (from `kiwix-tools` for Windows) are installed and added to your `PATH`.

Then open `http://127.0.0.1:8080` in your browser and click the ⚙️ gear icon to set your Kiwix folder, `html_files` folder, theme, and source hierarchy.

## Git & GitHub
Big files (`*.zim`, video folders, and your personal `config.json`) are already excluded in `.gitignore`.
To push to a new GitHub repo:
```bash
git add .
git commit -m "Initial commit: Offline Mallards"
git remote add origin https://github.com/<your-username>/offline-mallards.git
git branch -M main
git push -u origin main
```
