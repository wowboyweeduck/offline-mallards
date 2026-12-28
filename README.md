# Offline Mallards

An offline, Google-style search engine and media hub that indexes local HTML folders and Kiwix `.zim` archives in one place, complete with local video playback (**DuckTube**), URL-style shortcuts, and optional **Ollama AI Mode**.

## Why I Built This

I wanted a single local interface to search my HTML apps and Kiwix `.zim` archives without juggling separate tools or tabs. Offline Mallards combines unified search, priority-based deduplication, URL-style shortcuts (`.com` / `.wiki`), and local video playback using only Python's standard library and `kiwix-serve`.

## Screenshots

<!-- Replace these paths after uploading your images to a screenshots/ folder, or drag and drop images directly into the GitHub editor -->
![Home Screen](screenshots/home.png)
![Search Results](screenshots/search.png)
![DuckTube](screenshots/ducktube.png)
![AI Mode](screenshots/ai-mode.png)

## Features

- **Unified Local Search (`html_files/` + Kiwix):** Drop multi-file HTML projects or games into subfolders under `html_files/` (underscores and hyphens become spaces, e.g., `duck_soccer/` becomes **Duck Soccer**). Offline Mallards also discovers `.zim` files in your configured Kiwix folder and manages a local `kiwix-serve` process automatically.
- **Source Hierarchy & Deduplication:** Reorder sources in Settings. When multiple sources contain a result with the same name, only the highest-priority copy is shown by default, with an expandable toggle underneath to view lower-priority matches.
- **DuckTube (Offline Video Player):** Accessible via `/ducktube`, the DuckTube button, or `ducktube.com`. Auto-creates `vids/360p/`, `vids/480p/`, and `vids/720p/` (configurable in Settings), tracks total and per-resolution storage in GB, streams with HTTP `206` byte-range seeking, supports matching thumbnails (`.jpg`, `.jpeg`, `.png`, `.webp`), and switches resolutions when filenames match across folders. Supported containers: `.mp4`, `.webm`, `.mkv`, `.mov`, `.m4v`, `.ogv` (actual playback depends on browser codec support).
- **URL-Style Shortcuts:** Type `<folder>.com` (e.g., `duck_soccer.com`, `ducktube.com`) to launch an app directly, or `<topic>.wiki` (e.g., `duck.wiki`) to open the Wiki Picker.
- **Ollama AI Mode (Optional):** Enable in Settings to add an **AI Mode** button to the search bar. Chat with local Ollama models featuring collapsible Thinking blocks, offline search grounded in a selected Kiwix `.zim` archive (with query planning, clickable source cards, and inline `[1]` citations), offline KaTeX math rendering (switchable between LaTeX and Readable Unicode under **Settings → AI Mode → Advanced mode**), and live in-chat toggles for Thinking, Web Search, Kiwix source, and model.
- **Browse Launcher:** Open any local HTML app or Kiwix archive directly from the home interface.
- **Customization:** Toggle between Light and Dark mode, and set a custom home background via **Wallpaper** (Default, 10 built-in colors, custom RGB `0–255`, or a local image in `wallpapers/` up to 25 MB with a live backdrop dim slider).
- **Minimal Dependencies:** Built using Python's standard library and `kiwix-serve`—no `pip` packages required.

## Requirements

- Python 3.10+
- `kiwix-serve` (from `kiwix-tools`)
- [Ollama](https://ollama.com) (optional, only required for AI Mode)

## Quick Start

```bash
git clone [https://github.com/wowboyweeduck/offline-mallards.git](https://github.com/wowboyweeduck/offline-mallards.git)
cd offline-mallards
