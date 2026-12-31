---
title: Tips & troubleshooting
nav_order: 90
---

# Tips & troubleshooting

## Back up your vault

This plugin writes to every Markdown file it sees. Before enabling it on a real vault, take a backup (Obsidian Sync snapshot, git commit, filesystem copy, or whatever you normally use). Unexpected interactions with other plugins or sync tools could produce changes you didn't intend.

`updated` holds one date. Text in another format is replaced by one date, and the plugin cannot undo that. A list with values or an object stays as it is, only a list with one date counts as that date. See [Manual front matter](usage.md#manual-front-matter).

## Multi-device sync conflicts

When enabled on multiple devices at once, this plugin can create sync conflicts. It reacts to **all** file modifications — including those produced by your sync tool writing remote changes to disk. If Obsidian is open on two devices simultaneously, each one can trigger front-matter updates in response to the other's syncs, leading to conflict files.

Recommended workarounds:

- Only leave Obsidian running on one device at a time, or
- Enable the plugin on a single device (typically the one where you do most of your editing), or
- Disable the plugin and re-enable it only when you need a bulk update pass.

Relevant context: the original issue that inspired this simplified reimplementation is [beaussan/update-time-on-edit-obsidian#75](https://github.com/beaussan/update-time-on-edit-obsidian/issues/75).

## Excalidraw files are skipped

If you use the Excalidraw plugin, its `.excalidraw.md` files are detected via the plugin's `ExcalidrawAutomate` global and excluded automatically. No extra configuration is required.

## Troubleshooting

### The `updated` / `created` properties are not being written

Check, in order:

1. **The plugin is enabled** — **Settings → Community plugins → Update Time** toggle is on.
2. **The file is not in an excluded folder** — look at the **Folders to exclude** list in the plugin settings; any file inside one of those folders is skipped.
3. **The file is Markdown** — `.md` only. `.canvas`, `.excalidraw.md`, and `Canvas.md` are skipped.
4. **The file is not empty** — an empty body short-circuits the handler.
5. **The file's front matter is valid YAML** — the plugin leaves a file with malformed YAML untouched. It does not tell you so unless [debug mode](configuration.md#debug-mode) is on.

### The `updated` value doesn't change on every edit

That is intentional. `updated` is only refreshed when the file's `mtime` moves ahead of the recorded value by more than one minute. This debounce avoids fighting active edits and reduces diff churn.

### The `updated` value stays behind

Edit the note more than one minute after the time that `updated` shows, stop typing, and wait a few seconds.

**First look at the text of the note**: switch it to **Source mode**, or open the file in another editor. If the new time is there and only the properties show the old one, the plugin did its work and only the display is old. Obsidian does not redraw a property while the cursor is in its field, and it keeps the old value after that until the value changes again. To see the new one, open a note with a different `updated`, then come back.

**Then look at the value in the text.** The properties can show one date and time although the text has something else. These values keep `updated` from moving:

- a list with values, for example `[2024-07-16T13:59:00, 2024-07-16T14:05:00]`, or an object: the plugin leaves it alone
- a long number, for example `20240716135900`: the plugin reads it as a date far in the future

If you do not need such a value, delete it, and the plugin writes a new one with the next edit.

If the text has one date, and it is the old time:

1. Turn on **Settings → Community plugins → Update Time → Troubleshooting → Debug mode**.
2. Open the developer console: `Ctrl+Shift+I` (`Cmd+Option+I` on macOS). Show the **Verbose** level, or you see only warnings and errors.
3. Edit the note, stop typing, and wait until the save delay is over.
4. Look for the message with the path of the note:

| Message                                                    | What it means                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Updated`                                                  | The plugin wrote the value after `after`. Look at the text of the note again, not at the properties. If the text has an older value, something else put it back: another plugin, a sync tool, or a second device.                                                                                                      |
| `Nothing to change in`                                     | Compare `updated` (the value in the note) with `modified` (the time of the file). Within one minute of each other: all is well. `updated` is later: the value lies in the future, and the plugin leaves it alone until that time has passed. Delete the value to get a new one. `updated` is a long number: see above. |
| `Left a list or an object alone in`                        | `updated` holds a list with values or an object. The plugin does not write over it, see above. When `created` was missing, the plugin added it.                                                                                                                                                                        |
| `Skipped`, excluded, empty, or not a note                  | Look at **Folders to exclude**. The note can also be empty, be named `Canvas.md`, or be a drawing for the Excalidraw plugin.                                                                                                                                                                                           |
| `Skipped`, the file has no creation or modification time   | `ctime` or `mtime` is `0`: the disk or network drive does not give that time. The plugin does not touch such a file.                                                                                                                                                                                                   |
| `Failed to update`, front matter is malformed              | The error says which line of the front matter is not valid YAML.                                                                                                                                                                                                                                                       |
| `Failed to update` or `Failed to process`, any other error | The error says why. `Unresolved alias`: a value starts with `*`, put it in quotes. `EBUSY` or `EPERM`: another program holds the file.                                                                                                                                                                                 |
| `Ignored the plugin's own write`                           | Normal. It follows a write.                                                                                                                                                                                                                                                                                            |
| No message at all                                          | The save delay is not over yet, or the plugin did not hear about the change: it is off, or Obsidian did not notice that the file changed. If you close Obsidian or change a setting of the plugin before the save delay is over, the note keeps its old value until the next edit.                                     |

### Property names don't match my existing notes

Currently the property names are hard-coded (`created`, `updated`). Customization is tracked in [issue #2](https://github.com/dsebastien/obsidian-update-time/issues/2).

## Reporting issues

Issues and feature requests: <https://github.com/dsebastien/obsidian-update-time/issues>.
