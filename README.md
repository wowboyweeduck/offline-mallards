# Offline Mallards

An offline, Google-style search engine and media hub that searches your **local HTML folders** and **Kiwix `.zim` archives** together—plus **DuckTube** for offline videos, optional **Ollama AI Mode**, customizable **home backgrounds**, **source hierarchy**, **per-file toggles**, and **grouped same-name results**.

## Features
- **Local HTML Apps (`html_files/`):** Drop multi-file HTML projects/games into subfolders. Underscores and hyphens become spaces (e.g., `duck_soccer/` shows up as **Duck Soccer** and matches searching `duck soccer`).
- **Kiwix `.zim` Search:** Automatically discovers `.zim` files in your configured Kiwix folder and runs a local `kiwix-serve` process behind the scenes.
- **Hierarchy & Deduplication:** Reorder sources from Settings (⚙️). When multiple sources have a result with the same name, only the highest-priority copy appears by default with an expandable toggle underneath (`Show other results with same name`, customizable!).
- **DuckTube (Offline Video Player):** Open via **`▶ DuckTube`**, `/ducktube`, or `ducktube.com`. Auto-creates `vids/360p/`, `vids/480p/`, and `vids/720p/` (configurable in Settings), tracks total and per-resolution **GB used**, streams with HTTP `206` byte-range seeking, supports matching thumbnails (`.jpg`, `.jpeg`, `.png`, `.webp`), and switches qualities seamlessly when filenames match across folders. Supported formats: `.mp4`, `.webm`, `.mkv`, `.mov`, `.m4v`, `.ogv`.
- **Ollama AI Mode (optional):** Enable in Settings (⚙️) to add a **`✨ AI Mode`** button to the search bar. Chat with local Ollama models with collapsible **Thinking**, offline **Web Search** grounded in a chosen Kiwix `.zim` archive (with an automatic typo-fixing query planner, clickable source cards, and inline `[1]` citations), **offline KaTeX math rendering** (switchable between rendered **LaTeX** and **Readable Unicode** under **Settings → AI Mode → Advanced mode**), and live in-chat toggles for **Thinking**, **Web Search**, **Kiwix source**, and **model**.
- **Custom Home Background:** Click **`Wallpaper`** in the bottom-right corner of the home screen to choose **Default**, **Color** (10 built-in colors or custom RGB `0–255`), or **Image** (stored locally in `wallpapers/`, max 25 MB, with a live **Backdrop dim** slider in Settings).
- **URL-Style Shortcuts:** Type `<folder>.com` (e.g., `duck_soccer.com`, `ducktube.com`) to jump straight in, or `<topic>.wiki` (e.g., `duck.wiki`) to open the **Wiki Picker**.
- **Browse Launcher:** Quickly open any local HTML app or Kiwix archive straight from Offline Mallards.
- **Light / Dark Mode:** Toggle anytime in Settings.
- **Zero Python dependencies:** Uses only Python's standard library plus `kiwix-serve`.

## Requirements
- Python 3.10+
- `kiwix-serve` (from `kiwix-tools`)
- [Ollama](https://ollama.com) (optional, only needed for AI Mode)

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
Big files (`*.zim`, `vids/`, `wallpapers/`, and your personal `config.json`) are already excluded in `.gitignore`.
To push to a new GitHub repo:
```bash
git add .
git commit -m "Initial commit: Offline Mallards"
git remote add origin https://github.com/<your-username>/offline-mallards.git
git branch -M main
git push -u origin main
```

## License
This project is licensed under the [GNU General Public License v3.0](LICENSE).
