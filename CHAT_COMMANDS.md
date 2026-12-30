# Chat Commands Reference

All commands are case-insensitive and also work inside Twitch replies. Leading @mentions are ignored, so `@TA1LDA3M0N !hug @user` works.

Cooldowns are per user and per command. The default is 5 seconds, with mods and the broadcaster exempt. `!sr` uses a 30 second cooldown, `!watchtime` uses 15 seconds, and `!system handshake` uses 30 seconds. `!accept`, `!decline` and `!cancel` have no cooldown.

Some responses are not listed here. They are meant to be found in chat.

---

# Viewer Commands

## Interactions

| Command | Description |
|---|---|
| `!hug @user` | Send a themed hug to another viewer |
| `!pat @user` / `!headpat @user` | Send a gentle pulse to another viewer |
| `!poke @user` / `!boop @user` | Trigger a brief signal spike at another viewer |
| `!nom @user` | Send a small packet to another viewer |
| `!armwrestle @user` | Challenge someone to an arm wrestle |
| `!rps @user` | Challenge someone to rock paper scissors |
| `!coinflip @user` | Challenge someone to a coin flip |
| `!accept` | Accept a pending duel against you |
| `!decline` | Decline a pending duel against you |
| `!cancel` | Withdraw a duel you started |
| `!bin @user` | Throw someone into the recycling bin. They return after a while |
| `!bonk @user` | Bonk someone, static scatters |

Duels are requests. The named target answers with `!accept` or `!decline`, and the challenger can `!cancel`. Pending requests expire silently after a short time.

## Song Requests

| Command | Description |
|---|---|
| `!sr <name or YouTube URL>` | Request a song. Limusic resolves searches, accepts YouTube URLs directly, and matches Spotify track links to YouTube. Duplicates are rejected |
| `!song` / `!currentsong` | Show the currently playing song |
| `!queue` / `!q` | Show the current song and up to 5 upcoming songs |

The default request length cap is 10 minutes.

## ARG / System Terminal

| Command | Description |
|---|---|
| `!system` | Initialise the ARG terminal |
| `!system help` | Show available subcommands |
| `!system ls` | List directory contents |
| `!system cwd` | Show the current directory |
| `!system dir <path>` | Navigate the virtual filesystem |
| `!system read <path>` | Read a file |
| `!system probe <port>` | Probe a network port |
| `!system connect` | Claim your daily Glossel reward |
| `!system ping` | Restore a little system coherence |
| `!system cache` | View the Network Cache |
| `!system balance` | Check your Glossel balance (also triggers the profile overlay popup) |
| `!system rank` | Check your Glossel rank (also triggers the profile overlay popup) |
| `!system top` | Show the top 5 Glossel holders |
| `!system handshake <amount>` | Gamble Glossels on a network handshake |
| `!system handshake <amount> <user>` | Send Glossels directly to another user, no gamble |

## Social and Community

| Command | Description |
|---|---|
| `!socials` | Show social links |
| `!discord` | Discord link |
| `!watchtime` | Show your watchtime with a themed message (also triggers the profile overlay popup) |
| `!followage` | Show how long you have been following (also triggers the profile overlay popup) |
| `!lurk` | Enter lurk mode. Your next message brings you back |
| `!clip` | Create a clip |
| `!backseat` | Backseat mode |
| `!tail` / `!tails` | Tail responses |
| `!dev` | Developer info |
| `!goals` | Show the Glosso-thon goals |
| `!raid` | Raid info |

---

# Moderator Commands

Moderators and the broadcaster can use everything in the viewer sections plus the commands below.

## Song Requests

| Command | Description |
|---|---|
| `!skip` | Skip the current song |
| `!opensr` / `!startsr` | Open song requests and resume playback if paused |
| `!closesr` / `!stopsr` | Close song requests, pause playback if running, and clear Limusic's queued rows |
| `!clearq` | Clear Limusic's queued rows, the current song keeps playing |

## Media Requests

| Command | Description |
|---|---|
| `!openmr` / `!startmr` | Open media request redemptions |
| `!closemr` / `!stopmr` | Close media request redemptions |

## Community and Overlays

| Command | Description |
|---|---|
| `!so @user1 [@user2 ...]` | Shoutout one or more users. A single user also sends the official Twitch `/shoutout`. Native mod or broadcaster `/shoutout` commands also trigger the bot's custom message. |
| `!thon` | Toggle the Glosso-thon system |
| `!timer` | Toggle the timer run state while Glosso-thon is active |
| `!timer pause` / `!timer resume` | Pause or resume the timer |
| `!timer add [minutes]` | Add minutes to the timer |
| `!timer set [minutes]` | Set the timer to a specific duration |
| `!timer pin` | Pin or unpin the timer overlay |
| `!goals pin` | Pin or unpin the goals overlay |

`!thon` is the master switch for the timer and goals overlays. While it is off, `!timer` and `!goals` do nothing.

## Test Commands

| Command | Description |
|---|---|
| `!testfollow` | Simulate a follow event |
| `!testgift [count]` | Simulate one or more gifted subs |
| `!testraid [name] [viewers]` | Simulate a raid |
| `!testads [duration] [auto\|manual] [name]` | Simulate an ad break |

---

# Broadcaster Commands

Broadcaster only. These control the ARG terminal and do not work for regular mods.

| Command | Description |
|---|---|
| `!sysAdmin grant probe <port>` | Grant probe access |
| `!sysAdmin revoke probe <port>` | Revoke probe access |
| `!sysAdmin bump coherence <amount>` | Increase coherence |
| `!sysAdmin reduce coherence <amount>` | Decrease coherence |
| `!sysAdmin grant glossels <amount> <user>` | Grant Glossels to one user, or use `SYSTEM` to grant to everyone |
| `!sysAdmin revoke glossels <amount> <user>` | Revoke Glossels from one user, or use `SYSTEM` to affect everyone |
| `!sysAdmin grant cache <amount>` | Add Glossels to the Network Cache |
| `!sysAdmin revoke cache <amount>` | Remove Glossels from the Network Cache |

---

# Chance Systems

## Duels

`!armwrestle`, `!rps` and `!coinflip` all resolve as an even duel between the two participants. Once the target accepts, the winner is a 50/50 roll. There is no hidden choice to make, and no stat or balance affects the result.

The narration always stays coherent with the roll. In `!rps`, the winner's throw beats the loser's throw. In `!coinflip`, the coin lands on the side the winner called.

## Network Handshake

`!system handshake <amount>` sends Glossels into an unknown node. The visible MOTHER SEQUENCE roll maps directly to one weighted outcome.

| Outcome | Chance | Effect |
|---|---|---|
| Unstable | 50% | No change, the amount is returned |
| Rejected | 16.5% | Lose the full amount, it is added to the Network Cache |
| Captured | 16.5% | Lose half the amount, the lost half is added to the Network Cache |
| Accepted | 11.8% | The node returns double, net gain of the amount |
| Amplified | 5% | The node returns triple, net gain of twice the amount |
| Drained | 0.2% | Recover the handshake amount plus the entire Network Cache |

`!system handshake <amount> <user>` is a direct transfer, not a gamble.

## Daily Connection Reward

`!system connect` can be claimed once per day. The reward is weighted, so small rewards are common and the largest reward is rare.

| Reward | Chance |
|---|---|
| 8 Glossels | 45.0% |
| 16 Glossels | 27.0% |
| 32 Glossels | 18.0% |
| 64 Glossels | 9.0% |
| 128 Glossels | 0.9% |

Chances are rounded. Rejected and Captured handshakes feed the Network Cache, which can later be recovered by the Drained outcome.
