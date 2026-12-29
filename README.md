# Offline Mallards

An offline, Google-style search engine and media hub that indexes local HTML folders, Kiwix `.zim` archives, videos, and documents in one place, complete with local video playback (**DuckTube**), an offline reader (**Little Reads**), customizable URL-style shortcuts, and optional **Ollama AI Mode**.

## Still in development!

This app is still in active development! I have checked for bugs and fixed most of them but if there's any bugs please notify me by putting the bug in issues!

## Why I Built This

I once used kiwix and thought it was a very good offline search engine but the only problem was that it only accepted a specific file type so i thought "why not make an offline google" so i added features that most search engines have like imagine (website). com i thought why not make it that you can use .com domains in my project and also added a local ai mode and more

### How i built this

When i was going to build it i ran into a wall sure i can code python and some html css and javascript so i left the project for a while. But then i realized how good this idea could have been for most people with limited internet. I pitched my ideas and features to gemini and it made the project. After i co created Offline mallards with ai decided to make it open source knowing that most people would want to add more stuff or remake it or do whatever they want to it. To clarify i make the ideas and more i just leave the coding to gemini



## Features

- **Unified Local Search (`html_files/` + Kiwix + DuckTube + Little Reads):** Drop multi-file HTML projects or games into subfolders under `html_files/` (underscores and hyphens become spaces, e.g., `duck_soccer/` becomes **Duck Soccer**). Offline Mallards also discovers `.zim` files in your configured Kiwix folder (managing a local `kiwix-serve` process automatically), DuckTube videos in `vids/`, and Little Reads files in `reads/`.
- **Source Hierarchy & Deduplication:** Reorder sources in Settings. When multiple sources contain a result with the same name, only the highest-priority copy is shown by default, with an expandable toggle underneath to view lower-priority matches.
- **DuckTube (Offline Video Player):** Accessible via `/ducktube`, the DuckTube button, or `ducktube.com`. Auto-creates `vids/360p/`, `vids/480p/`, and `vids/720p/` (configurable in Settings), tracks total and per-resolution storage in GB, streams with HTTP `206` byte-range seeking, supports matching thumbnails (`.jpg`, `.jpeg`, `.png`, `.webp`), and switches resolutions when filenames match across folders. Supported containers: `.mp4`, `.webm`, `.mkv`, `.mov`, `.m4v`, `.ogv` (actual playback depends on browser codec support).
- **Little Reads (Offline Reader):** Accessible via `/littlereads`, the Little Reads button, or `littlereads.com`. Auto-creates `reads/` (configurable in Settings) and supports PDFs, Markdown (`.md`, `.markdown`), plain text/notes (`.txt`, `.log`, `.csv`, `.json`), sandboxed HTML documents, and images/comics (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`). Subfolders become shelves, matching images act as covers, and text/markdown include font size, line-wrap, and Paper/Sepia/Dark reading modes.
- **URL-Style Shortcuts:** Type `<folder>.com` (e.g., `duck_soccer.com`, `ducktube.com`, `littlereads.com`) to launch an app directly, `<video>.watch` (e.g., `funny-soccer-ducks.watch`) for a DuckTube video, `<file>.read` (e.g., `my_book.read`) for a Little Reads file, or `<topic>.wiki` (e.g., `duck.wiki`) to open the Wiki Picker. All four endings are customizable in **Settings → Custom Shortcut Extensions** (letters/numbers only, no spaces or duplicates). Note: `.watch` and `.read` require `-` or `_` instead of spaces, while normal search treats `-` and `_` as spaces.
- **Ollama AI Mode (Optional):** Enable in Settings to add an **AI Mode** button to the search bar. Chat with local Ollama models featuring collapsible Thinking blocks, offline search grounded in a selected Kiwix `.zim` archive (with query planning, clickable source cards, and inline `[1]` citations), offline KaTeX math rendering (switchable between LaTeX and Readable Unicode under **Settings → AI Mode → Advanced mode**), and live in-chat toggles for Thinking, Web Search, Kiwix source, and model.
- **Browse Launcher:** Open any local HTML app or Kiwix archive directly from the home interface.
- **Customization:** Toggle between Light and Dark mode, and set a custom home background via **Wallpaper** (Default, 10 built-in colors, custom RGB `0–255`, or a local image in `wallpapers/` up to 25 MB with a live backdrop dim slider).
- **Minimal Dependencies:** Built using Python's standard library and `kiwix-serve`—no `pip` packages required.

## Requirements

- Python 3.10+
- `kiwix-serve` (from `kiwix-tools`)
- [Ollama](https://ollama.com) (optional, only required for AI Mode)

## How to Use

1. **Download the source code** from GitHub (either via `git clone` or by downloading and extracting the ZIP).
2. **Run the launcher script:**
   - **Windows:** Double-click `duck.bat` (make sure `kiwix-serve.exe` is in your `PATH`).
   - **Linux / macOS:** Run `./duck.sh` in your terminal.
   - *(Alternatively, run `python3 server.py` directly on either OS.)*
3. **Open the app:** Go to `http://127.0.0.1:8080` (or the `port` configured in `config.json`) in your browser and click the gear icon to set your Kiwix folder, `html_files` folder, and preferences.

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).
