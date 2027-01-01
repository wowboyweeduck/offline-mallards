# Offline Mallards

An offline, Google-style search engine and media hub that indexes local HTML folders, Kiwix `.zim` archives, videos, audio, documents, and offline maps in one place, complete with local video playback (**DuckTube**), an offline audio player (**DuckAudios**), an offline reader (**Little Reads**), an offline map viewer (**DuckMaps**), customizable URL-style shortcuts, and optional **Ollama AI Mode**.
<img width="1679" height="914" alt="Screenshot 2026-12-29 001519" src="https://github.com/user-attachments/assets/54e2001c-4752-4bd5-97b3-ba7856bd0d80" />
> **Windows users:** Download **`OfflineMallards-Setup.exe`** from the [Releases page](https://github.com/wowboyweeduck/offline-mallards/releases) — no Python or `kiwix-serve` installation required!

## Still in development!

This app is still in active development! I have checked for bugs and fixed most of them but if there's any bugs please notify me by putting the bug in issues!

## Why I Built This

I once used kiwix and LOVED it and realized it looked like a search engine. So one day while looking at kiwix i realized what if i made something that acted like a real search engine but was offline. So with gemini to accelerate development i made offline mallards a search engine that lets you put custom domains so you can look up (website).com or (website).(your domain name) and then i realized i can put so much stuff into this for people that might be going somewhere offline or making a doomsday pc so i added integration with kiwix and ollama and added a video player, audio player and a book viewer.


## Features

- **Unified Local Search (`html_files/` + Kiwix + DuckTube + DuckAudios + Little Reads + DuckMaps):** Drop multi-file HTML projects or games into subfolders under `html_files/` (underscores and hyphens become spaces, e.g., `duck_soccer/` becomes **Duck Soccer**). Offline Mallards also discovers `.zim` files in your configured Kiwix folder (managing a local `kiwix-serve` process automatically), DuckTube videos in `vids/`, DuckAudios tracks in `audio/`, Little Reads files in `reads/`, and DuckMaps `.mbtiles` / tile folders / saved pins in `maps/`.
- **Source Hierarchy & Deduplication:** Reorder sources in Settings. When multiple sources contain a result with the same name, only the highest-priority copy is shown by default, with an expandable toggle underneath to view lower-priority matches.
- **DuckTube (Offline Video Player):** Accessible via `/ducktube`, the DuckTube button, or `ducktube.com`. Choose **Simple mode** (one folder—just drop videos in and watch) or **Advanced mode** (add custom resolution folders like `360p`, `480p`, `720p`, `1080p`, `4K`). Videos with the same filename across 2+ Advanced folders automatically get a **YouTube-style quality menu**! Tracks total and per-resolution storage in GB, streams with HTTP `206` byte-range seeking, and supports matching thumbnails (`.jpg`, `.jpeg`, `.png`, `.webp`). Supported containers: `.mp4`, `.webm`, `.mkv`, `.mov`, `.m4v`, `.ogv` (actual playback depends on browser codec support).
- **Native Folder Picker:** Every folder path in Settings includes a **Browse…** button—no manual path copy/pasting needed.
- **DuckAudios (Offline Audio Player):** Accessible via `/duckaudios`, the DuckAudios button, or `duckaudios.com`. Auto-creates `audio/` (configurable in Settings) and comes with 4 starter WAV tracks. Features a Now Playing deck with a live Web Audio equalizer visualizer, seek scrubber, volume/mute, playback speed (`0.75×`–`2×`), shuffle, repeat (Off / All / One), **All Tracks** and **Albums** views, format & album filters, storage bar, HTTP `206` byte-range seeking, and keyboard shortcuts. Subfolders become albums and matching images (or `cover.jpg`) act as artwork. Supported formats: `.mp3`, `.wav`, `.flac`, `.ogg`, `.opus`, `.m4a`, `.aac`, `.weba`, `.wma` (playback depends on browser codec support).
- **Little Reads (Offline Reader):** Accessible via `/littlereads`, the Little Reads button, or `littlereads.com`. Auto-creates `reads/` (configurable in Settings) and supports PDFs, Markdown (`.md`, `.markdown`), plain text/notes (`.txt`, `.log`, `.csv`, `.json`), sandboxed HTML documents, and images/comics (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`). Subfolders become shelves, matching images act as covers, and text/markdown include font size, line-wrap, and Paper/Sepia/Dark reading modes.
- **DuckMaps (Offline Map Viewer):** Accessible via `/maps`, the DuckMaps button, or `duckmaps.com`. Auto-creates `maps/` (configurable in Settings) and supports `.mbtiles` archives (both table and view schemas) and local `{z}/{x}/{y}` XYZ raster tile folders (`.png`, `.jpg`, `.webp`), with pan/zoom/pinch controls, coordinate lookup, and persistent custom map pins (`maps_pins.json`).
- **URL-Style Shortcuts:** Type `<folder>.com` (e.g., `duck_soccer.com`, `ducktube.com`, `duckaudios.com`, `littlereads.com`, `duckmaps.com`) to launch an app directly, `<video>.watch` (e.g., `funny-soccer-ducks.watch`) for a DuckTube video, `<track>.listen` (e.g., `duck_bounce.listen`) for a DuckAudios track, `<file>.read` (e.g., `my_book.read`) for a Little Reads file, `<map-or-pin>.map` (e.g., `world.map`) for DuckMaps, or `<topic>.wiki` (e.g., `duck.wiki`) to open the Wiki Picker. All six endings are customizable in **Settings → Custom Shortcut Extensions** (letters/numbers only, no spaces or duplicates). Note: `.watch`, `.listen`, `.read`, and `.map` require `-` or `_` instead of spaces, while normal search treats `-` and `_` as spaces.
- **Ollama AI Mode (Optional):** Enable in Settings to add an **AI Mode** button to the search bar. Chat with local Ollama models featuring collapsible Thinking blocks, offline search grounded in a selected Kiwix `.zim` archive (with query planning, a relevance judge that filters out unrelated results before fetching full article text for every kept source, clickable source cards, and inline `[1]` citations), offline KaTeX math rendering (switchable between LaTeX and Readable Unicode under **Settings → AI Mode → Advanced mode**), and live in-chat toggles for Thinking, Web Search, Kiwix source, and model.
- **Offline Autocorrect:** Automatically catches common typos and accidental number-row slips inside words while respecting your local HTML apps, Kiwix archives, and custom shortcuts. Includes a **"Search instead for…"** toggle and a **"Don't correct again"** checkbox to save custom words locally.
- **AI & Kiwix Setup Advisor:** Built into Settings with an optional **Scan My PC** hardware check (RAM, CPU cores, free disk, NVIDIA VRAM), personalized Ollama model recommendations, a real-life **Benchmark Installed Models** speed test (tokens/sec), and a **"Best Kiwix for N GB"** storage-budget planner (works fully offline with a starter catalog, or updates live when online).
- **Browse Launcher:** Open any local HTML app or Kiwix archive directly from the home interface.
- **Customization:** Toggle between Light and Dark mode, and set a custom home background via **Wallpaper** (Default, 10 built-in colors, custom RGB `0–255`, or a local image in `wallpapers/` up to 25 MB with a live backdrop dim slider).
- **Minimal Dependencies:** Built using Python's standard library and `kiwix-serve`—no `pip` packages required.

## Requirements

- **Windows Installer (`OfflineMallards-Setup.exe`):** Nothing! Python and `kiwix-serve` are bundled.
- **Running from source:** Python 3.10+ and `kiwix-serve` (from `kiwix-tools`)
- **Optional:** [Ollama](https://ollama.com) (only required for AI Mode)

## How to Use

### Easy Install (Windows Installer)
1. Download **`OfflineMallards-Setup.exe`** from the [Releases page](https://github.com/wowboyweeduck/offline-mallards/releases) and run it (no Python or `kiwix-serve` install required).
2. Launch **Offline Mallards** from the Start Menu or Desktop shortcut. It automatically opens in your browser and adds a system tray icon (**Open Offline Mallards**, **Open My Folder**, **Quit**).
3. Your personal library lives in `Documents\OfflineMallards\` (`html_files/`, `vids/`, `audio/`, `reads/`, `maps/`, `wallpapers/`, `config.json`), so updates never wipe your files.
4. Click the gear icon (**Settings**) and use **Browse…** to pick your Kiwix `.zim`, HTML, video, audio, reading, or maps folders.

### Building the Windows Installer (Developers)
```powershell
pip install pyinstaller pystray pillow
.\packaging\build_installer.ps1 -KiwixZip "C:\path\to\kiwix-tools_win-x86_64.zip"
```
Install [Inno Setup 6](https://jrsoftware.org/isinfo.php) so the script also compiles `dist\OfflineMallards-Setup.exe`.

### Run from Source
1. **Download the source code** from GitHub (either via `git clone` or by downloading and extracting the ZIP).
2. **Run the launcher script:**
   - **Windows:** Double-click `duck.bat` (uses the bundled `packaging/vendor/kiwix/kiwix-serve.exe` automatically, or `kiwix-serve.exe` from your `PATH`).
   - **Linux / macOS:** Run `./duck.sh` in your terminal.
   - *(Alternatively, run `python3 server.py` directly on either OS.)*
3. **Open the app:** Go to `http://127.0.0.1:8080` (or the `port` configured in `config.json`) in your browser and click the gear icon to set your Kiwix folder, `html_files` folder, and preferences.

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).




