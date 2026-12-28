# Example Filesystem

This directory is a schema reference for the private ARG lore tree. It is not read by the bot.

Copy this structure to `ARG/_filesystem/` on a machine that hosts the private lore. That path is gitignored and must never be committed. The bot reads it at `ARG/_filesystem/` through `FS_ROOT` in `ARG/modules/arg_main.js`.

## File shape

Each lore entry is a JSON file. The disk filename does not need to match the displayed name.

```json
{
  "filename": "example.rprt",
  "readable": true,
  "corrupted": false,
  "unlockedAtCoherence": 40,
  "unlockedByEvent": "example_event",
  "lockedMessage": [
    "Example locked message line."
  ],
  "content": [
    "Example content line."
  ]
}
```

Fields:

- `filename`: Display name shown by the terminal. It may include an extension. `!system read` strips the extension typed by the user and opens `<name>.json`.
- `readable`: Present on existing entries but not checked by the current code.
- `content`: Array of lines shown one at a time.
- `corrupted`: Optional boolean. Corrupted entries show `corruptedContent` below coherence 60.
- `corruptedContent`: Optional array of degraded lines shown instead of `content` at low coherence.
- `unlockedAtCoherence`: Optional number. The file is hidden below this coherence.
- `unlockedByEvent`: Optional string. The file is hidden until a discovered port has a matching `label` in `ARG/data/ports.json`.
- `lockedMessage`: Optional array. Only the first line is used for file denial.

## Directory metadata

A directory can be gated by placing `_dir_meta.json` inside it:

```json
{
  "lockedBelowCoherence": 40,
  "unlockedByEvent": "example_event",
  "lockedMessage": "Example directory lock message."
}
```

`!system dir` and `!system ls` honor directory locks. Direct `!system read` calls do not check parent directory locks, so event-gated files inside a gated directory need their own `unlockedByEvent` value as well.

## Port data

Port definitions live in `ARG/data/ports.json` and are runtime data. They are not part of the lore tree and are gitignored. A file event gate only opens when a port with the same `label` has been recorded as found in `ARG/data/found_ports.json`.
