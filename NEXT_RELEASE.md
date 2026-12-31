### Added

- **Debug mode**, under **Troubleshooting** in the settings. Turn it on when a note doesn't get its new `updated` value: the developer console then says what the plugin did with each changed note, and why it left a note alone. It is off by default. The messages can contain note paths, folder names and lines of your front matter, so check them before you share them (#6).
- The troubleshooting page says what to check first, and explains each message.

### Changed

- A list or an object in `updated` is never replaced. It can be a history, or the data of another plugin. Before, a few of these lists were taken for a date and replaced. The one exception, as before: a list with one date becomes a single date at the next edit.

### Fixed

- `updated` gets a date when it only holds an empty list or an empty object. Before, it stayed empty.
