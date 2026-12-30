# TA1LDA3M0N, Twitch Chat Bot

A feature-rich Twitch chat bot built in Node.js for the channel **F0XTA1L**. TA1LDA3M0N (a.k.a. "Tails" / "TailDaemon") is an in-character sentient daemon that manages chat, moderation, music, media playback, a virtual currency system, and an interactive alternate reality game, all themed around the "Glosso-Sphere" lore.

> **⚠️ Work In Progress.** This project is actively developed and reworked, and it **will have bugs**. It's my first project at this scale and in these languages, so any and all feedback on coding style or ways of working is very welcome. Constructive criticism is appreciated.

---

## Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Running](#running)
- [Chat Commands](#chat-commands)
- [Module Overview](#module-overview)
- [Project Structure](#project-structure)
- [Configuration](#configuration)
- [Architecture Notes](#architecture-notes)

---

## Features

- **Chat Commands**: 20+ chat commands including greetings, lore responses, socials, clipping, follow age, shoutouts, lurk tracking, and hug interactions.
- **Song Requests (SSR)**: Viewers request songs via `!sr`. Limusic's Control API resolves YouTube searches, YouTube links and Spotify track links, then owns queue order and playback through its Play-next block. There is no local shadow queue and no periodic queue polling. A single Control API WebSocket listener handles song-swap announcements. Queue open/close, playback control, and clearing are controlled by mods.
- **Media Requests (MR)**: Channel-point redemption triggers video download via `yt-dlp`, OBS source display, and VLC playback. Moderators approve or reject before playback. Videos must be within the redeemable length cap (default 1 min, configurable via `MR_MAX_DURATION_SECONDS`). Includes expiry sweep, atomic pending store, and startup reconciliation.
- **Shield System**: Automatically enables Twitch Shield Mode when the stream goes offline and disables it when live, via EventSub `stream.online` / `stream.offline`.
- **EventSub Integration**: Handles follow events (custom welcome), raids (auto-shoutout with official Twitch `/shoutout` API), native moderator or broadcaster `/shoutout` commands (adds the bot's custom message without sending a second official shoutout), gifted subs (extend the Glosso-thon timer and announce reached goals), and ad break notifications with countdown warnings. Bot-originated official shoutouts are skipped on the event side so raids and single-user `!so` never double-post, and duplicate native notifications are guarded for 10 minutes.
- **Ad Schedule Poller**: Adaptive polling of the Twitch ad schedule API. Warns chat ~45 seconds before a scheduled ad. Pauses when stream is offline, resumes on online.
- **Virtual Currency (Glossels)**: Viewers earn Glossels through `!system connect` daily check-ins and participating in ARG events, or instantly convert 1000 channel points into 50 Glossels via the Points to Glossels channel points redeem (Twitch enforces the per-user per-stream limit and approval-skip). Gamble Glossels by sending them into unknown network nodes (`!system handshake <amount>`), or transfer them to other viewers. Every gamble reveals a MOTHER SEQUENCE roll (0 to 999) before the verdict, and outcomes are weighted so nothing happening is common, doubling and tripling are rare, and draining the cache is super rare. Lost Glossels accumulate in the Network Cache, and a rare `drained` outcome lets a player retrieve everything. Leaderboard and rank tracking via `!system balance`, `!system rank`, `!system top`. Balances persist to `data/user_data.json`, which is shared with the separate Discord bot; this bot folds in external changes via a file watcher and writes atomically so the two never clobber each other.
- **Overlay Hub**: A single WebSocket server (`overlay_hub.js`) on port 8420 that all OBS browser-source overlays share. Each source picks a named channel with `?overlay=<name>` on its connect URL; channels are isolated and a new overlay is added by registering another channel. Started with the bot and stopped on teardown.
- **Top 10 Overlay**: Drives the hub's `top10` channel to an OBS browser-source leaderboard. Running `!system top` broadcasts the top 10 Glossels holders (with their Twitch chat colors) to the overlay. Triggers are debounced and ACK-locked so spamming the command can't restart the overlay animation mid-play.
- **Profile Overlay & Watchtime**: Drives the hub's `profile` channel to an OBS Windows 7 aeroglass "user profile" popup showing a viewer's pfp, display name, Glossels balance, leaderboard rank, followage, badge set and accumulated watchtime. Triggered by `!followage`, `!watchtime`, `!system balance` and `!system rank`. Watchtime is tracked per viewer while they chat (`watchtime.js`) and persisted to `data/watchtime.json`. Followage comes from Twitch's followers API (`followage.js`). Badges are resolved to image URLs via Twitch's chat badges endpoints (`badges.js`). Name, pfp and Twitch chat color are fetched fresh from Helix on every trigger.
- **Alternate Reality Game (ARG)**: An in-chat terminal simulation ("AETHER-OS") with a private virtual filesystem, coherence system, bit-rot decay, port probing, lore files, file and directory access gated by coherence level and discovered events, and a network gamble/transfer system for Glossels. Real lore files are gitignored; `ARG/_filesystem.example/` documents the JSON shape and the directory event gate without containing story content. Directory `_dir_meta.json` files support `lockedBelowCoherence` and `unlockedByEvent`, matching the same event label behavior as files. A `/social/` directory holds the warm and play protocol entries; the directory is gated by port `484` (`social_layer`) and the play protocol entry adds port `777` (`play_protocol`).
- **Moderation**: Automatic link filtering with domain allowlists. Links are deleted and the user warned unless they have a trusted badge or the link matches an allowed domain. Song-request and media-request domains are conditionally permitted.
- **Glosso-thon**: A whole-event system driven from one state file, `data/glossothon.json`, shared by both overlays. A single master switch (`!thon`) arms or disarms everything: while it is off the overlays hide, the clock parks, and the bot ignores the other thon commands and gifted subs. The bot is authoritative, so a browser reload, OBS blip or bot restart never loses progress. Mods control it entirely from chat:
  - **Timer**: the hub's `timer` channel drives an OBS browser-source countdown (`html/thon-timer.html`). `!timer` runs or un-runs (pause/unpause) it, `!timer pin` toggles whether the overlay is on screen, and `!timer add|set` adjust the remaining time manually. It persists the countdown and gifted-sub count; on restart it comes back paused at the last saved remainder, so a new stream resumes exactly where the last one left off. Gifted subs extend it via EventSub `channel.subscription.gift` (default 6 min per sub, set by `giftMinutes` in `data/glossothon.json`) while the thon is armed.
  - **Goals**: the hub's `goals` channel drives `html/thon-goals.html`, a Windows 7 aeroglass window with a goal list that fills as gifted subs come in. `!goals pin` toggles whether it stays on screen permanently; while unpinned, `!goals` shows it briefly and posts a chat progress summary. The reward list live in `data/glossothon.json` under `goals`, so the unlocks can be swapped for a different event without touching code. When a gift pushes the banked count past one or more unlock targets the bot posts a single chat announcement covering every goal it just reached, each with the sub count and reward, so a big drop that crosses several goals shares one message.
- **Favourite Shoutouts**: The bot greets favourited streamers with a text shoutout (no official `/shoutout` API call) the first time they talk during a stream. The favourites list is shared with the Discord bot and read from its `Data/favourites.json` (see `FAVOURITES_FILE`). Entries use independent `tags`: `twitch` enables this first chat shoutout, while `discord` and `shoutout` do not affect it. Legacy string entries and `type` values still migrate on load. Tracking resets each stream.
- **Timed Commands**: Periodic chat messages or function calls driven by a JSON config, with randomized offset and interval. Auto-pause on stream offline, auto-resume on online. Entries flagged `"announcement": true` are sent as an official Twitch `/announcement` (colored notice) instead of plain chat, used for the periodic 16+ age reminder.
- **Daemon Personality**: Bot responds to greetings, lore character names (Ace, Joel, Mara, Dex), project names (AETHER-LINK, Glosso-Sphere, bit-rot), threats, compliments, and gratitude with characterful in-character responses.
- **Testing Commands**: Mods can simulate follow, raid, gift-sub, and ad break events via `!testfollow`, `!testraid`, `!testgift`, `!testads` without needing real events.

---

## Prerequisites

| Dependency | Purpose | Notes |
|---|---|---|
| **Node.js** | Runtime | v16+ recommended. CommonJS modules. |
| **OBS Studio** | Media playback display | WebSocket server enabled (default port 4455). Bot waits for OBS to connect before starting. |
| **yt-dlp** | Video download for media requests | Must be on `$PATH` |
| **VLC media player** | Video playback | HTTP API enabled on `localhost:8080` |
| **Limusic** | Song request playback | Fork with the Control API enabled. Binds to `127.0.0.1:27199` by default, or a LAN address when running on another machine |
| **Twitch App** | Chat + API access | Requires Client ID, Client Secret, and OAuth tokens for both bot and broadcaster accounts |

---

## Setup

1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd TwitchBot
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` and fill in your values:
   - Twitch `CLIENT_ID` and `CLIENT_SECRET`, plus `BOT_NAME` and `CHANNEL_NAME`
   - OBS WebSocket URL and password
   - VLC host and password
   - Limusic Control API URL and token (`LIMUSIC_CONTROL_URL`, `LIMUSIC_CONTROL_TOKEN`). Enable the API in Limusic under Settings → Integrations → Control API and copy the token from there into `.env` locally.
   - Media queue directory path (`MEDIA_QUEUE_DIR`)
   - Channel point reward IDs (`MR_REDEEM_ID`, `GLOSSELS_REDEEM_ID`) and the mod review channel (`REWARD_REVIEW_CHANNEL`)
   - Social links (Discord, YouTube, Instagram, itch.io)
   - Optional: `FAVOURITES_FILE` (defaults to the sibling Discord bot's `Data/favourites.json`) and tuning: `SSR_MAX_DURATION_SECONDS` (default 600), `OVERLAY_WS_PORT` (default 8420), `TIMER_START_MINUTES` (default 60), `TIMER_GIFT_MINUTES` (default 6, seeds `giftMinutes` in `data/glossothon.json` when absent), `DUEL_TTL_SECONDS` (default 60), `BIN_RECOVERY_MIN_SECONDS` / `BIN_RECOVERY_MAX_SECONDS` (default 45 to 90, hidden `!bin` recovery delay)

4. **Obtain OAuth refresh tokens** for both bot and broadcaster accounts and place them in:
   - `data/bot_refresh_token.json`
   - `data/broadcaster_refresh_token.json`
   
   These are automatically refreshed at runtime. Use the [Twitch Token Generator](https://twitchapps.com/tmi/) or the Twitch Developer Console to obtain initial tokens.
   
   The broadcaster token must include the scopes used by the main EventSub hub, notably `channel:read:subscriptions` (gifted sub events for the Glosso-thon timer) and the scopes for ads, raids, and channel points. The bot token needs `moderator:manage:shoutouts`, which covers both sending official Twitch shoutouts and subscribing to `channel.shoutout.create`. Scopes are fixed when the refresh token is granted; token refresh preserves them.

5. **Ensure OBS Studio** is running with WebSocket server enabled before starting the bot.

---

## Running

```bash
node bot.js
```

The bot will:
1. Connect to OBS via WebSocket. It **will not** start chat or any other module until OBS is online.
2. Initialize Twitch OAuth tokens (app, bot, broadcaster) and fetch user IDs.
3. Read the Limusic Control API URL and bearer token from `.env`. No playback login call is needed.
4. Connect to Twitch chat via `tmi.js`.
5. Start the Shield System (EventSub for stream online/offline).
6. Start the main EventSub hub (follows, raids, native shoutouts, gifted subs, ad breaks, media request redemptions).
7. Reconcile any pending media redemptions from a previous crash/restart.
8. Apply each registered reward's declared startup state (rewards with `startClosed: true`, e.g. media requests, start paused and must be opened with `!openmr`).
9. Restore persisted stream gates (`data/stream_gates.json`): song-request open/closed, media-request open/closed, ARG terminal activation with its Aether-OS session key holder, plus the ARG session (cwd, connected users, full coherence), already-greeted favourites, and active lurkers. So a mid-stream OBS reconnect or bot crash keeps the features and session state the stream already had, including in-flight lurk times. A title containing the `Aetherkey` marker left over from the previous session is used to validate that the gates belong to the current stream; otherwise the persisted gates are discarded. Gates persist across restarts and are only cleared once the Twitch stream actually goes offline.
10. Start the ad schedule poller, timed commands, chat commands, and ARG elements.

The bot tears down all modules and disconnects when OBS goes offline, then auto-reconnects to OBS every 20 seconds.

---

## Chat Commands

### General

| Command | Description |
|---|---|
| `!tail` / `!tails` | Bot shares a lore-flavored status message (15% chance of a rare "warm" response) |
| `!socials` | Displays YouTube, Instagram links |
| `!discord` | Displays Discord invite link |
| `!dev` | Displays itch.io demo link |
| `!raid` | In-character raid greeting |
| `!backseat` | Polite no-backseat/spoiler reminder |
| `!hug @user` | Send a themed hug to another viewer (special responses for Silver and Ace, family wording only from Fox or each other) |
| `!pat @user` / `!headpat @user` | Send a gentle pulse / headpat to another viewer (signal/perimeter theme) |
| `!poke @user` / `!boop @user` | Trigger a brief signal spike at another viewer |
| `!nom @user` | Send a small packet to another viewer (data/coherence theme) |
| `!armwrestle @user` | Challenge someone to an arm wrestle duel |
| `!rps @user` | Challenge someone to rock paper scissors |
| `!coinflip @user` | Challenge someone to a coin flip |
| `!accept` / `!decline` / `!cancel` | Answer a pending duel challenge / withdraw your own (silent when no duel is pending) |
| `!bin @user` | Throw someone in the recycling bin; they resurface "after a time" |
| `!bonk @user` | Bonk someone, static scatters |
| `!clip` | Creates a Twitch clip |
| `!followage` / `!followage @user` | Shows how long you (or someone) have been following (also triggers the profile overlay popup) |
| `!watchtime` | Shows your watchtime with a themed message and triggers the profile overlay popup |
| `!so @user1 [@user2 ...]` | Shoutout one or more users (mod only; a single user also sends official Twitch `/shoutout`) |

> Special responses apply to targets Silver (tinysilverfoxx) and Ace (acewype) across `!hug`, `!pat`/`!headpat`, `!poke`/`!boop` and `!nom`. Family wording (sister, brother, family confirmed) only appears when Fox or the other sibling triggers the command. Pools live in `data/family.json` and load via `modules/helpers/family_responses.js`.
>
> Duels are requests: the named target answers with `!accept` (or `!decline`), and the challenger can `!cancel`. The winner is pure RNG, and `!rps`/`!coinflip` narration is always coherent (the loser's throw loses, the winner's call matches the flip). Requests expire silently after `DUEL_TTL_SECONDS` (default 60). `!bin` recovery fires after a hidden random delay (`BIN_RECOVERY_MIN_SECONDS` to `BIN_RECOVERY_MAX_SECONDS`, default 45–90s) and is never announced. Duel and bin state lives in memory and resets on restart.

### Song Requests

| Command | Description |
|---|---|
| `!sr <name or YouTube URL>` | Request a song (default cap 10 min). Limusic resolves searches, direct YouTube URLs and Spotify track links, rejects duplicates, and places the song in its Play-next block. |
| `!song` / `!currentsong` | Show the currently playing song |
| `!queue` / `!q` | Show the queue (current + up to 5 upcoming) |
| `!skip` | Skip current song (mod only) |
| `!opensr` / `!startsr` | Open song requests and resume playback if paused (mod only) |
| `!closesr` / `!stopsr` | Close song requests, pause playback if running, and clear Limusic's queued rows (mod only) |
| `!clearQ` | Clear Limusic's queued rows (mod only). The current song keeps playing. |

Limusic owns queue placement and order, so there is no local `data/ssr_queue.json` to reconcile. Requester labels in `!queue` come from Limusic's `queued_by` field. One Control API WebSocket listener announces when a requester-attributed row becomes the current song, so there is no periodic HTTP queue call. The listener reconnects with backoff only while the bot is running and stays quiet when Limusic is closed. Playback control uses the socket's state frames when connected and falls back to `/api/v1/status` otherwise, so `!startsr` only calls play when paused and `!stopsr` only calls pause when running.

### Media Requests

| Command | Description |
|---|---|
| `!openmr` / `!startmr` | Open media request redemptions (mod only) |
| `!closemr` / `!stopmr` | Close media request redemptions (mod only) |

### Currency & ARG

| Command | Description |
|---|---|
| `!system` / `!sys` | Activate the AETHER-OS terminal; the first user to activate becomes the Aether-OS session key and the stream title gets ` | Aetherkey: @{user}` appended. Re-running while active echoes the current Aether key holder. |
| `!system help` | List available terminal commands |
| `!system dir <path>` | Navigate the virtual filesystem |
| `!system ls` | List current directory |
| `!system read <file>` | Read a lore file |
| `!system cwd` | Show current directory |
| `!system probe <port>` | Probe a port for lore/unlocks |
| `!system connect` | Daily check-in to earn Glossels |
| `!system ping` | Ping the system (+2% coherence) |
| `!system handshake <amount>` | Gamble Glossels by sending them into an unknown network node. A MOTHER SEQUENCE roll (0 to 999) precedes the verdict; doubling and tripling are rare, cache drain is super rare |
| `!system handshake <amount> <user>` | Transfer Glossels directly to another viewer |
| `!system cache` | Check the current Network Cache balance |
| `!system balance` | Check your Glossels balance (also triggers the profile overlay popup) |
| `!system rank` | See your leaderboard rank (also triggers the profile overlay popup) |
| `!system top` | Top 5 Glossels leaderboard (also triggers the Top 10 OBS overlay) |
| `!sysAdmin grant probe <port>` | Admin: unlock a port (broadcaster only) |
| `!sysAdmin revoke probe <port>` | Admin: lock a port (broadcaster only) |
| `!sysAdmin bump coherence <n>` | Admin: add coherence (broadcaster only) |
| `!sysAdmin reduce coherence <n>` | Admin: remove coherence (broadcaster only) |
| `!sysAdmin grant glossels <n> <user>` | Admin: add Glossels to a user, or `SYSTEM` for all (broadcaster only) |
| `!sysAdmin revoke glossels <n> <user>` | Admin: remove Glossels from a user, or `SYSTEM` for all (broadcaster only) |
| `!sysAdmin grant cache <n>` | Admin: add Glossels to the Network Cache (broadcaster only) |
| `!sysAdmin revoke cache <n>` | Admin: remove Glossels from the Network Cache (broadcaster only) |

### Moderation (Mod Only)

| Command | Description |
|---|---|
| `!testfollow` | Simulate a follow event |
| `!testraid <name> [viewers]` | Simulate a raid event |
| `!testgift [amount]` | Simulate a gift-sub event (default 1), driving the timer and goals overlays |
| `!testads [duration] [auto\|manual] [name]` | Simulate an ad break |

### Glosso-thon

Commands are mod only unless noted.

| Command | Description |
|---|---|
| `!thon` | Master switch: arm or disarm the whole thon system (`active`) |
| `!timer` (or `!timer toggle`/`pause`/`resume`) | Run / un-run the countdown. Silent no-op while the thon is off |
| `!timer pin` | Pin or unpin the timer overlay. Pinned keeps it on screen whenever the thon is armed. Silent no-op while the thon is off |
| `!timer add <min>` | Add minutes to the countdown |
| `!timer set <min>` | Set the remaining time in minutes |
| `!goals pin` | Pin or unpin the goals overlay. Silent no-op while the thon is off |
| `!goals` | Everyone: while unpinned, show the goals overlay briefly and post a chat progress summary (current subs, next goal, subs to go). While pinned, still posts the summary. Silent no-op while the thon is off |

The `active` flag in `data/glossothon.json` is the master switch for the whole system, flipped with `!thon`. While it is `false` the overlays are hidden, the clock is parked, and every other thon command (`!timer` and `!goals`, including their `pin` forms) is a silent no-op with no chat reply, and gifted subs are ignored. `!timer pin` and `!goals pin` set persistent per-overlay visibility flags but never override the master switch: an overlay is only on screen while `active` is on and its own pin is set (or, for goals, while a transient `!goals` show is running). The countdown, gifted-sub count, pins and goals list persist across streams and bot restarts in `data/glossothon.json`.

The timer comes back paused on restart, so a new stream resumes exactly where the last one left off with `!timer`. Gifted subs extend the timer automatically via EventSub `channel.subscription.gift` (see the EventSub section) while armed. On a gift both overlays react at the same moment: the timer's gifted-sub and time-added numbers snap to the new total in one update, while the goals overlay flows its bar continuously from the old total to the new one at a steady rate (one gifted sub per two seconds, so a bigger drop simply takes longer) instead of hopping gift by gift, with rows lighting up as the bar passes each target. After the bar settles it holds a beat and fades out; a manual `!goals` with nothing to climb simply holds a little longer. Reaching one or more goals also posts a single chat announcement naming each goal's sub count and reward, so a gift that crosses several shares the one message. While the goals overlay is unpinned this is a transient window that fades in when the gift lands and stretches while gift subs keep arriving mid-show. Pinning while a transient window is open ends it immediately and keeps the window up permanently; unpinning fades it back out.

### Lurk

| Command | Description |
|---|---|
| `!lurk` | Enter lurk mode. Any subsequent message auto-unlurks with duration. Typing `!lurk` while lurking ends the lurk early. |

---

## Module Overview

### Configuration (`config.js`)
- Loads environment variables from `.env` via `dotenv`.
- Exports the `config` object with all settings and data file paths.

### Logger (`services/Logger.js`)
- Centralized logging: writes to both console and daily log files in `logs/`.
- `Logger.log()`, `Logger.error()`, `Logger.warn()` — all output goes to file + stdout.
- Optional Discord DM support (pass a Discord.js client to `Logger.init()`; gracefully skipped if none provided).
- Initialized once at bot startup before any modules load.

### Authentication (`auth.js`)
- Loads refresh tokens from `data/*.json`, fetches app/bot/broadcaster OAuth tokens.
- `withTokenRetry()` wrapper handles 401 → refresh → retry for any Twitch API call.
- Broadcaster token proactively refreshed every 3 hours.
- If chat login is rejected (stale bot OAuth), the bot refreshes the bot token and reconnects automatically instead of staying mute.
- Limusic playback uses its local Control API bearer token from `.env`, so Twitch token init does not make any playback login call.

### EventSub (`modules/helpers/eventsub/`)
- **`core.js`**: WebSocket hub. Manages the EventSub session, subscription registry, and reconnection.
- **`handlers.js`**: Registers the EventSub handlers: `channel.follow`, `channel.raid`, `channel.shoutout.create`, `channel.subscription.gift` (extends the Glosso-thon timer and announces any goals it reaches), `channel.ad_break.begin`, plus the generic channel point redemption `add`/`update` pair. Importing this file is sufficient to register all subscriptions. `channel.subscription.gift` requires the broadcaster token to carry the `channel:read:subscriptions` scope. `channel.shoutout.create` uses the bot token because its token user must match the subscription's `moderator_user_id`; the handler skips events from the bot's own official shoutouts, posts the custom message for native `/shoutout` commands, and ignores duplicate deliveries for 10 minutes.

### Shield System (`modules/helpers/shield_system.js`)
- Separate EventSub WebSocket connection for `stream.online` / `stream.offline`.
- Toggles Twitch Shield Mode via the Helix API.
- Broadcasts stream state via `stream-state.js` pub/sub (used by ad poller, timed commands, ARG, and the shield system itself).
- Repeated notifications are ignored when `stream-state.js` already holds that online or offline state, so shield toggles and chat lines do not double fire.
- Reconnect uses the `reconnect_url` while the old socket stays open until the new session is confirmed. Subscriptions migrate to the resumed session, so the daemon does not resubscribe on reconnect.
- Keepalive, lifecycle, and subscription logs only print with `DEBUG=true`. Stream state, shield toggles, and errors always print.

### Overlay Hub (`modules/overlays/overlay_hub.js`)
- One WebSocket server, started once in `bot.js` (`startOverlayHub()`) and stopped in `stopBot()` (`stopOverlayHub()`). Every OBS browser source connects to the same port and selects its channel with `?overlay=<name>` on the connect URL (a connection without one is refused and closed).
- Feature modules declare a channel with `registerOverlay(name, {onConnect, onMessage, onDisconnect})` and push to it with `broadcast(name, payload, {awaitAck})`. Channels are fully isolated: no cross-channel traffic. This is the single place to add a new overlay.
- The busy/ACK lock is generic and per channel: an `{awaitAck: true}` broadcast marks only that channel busy until every recipient ACKs with `{"type":"done"}` (or disconnects). `!isBusy(name)` / `clientCount(name)` expose channel state.
- Listens on `OVERLAY_WS_PORT` (default 8420); only needs to be reachable from the OBS machine.

### Top 10 Overlay (`modules/overlays/top10_overlay.js`)
- Drives the hub's `top10` channel; the browser source runs `html/top-10.html` (`ws://<bot-ip>:8420/?overlay=top10`).
- `!system top` triggers a broadcast of the top 10 Glossels holders (from the glossels leaderboard) with each user's Twitch chat color (batched Helix call, cached 24h, deterministic palette fallback). Triggers are debounced (~800ms) and, once a sequence is broadcast, the hub's busy lock drops re-triggers until the browser source ACKs back with `{"type":"done"}` after finishing its full animation. This prevents spam from restarting the overlay's animation mid-play.

### Profile Overlay & Watchtime
- **`modules/functions/watchtime.js`**: Tracks per-viewer watchtime. A viewer is "active" from the moment they type in chat; `markActive()` banks elapsed time on each message, and a minute interval plus bot shutdown flush accrued time to `data/watchtime.json`. `!watchtime` reads the persisted total.
- **`modules/functions/badges.js`**: Fetches Twitch's global (`/chat/badges/global`) and channel (`/chat/badges?broadcaster_id=`) chat badge definitions once (cached 24h) and resolves a viewer's `tags.badges` (from their own chat message; the full set Twitch has currently displayed) into a sorted list of badge image URLs for the overlay. Sorting respects a display priority (broadcaster, moderator, staff, vip, subscriber, etc.), and tmi underscore spellings (e.g. `hype_train`, `bits_leader`) are remapped to the API's hyphenated set ids. Note Twitch exposes no API for every badge a user has ever earned, so the overlay can only show the badges present in that user's chat tags.
- **`modules/overlays/profile_overlay.js`**: Drives the hub's `profile` channel. `triggerProfileOverlay({userId, userName, tags})` gathers the viewer's pfp/name, Glossels balance, leaderboard rank, followage, watchtime and badges, then broadcasts `{"type":"show-profile", profile}` to the OBS browser source. Uses the hub's busy/ACK lock (same as the Top 10 overlay) so the popup isn't replayed over itself. Name, pfp and chat colour are fetched fresh from Helix on every trigger.
- The browser source runs `html/user_profile.html` (`ws://<bot-ip>:8420/?overlay=profile`): a Windows 7 aeroglass card with the pfp in a glass frame (tinted to the viewer's Twitch chat colour), name, Glossels + rank + watchtime + followage, and a wrapped badge grid in the left column. It stays visible 8 seconds, then ACKs back `{"type":"done"}`.
- Triggered by `!followage`, `!watchtime`, `!system balance` and `!system rank`.

### Glosso-thon System (`modules/overlays/timer_overlay.js` + `goals_overlay.js`)
- Shared state lives in `data/glossothon.json`: `{active, pins: {timer, goals}, giftMinutes, remMs, subs, goals, updatedAt}`. `timer_overlay.js` owns all of it and is the single source of truth; `goals_overlay.js` is a read-only view that subscribes to its state changes. `giftMinutes` (minutes added per gifted sub, default 6) is editable here for a different event; `config.TIMER_GIFT_MINUTES` only seeds the value when the key is absent.

**Timer** (`timer_overlay.js`, hub channel `timer`, `html/thon-timer.html`):
- The browser source is the overlay by default (no page query required, so it works as an OBS local file); it shows the countdown plus a stats row (subs, time added, status). Open it with `?control` for a small browser preview.
- The overlay window stretches to fill the entire browser source (`100vw x 100vh`), so there is no dead space around it; size the browser source to whatever you want the window to be on stream (about `460x290` matches the design proportions). The content uses fixed pixel sizes, so it never shrinks or scales with the source. The 7.css title bar is scaled with `zoom` to match.
- The bot is authoritative: it pushes `{"type":"timer", active, pins, running, remainingMs, subs, goals, done, giftMinutes}` on every change and on each source connect, so the source only renders and can never drift or lose the clock on reload.
- State is reloaded at require-time and always comes back paused, so a bot restart or new stream waits for `!timer` and time never drains while the bot is down. While running, a 15s heartbeat save keeps the persisted remainder close to live for crash resilience. The `timer` channel is registered at require-time, so no wiring is needed in `bot.js`.
- Visibility is `active && pins.timer`: the overlay adds an `inactive` body class that hides the window unless the thon is armed and the timer is pinned. While `active` is `false` the clock is parked (paused) so it cannot drain, and the bot silently ignores every other thon command (`!timer`, `!goals` and their `pin` forms) and gifted subs. The gifted-sub and time-added numbers count up over the same sub-linear flow the goals bar uses (same constants), so both overlays move together; a reset to a lower total snaps.
- Gifted subs are recorded via the EventSub `channel.subscription.gift` handler (`event.total`). While the thon is armed the count is banked, time is added to the running or paused remainder, and an announcement is posted; while disarmed they are only logged.

**Goals** (`goals_overlay.js`, hub channel `goals`, `html/thon-goals.html`):
- A Windows 7 aeroglass window with a goal list, each goal a 7.css progress bar that fills towards its target. Size the browser source about `440x560`; like the timer, the window fills the whole source.
- The goal list lives in `data/glossothon.json` under `goals` (`[{at, label}, ...]`) and is pushed to the source, so swapping the unlocks for a different event is a config edit only. `goals_overlay.js` pushes `{"type":"goals", active, pins, current, goals}` where `current` is the banked gifted-sub count.
- Visibility is `active && (pins.goals || transient)`. While pinned it stays visible and flows its bar as gift subs arrive. While unpinned, `!goals` (or a gift while unpinned) broadcasts a transient `{"type":"show-goals", ...}`. The bar flows continuously from the old total to the new one, and the number and goal rows ride along with it (they count up as the bar passes each target). The climb duration grows sub-linearly with the drop size (`FLOW_BASE_MS` + `FLOW_PER_SQRT_MS * sqrt(subs)`, clamped to `FLOW_MIN_MS`..`FLOW_MAX_MS`, currently ~1.2s + 1.1s/sqrt up to 10s), so a single gift and a big bundle feel similar and a bigger bundle just gets a little more time. When it settles the window holds `POST_HOLD_MS` (2.5s) then fades out; a manual `!goals` with nothing to climb holds `MANUAL_HOLD_MS` (6s). A gift landing mid-show just moves the target and extends the window. (`TEXT_FOLLOWS_BAR = false` switches the numbers back to a single snap.) Pinned (or disarmed) wins: the bot skips the transient broadcast, and the source ignores any that races through.

### Media Requests Pipeline (`modules/media_requests/`)
 1. **`videoRedeemHandler.js`**: Self-registers the video reward with the redemption dispatcher. Feature logic only: validate URL → fetch metadata → download → delegate approval/playback to the dispatcher. New redemption rewards add a `registerReward()` call in their own module, no EventSub or pending-store code needed.
 2. **`metadataService.js`**: Extracts video metadata via `yt-dlp --dump-json`.
3. **`downloadService.js`**: Downloads video via `yt-dlp` to `MEDIA_QUEUE_DIR`.
4. **`obsController.js`**: Shows/hides the media source in OBS via WebSocket. Targets only the currently active scene, so media playback never forces the source visible on other scenes.
5. **`vlcController.js`**: Controls VLC playback via HTTP API (play, stop, status).
6. **`playbackManager.js`**: Coordinates OBS source visibility and VLC playback.
7. **`pendingStore.js`**: Atomic write (tmp + rename) persistence for in-flight redemptions. Survives crashes.
8. **`twitchRedemption.js`**: Central redemption dispatcher + Twitch API helpers. Routes redemption events to the registered reward module, manages the generic pending/approval lifecycle (reconciliation + expiry sweep), and can auto-fulfill instant rewards (skipped when a reward sets `autoFulfill: false` for Twitch's skip-approval queue). Tracks each reward's open/closed state (paused/unpaused on Twitch) with `openReward`/`closeReward`/`isRewardOpen`, applied on startup from each reward's `startClosed` flag. Also provides redemption status update and reward pause/unpause API helpers.

### Song Requests (`modules/song_requests/`)
- **`limusic.js`**: Limusic Control API adapter. Sends `/queue/request` with requester attribution and a duration cap, reads `/queue` and `/now-playing` only for chat commands, skips via `/playback/next`, clears queued rows, and resumes or pauses playback only when state needs changing. A read-only WebSocket listener handles song-swap announcements and playback state without HTTP polling.
- **`spotify_resolver.js`**: Parses Spotify track links and resolves title/artist via Spotify's public oEmbed endpoint; the resulting text query goes to Limusic's resolver. Album/playlist links are rejected.

### Personality (`modules/bot_specific/bot_response_modules.js`)
- Responds to greetings + daemon name mentions, threat words, lore character/place names, gratitude, and compliments. Rate-limited per module to prevent spam.

### Timed Commands (`modules/helpers/timed_commands.js`)
- Periodic chat messages/functions defined in `data/timed_commands.json`. Each entry has a randomized offset, interval, optional condition, and type (`message` or `function`). Message entries support interpolating `{MR_MAX_DURATION}` from `config.MR_MAX_DURATION_SECONDS` (used by the `mr_reminder` entry). Adding `"announcement": true` to an entry sends it through the official Twitch announcements API (`modules/functions/announcement.js`) as a colored notice instead of plain chat; the `ageReminder` entry uses this. Currently scheduled: functions `discord` and `socials`, and messages `ssr_reminder`, `mr_reminder`, `checkin`, `ageReminder`. Add new entries in the JSON config; register new `condition` (e.g. `ssrEnabled`, `mrEnabled`) and `function` names in `conditionMap`/`functionMap` in this module. Auto-pauses on stream offline and resumes on online.

---

## Project Structure

```
TwitchBot/
├── .env.example                    # Environment variable template
├── .env                            # Your secrets (gitignored)
├── .gitignore                      # Git ignore rules
├── bot.js                          # Entrypoint: startBot/stopBot orchestration
├── config.js                       # Configuration loader (reads .env)
├── auth.js                         # OAuth token management and refresh
├── obs_watcher.js                  # OBS WebSocket watcher: triggers startBot on OBS connect
├── services/
│   ├── index.js                    # Services barrel export
│   └── Logger.js                   # Centralized logging: console + daily log files
├── commands/
│   ├── chat_integration.js         # Message router, command matching, cooldown dispatch
│   └── registry.js                 # All command implementations and exports
├── modules/
│   ├── bot_specific/
│   │   └── bot_response_modules.js # Daemon personality: greetings, lore, threats, gratitude
│   ├── functions/
│   │   ├── announcement.js          # Official Twitch /announcement (colored chat notice)
│   │   ├── clipping.js             # Twitch clip creation
│   │   ├── followage.js            # Follow age lookup
│   │   ├── currency/
│   │   │   ├── glossels.js          # Glossels virtual currency system
│   │   │   └── glosselsRedeemHandler.js # Points to Glossels instant reward (registers with dispatcher)
│   │   ├── lurk_tracker.js         # Lurk/unlurk tracking
│   │   ├── shoutout.js             # Shoutouts, native /shoutout handler, official Twitch API send
│   │   ├── testing_events.js       # Simulated follow/raid/ad events for testing
│   │   ├── watchtime.js            # Per-viewer watchtime tracking (persisted)
│   │   ├── badges.js               # Resolves a viewer's badges to image URLs
│   ├── helpers/
│   │   ├── ad_schedule_poller.js   # Adaptive ad schedule polling + chat warnings
│   │   ├── bin.js                  # !bin throw + hidden delayed recovery line
│   │   ├── cooldown.js             # Per-user per-command cooldown system
│   │   ├── duels.js                # Duel requests (!armwrestle, !rps, !coinflip) with !accept/!decline/!cancel
│   │   ├── eventsub/
│   │   │   ├── core.js             # EventSub WebSocket hub + subscription registry
│   │   │   └── handlers.js         # Follow, raid, gift sub, ad break + generic redemption subscriptions
│   │   ├── favourite_shoutout.js   # Text shoutout for favourited streamers on first chat
│   │   ├── permissions.js          # Shared moderator/broadcaster/badge checks
│   │   ├── session_gates.js        # Persists/restores per-stream gates across mid-stream restarts
│   │   ├── shield_system.js        # Shield Mode auto-toggle on stream online/offline
│   │   ├── stream-state.js         # Online/offline state pub/sub
│   │   ├── timed_commands.js        # Periodic chat messages/functions from timed_commands.json
│   │   └── twitchRedemption.js     # Redemption dispatcher + Twitch channel point API helpers
│   ├── media_requests/
│   │   ├── downloadService.js      # yt-dlp video download
│   │   ├── metadataService.js      # yt-dlp metadata extraction + validation
│   │   ├── obsController.js        # OBS WebSocket source visibility control
│   │   ├── pendingStore.js         # Persistent pending redemptions (atomic writes)
│   │   ├── playbackManager.js      # Media playback orchestrator (OBS + VLC)
│   │   ├── videoRedeemHandler.js   # Video redemption reward module (registers with dispatcher)
│   │   └── vlcController.js        # VLC HTTP API controller
│   ├── moderation/
│   │   └── link_filter.js          # Link blocking + redeem URL validation
│   ├── overlays/
│   │   ├── overlay_hub.js          # Shared channel-based WS hub for all OBS overlay sources
│   │   ├── top10_overlay.js        # OBS Top 10 leaderboard overlay (hub channel "top10")
│   │   ├── profile_overlay.js      # OBS user-profile overlay (hub channel "profile")
│   │   ├── timer_overlay.js        # OBS Glosso-thon countdown overlay (hub channel "timer")
│   │   └── goals_overlay.js        # OBS Glosso-thon gifted-sub goals overlay (hub channel "goals")
│   └── song_requests/
│       ├── limusic.js              # Limusic Control API and WS listener for SSR
│       └── spotify_resolver.js     # Spotify track link to title/artist query
├── ARG/
│   ├── _filesystem.example/        # Schema examples for the private lore filesystem (safe to track)
│   │   ├── boot/                   # Example report entry
│   │   ├── daemon/                 # Example coherence-gated process log
│   │   ├── external/               # Example node record and gated directory
│   │   └── ports/                  # Example port probe record
│   ├── _filesystem/                # Private in-chat lore filesystem, gitignored on each host
│   │   ├── boot/                   # Boot logs, readme, status, bitrot
│   │   ├── cache/                  # Data fragments
│   │   ├── daemon/                 # Process logs
│   │   ├── evolution/              # Evolution reports and system learning notes
│   │   ├── external/               # External character and linked-world data
│   │   ├── glossles/               # Glossel and handshake records
│   │   ├── hidden/                 # Secret files (locked behind coherence)
│   │   ├── logs/                   # Historical chatroom logs + secret logs
│   │   ├── ports/                  # Port data files (lore unlocks)
│   │   └── social/                 # Warm and play protocol entries (directory gated by port 484; play entry by 777)
│   ├── data/                       # ARG state: ports.json, found_ports.json, state.json
│   └── modules/
│       ├── arg_main.js             # Core ARG logic: terminal, filesystem, probes, coherence, network gamble/transfer
│       └── mother_number.js        # Marsaglia MWC "mother number" generator for handshake rolls
├── data/                           # Runtime persistence (JSON)
│   ├── bot_refresh_token.json
│   ├── broadcaster_refresh_token.json
│   ├── user_data.json
│   ├── network_cache.json
│   ├── moderation.json
│   ├── family.json
│   ├── pendingRedemptions.json
│   ├── state.json
│   ├── stream_gates.json
│   ├── timed_commands.json
│   ├── glossothon.json
│   └── watchtime.json
├── html/                           # OBS browser-source overlays (connect to the overlay hub)
│   ├── top-10.html                 # Top 10 leaderboard (hub channel "top10")
│   ├── user_profile.html           # User profile card (hub channel "profile")
│   ├── Glosso-thon-advert.html     # Glosso-thon event/advert page
│   ├── thon-timer.html             # Glosso-thon countdown/timer overlay (fills its source, about 460x290 recommended)
│   └── thon-goals.html             # Glosso-thon gifted-sub goals overlay (fills its source, about 440x560 recommended)
├── logs/                           # Daily log files (auto-created by Logger)
├── package.json
└── package-lock.json
```

---

## Configuration

Secrets and environment-specific values are stored in `.env` (gitignored). See `.env.example` for all available options. The `data/` directory holds runtime state:

| File | Purpose |
|---|---|
| `data/bot_refresh_token.json` | Bot OAuth refresh token (auto-refreshed) |
| `data/broadcaster_refresh_token.json` | Broadcaster OAuth refresh token (auto-refreshed) |
| `data/user_data.json` | Cross-platform user dictionary (Twitch + Discord). Each entry: `usrName`, `usrId`, `amount`, `lastCheckin`, `discordUserId` (unknown fields are preserved across reloads) |
| `data/network_cache.json` | Network Cache: accumulated lost Glossels from failed handshakes, drainable via rare `drained` outcome |
| `data/moderation.json` | Link filter config: allowed domains, trusted badges, warn cooldown |
| `data/family.json` | Special response pools for Silver and Ace (aliases, neutral and family lines per interaction command) |
| `data/pendingRedemptions.json` | In-flight media request redemptions (atomic writes, survives crashes) |
| `data/timed_commands.json` | Scheduled message/function definitions |
| `data/watchtime.json` | Per-viewer accumulated watchtime (seconds), flushed periodically + on shutdown |
| `data/glossothon.json` | Shared Glosso-thon state: the `active` master switch, the `pins` map (per-overlay visibility for `timer` and `goals`), `giftMinutes` (minutes added per gifted sub), countdown remainder, gifted-sub count, the `goals` unlock list (`[{at, label}, ...]`), and update timestamp. Owned by the timer overlay and read by the goals overlay. Reloaded on require (always as paused) so the timer survives OBS blips and bot restarts and resumes where it left off |
| `data/state.json` | General state |
| `data/stream_gates.json` | Per-stream "gates" persisted across mid-stream restarts: song-request open/closed, media-request open/closed, ARG terminal session (activation, Aether key holder, cwd, connected users, full coherence), already-greeted favourites, and active lurkers. Cleared on stream offline or when the restored title lacks the `Aetherkey` marker |
| `ARG/data/state.json` | ARG coherence level and bit-rot state |
| `ARG/data/ports.json` | Port definitions (what each port number unlocks) |
| `ARG/data/found_ports.json` | Which ports have been discovered |

---

## Architecture Notes

- **OBS-gated startup**: The bot connects to OBS first and only starts all other modules once OBS is online. If OBS disconnects, everything tears down and the bot waits for OBS to reconnect (polls every 20s). `stopBot()` stores its teardown promise and disconnects the tmi client first, and `startBot()` awaits any pending shutdown before starting, so a fast reconnect can't leave two live chat clients (which would double every message).
- **Dual EventSub connections**: The Shield System uses its own dedicated WebSocket for `stream.online`/`stream.offline`. The main EventSub hub (`core.js`) handles follow, raid, native shoutout, gift sub, ad, and media request events. Both auto-reconnect.
- **Stream-state pub/sub**: A simple observer pattern (`onOnline`/`onOffline` in `stream-state.js`) decouples stream lifecycle from individual modules. The ad poller, timed commands, ARG, and shield system all subscribe to it.
- **Browser-source overlays**: All OBS browser-source overlays (currently the Top 10 leaderboard, the user profile, the Glosso-thon timer and the Glosso-thon goals) share one WebSocket server, `overlay_hub.js` (unlike `obsController.js`, which drives OBS via the OBS WebSocket). Each source connects to the same port and selects an isolated named channel with `?overlay=<name>`, so sources stay independent and a new overlay only needs a `registerOverlay()` call. Overlays that animate are spam-safe via a per-channel busy/ACK lock: triggers are dropped until the browser source ACKs back with `{"type":"done"}` after finishing its animation. The timer and goals instead push state (no ACK lock) so they can render continuously. Meanwhile the media playback source is toggled on the currently active scene only (via `obsController.js` with the scene name passed to `SetSceneItemEnabled`), so it never forces the source visible on other scenes.
- **Self-registering handlers**: EventSub handler modules (e.g. `videoRedeemHandler.js`) register at require-time. Redemption reward modules call `registerReward()` on the dispatcher in `twitchRedemption.js`; other subscription types are registered in `handlers.js`. Importing the file is enough to register, no explicit wiring needed.
- **Redemption dispatcher**: All channel point redemptions flow through a generic EventSub `add`/`update` pair in `handlers.js` into `twitchRedemption.js`, which routes to the module registered for each reward id. Rewards define an `onRedeem` plus optional `onResolve`/`onReject`/`onExpire`; if no `onResolve` is given the reward is fulfilled instantly (a reward using Twitch's skip-approval queue sets `autoFulfill: false` so the dispatcher skips the redundant Helix status update). The dispatcher owns the pending store, startup reconciliation, the 5-minute expiry sweep for mod-approval rewards, and each reward's open/closed state (a reward's `startClosed` flag decides whether it begins paused on bot start, e.g. media requests).
- **Atomic persistence**: `pendingStore.js` writes to a `.tmp` file then renames, preventing corruption on crash. All other JSON files are read on demand and written after every mutation.
- **Cooldown system**: Per-user, per-command cooldowns (default 5s). Mods and broadcaster are exempt. `!sr` and `!system handshake` have a 30s cooldown.
- **Permissions**: All moderator, broadcaster, and trusted-badge checks go through `modules/helpers/permissions.js` (`isModerator`, `isBroadcaster`, `isModOrBroadcaster`, `hasBadge`, `requireMod`), so command routing, cooldowns, link filtering, and shoutouts share one implementation.
- **Command matching**: Most commands use regex word-boundary matching (`hasCommand()`). Commands with arguments (`!sr`, `!followage`, `!so`, `!system`/`!sys`, `!sysAdmin`, `!hug`) use `startsWith` instead. `!sysAdmin` is checked before `!sys` to prevent prefix collision.
- **No build step**: Plain CommonJS Node.js. Run directly with `node bot.js`.
