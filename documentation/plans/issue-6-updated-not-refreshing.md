# Issue #6 — `updated` stops refreshing after the first write

Tracking: https://github.com/dsebastien/obsidian-update-time/issues/6

Status: **Open. The report is not reproduced and its cause is not known.** The cause that this plan named before, a shift to UTC, is refuted. Do not change `DATE_FORMAT` for this issue.

## Symptom

- Plugin and Obsidian of July 2024. `settings.ignoredFolders` is empty.
- Note made at 12:55. `created` is `2024-07-16`, a date without a time. `updated` is `2024-07-16 13:59`. The file was modified at 14:11.
- "Some notes get an initial `updated`, but editing them doesn't update the time." The daily note does update.

## Refuted: the shift to UTC

The old plan said that Obsidian returns a `Date` in UTC for `updated: 2024-07-16T13:59`, so that the value lies in the future for a user east of Greenwich. It does not:

- `processFrontMatter` parses with the `yaml` package and no options: YAML 1.2, `core` schema. That schema has no timestamp type, so every date is a string. Read in the release archives of Obsidian 1.6.5 (the newest one on the day of the report), 1.6.7 and 1.16.2. Version 1.16.2 tries a fast parser of its own first and falls back to `yaml`; the fast one knows no dates either.
- Even YAML 1.1 leaves the format of the plugin a string: its timestamp needs seconds.
- A string is parsed as local time and written as local time. `src/app/file-change.spec.ts` runs it in Asia/Tokyo and America/New_York.

An offset in `DATE_FORMAT` would repair nothing here, and it would make every existing value unparsable.

## What was tried

`src/app/file-change.spec.ts` runs the real path of a change (event, debounce, `processFile`, `processFrontMatter`, echo of the own write) on `src/test-fake-vault.ts`. The value of the screenshot moves with every later edit, also in the code of July 2024. These do not hold `updated` back either:

- a value with seconds (the "Date & time" field writes those), a date only, another format, an offset, an empty or missing property, a list of one;
- several edits in a row, a save delay above one minute, an edit during the write of the plugin, a metadata cache that is behind, one failed write followed by an edit.

## Found on the way, and repaired

- A list of two, an empty list, an object, or a number beyond every date gave an invalid `Date`. No comparison with it is ever true, so `updated` never moved. `parseDate` now returns `null`, and the value is refreshed (business rule 3). The screenshot shows a date, so this is not the reporter's case.
- Every error of the write that is not a `YAMLParseError` vanished, for example an unresolved alias or a locked file. It is now logged with the path.
- The log itself wrote nothing. **Debug mode** switches it on.

## What can still explain the report

All of these are possible. None is proven.

1. **Only the display was old.** The screenshot shows the properties panel, not the text of the file. Obsidian does not redraw a property while the cursor is in its field, and keeps the old value after that until the value changes again. So the file can hold 14:11 while the panel shows 13:59. Read in 1.6.5 and 1.16.2. For the panel to stay old over several edits, the cursor has to stay in the field. Nothing shows where the cursor was.
2. Something put the old value back after the write: a sync tool, another plugin, a second device.
3. The plugin was off, or Obsidian did not see the change of 14:11.
4. The write of the plugin failed each time for that note. The code of July 2024 hid such an error. This one is weak: the panel shows the properties, so the front matter could be parsed, and if Obsidian saved the file at 14:11, the file could be written.

## Left to do

- [ ] Ask whether the text of such a note, in source mode, has the old time too. This needs no debug mode and separates cause 1 from the rest.
- [ ] Get the messages of the debug mode for a note whose text has the old time. `docs/tips.md`, "The `updated` value stays behind", says how, and what each message points to.
- [ ] Decide what to do with a value in the future. A note written in Tokyo and edited in New York keeps its `updated` for 13 hours of edits, because the format has no offset. Business rule 3 protects a valid value.
- [ ] Decide whether a file without a creation time (`ctime` is `0` on some file systems) should still get `updated`. Today the plugin skips it.
