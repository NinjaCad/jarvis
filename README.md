# J.A.R.V.I.S. Hub

A personal second brain for your Mac. The main screen is a spiral galaxy; every named star opens a pop-up. Drag to turn it, scroll to zoom, double-click empty space to reset, press `/` to open a star by name. Click empty space or press Esc to close a pop-up; **Pin** keeps it open.

- **Jarvis**: chat with Claude (Claude Code or the API). The only star that uses tokens, and only when you send something.
- **Canvas, Grades, Calendar, Reminders**: school and planning. Calendar combines any number of iCal feeds; Reminders uses Apple Reminders.
- **Flashcards, Portfolio**: my websites.
- **Google Drive**: files from Google Drive for Mac, one button per account.
- **Vault**: Markdown notes with `[[links]]` and a graph. The folder opens in Obsidian as it is.
- **Youtube #1 and #2**: one star per channel.
- **Stocks**: S&P 500, the five biggest companies, Bitcoin, and tickers you add.
- **Predictions**: live Polymarket and Kalshi prices (every 15 seconds while open), plus a paper-trading book. It cannot place orders.
- **System, Battery, Claude stats, Workspace (files), Terminal, Clock, Weather**
- **Pulsar, Dark Matter, Synapse, Quantum Flux, Wormhole**: decorative, marked SIM.

## Website version

`public/` also runs as a plain web page on GitHub Pages (the root `index.html` forwards to it). There it has no access to your Mac, so only public things work: the galaxy, clock, weather, Polymarket, Bitcoin, flashcards and portfolio. Canvas, calendars, reminders, files, notes, Claude, stocks and Kalshi need the Mac app. No private data or keys are in this repository.

Stars and their positions live in `public/js/stars.js`.

Your data stays on your machine, apart from the questions each star has to ask its own service (Canvas, YouTube, Yahoo, Nasdaq, Coinbase, Polymarket, Kalshi, Open-Meteo, your calendars, Claude). The server only listens on `127.0.0.1` and every request needs a random access token created at launch, so other websites and other computers can't reach it.

---

## 1. Requirements

- macOS (also works on Linux; Windows mostly works but the launcher is Mac-only)
- **Node.js 20 or newer**: check with `node -v`. Install from https://nodejs.org (LTS) or `brew install node`.
- One of:
  - **Claude Code** (recommended): `npm install -g @anthropic-ai/claude-code`, then run `claude` once in Terminal and log in.
  - **Anthropic API access**: run `ant auth login` (browser sign-in, no key to copy), or put an `ANTHROPIC_API_KEY` from https://console.anthropic.com in `.env`. API usage is billed to that Console account.

## 2. Setup

```bash
cd path/to/jarvis
npm install
cp .env.example .env     # then edit .env if you want to change anything
npm start
```

Your browser opens the dashboard automatically. If it doesn't, copy the `Open: http://127.0.0.1:7777/?token=...` link from the terminal.

**Double-click launch:** after the first setup you can just double-click `Jarvis.command` in Finder. (The first time, macOS may block it: right-click → Open → Open. If it says it isn't executable, run `chmod +x Jarvis.command` once.)

Stop Jarvis with Ctrl+C in the terminal window.

## 3. Configuration (`.env`)

| Setting | What it does |
|---|---|
| `PORT` | Port for the dashboard (default 7777) |
| `OPEN_BROWSER` | Auto-open the browser on start (`true`/`false`) |
| `JARVIS_HOME_DIR` | Folder the file explorer starts in (default: your home folder) |
| `CLAUDE_MODE` | `auto` (Claude Code if installed, else API), `cli`, or `api` |
| `CLAUDE_PERMISSION_MODE` | What Claude Code may do without asking: `default`, `acceptEdits` (default here: may edit files), `plan` (read-only planning), `bypassPermissions` (may run anything; only use if you understand the risk) |
| `CLAUDE_BIN` | Path to `claude` if it isn't on your PATH |
| `ANTHROPIC_API_KEY` | API key for `api` mode (or use `ant auth login` instead) |
| `CLAUDE_MODEL` | Model for `api` mode (default `claude-opus-5-5`) |
| `JARVIS_API_ALLOW_SHELL` | `true` lets the assistant run shell commands in `api` mode (Claude Code mode already can) |
| `CALENDAR_FEEDS` | Calendars as `Name\|private iCal link`, separated by `;`. Treat the links like passwords |
| `YOUTUBE_CHANNELS`, `YOUTUBE_API_KEY` | Channels to show; the free key gives live numbers every 2 minutes |
| `CANVAS_BASE_URL`, `CANVAS_TOKEN` | Canvas LMS connection (see below) |

Never commit or share your `.env`; it holds your tokens. `.gitignore` already excludes it.

### About Claude Code mode

In Claude Code mode each message runs `claude -p` in the folder your Terminal panel is in, and conversations continue across messages (the session id is remembered; press **New** to start fresh). Since it's non-interactive, Claude Code can't pop up permission prompts. Anything not allowed by `CLAUDE_PERMISSION_MODE` gets declined and Claude will tell you. Uses your normal Claude Code login and plan.

> If Claude Code ever warns that your `/login` is expiring, run `/login` in a `claude` session before continuing, so it doesn't silently switch to a different (API-billed) sign-in.

## 4. Connect Canvas

1. Log in to Canvas in your browser. Go to **Account → Settings**, scroll to **Approved Integrations**, click **+ New Access Token**, give it a name like "Jarvis", and copy the token.
2. In `.env`:
   ```
   CANVAS_BASE_URL=https://yourschool.instructure.com
   CANVAS_TOKEN=paste-the-token-here
   ```
   Use the same address you see in your browser when you're in Canvas (no trailing `/`).
3. Restart Jarvis. The Integrations panel shows **Work on next**, **Grades**, and **Due soon**.

"Work on next" ranks unsubmitted work: missing/overdue first, then by how soon it's due and how many points it's worth, with a bump for classes where your grade is lower. Tweak `prioritize()` in `server/integrations/canvas.js` to change it. Some schools disable personal access tokens; if Canvas returns 401, ask your school's IT or use a different integration method.

## 5. Adding your own star

1. Add a line to `public/js/stars.js` (id, name, colour, place, pop-up size) and connect it in `EDGES`.
2. Create `public/js/panels/<id>.js` exporting `{ mount(el, ctx) }` and add the id to the mount list in `public/js/app.js`.
3. If it needs a server side, copy `server/integrations/_template.js` to `server/integrations/<id>.js`; routes mount at `/api/int/<id>/...`. Keep secrets in `.env`.
4. Quit and reopen Jarvis.

## Project layout

```
server/            local server: files, shell, system, claude, brain (notes + cards), integrations/
public/js/         galaxy.js (3D map), stars.js (the list), windows.js (pop-ups), larp.js (decorative graphs)
public/js/panels/  one file per star
vault/             your notes      data/  watchlist, weather city
```

## Safety notes

This app is deliberately powerful: the terminal runs real commands as you, and Claude Code can edit files. It is only reachable from your own Mac and only with the token link. Don't change it to listen on other addresses, and don't share the token link.

## Troubleshooting

- **"ACCESS DENIED" on the page**: open the full link with `?token=...` from the terminal. The token changes each launch (set `JARVIS_TOKEN` in `.env` to keep one fixed, e.g. for a bookmark).
- **Assistant says Claude Code wasn't found**: run `which claude`; put that path in `CLAUDE_BIN`, or use `CLAUDE_MODE=api`.
- **Port already in use**: change `PORT` in `.env`.
- **Mic doesn't work**: use Chrome or Safari and allow microphone access for `127.0.0.1`.

---

© 2026 Caedmon Julian. All rights reserved.
