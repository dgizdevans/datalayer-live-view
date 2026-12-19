# Changelog

## [0.93] — 2026-12-19

Minor release.

### Fixed

- PII check did not find values in URL-encoded form: an email written as `john.doe%40example.com` was not detected; values with `%XX` sequences are now also checked in decoded form

## [0.92] — 2026-12-13

### Added

- PII check, set by `PII_MODE` (`'none'` by default, `'light'`, `'full'`): entries with values that look like personal data are highlighted as `PII | …` and the findings are listed below them as path and value
- `PII_PATTERNS` option: value formats searched anywhere inside string values — email, phone, payment card (confirmed by the Luhn check), IBAN
- `PII_KEY_PATTERNS` option (`'full'` mode): key-name patterns — email, phone, first / last / full name, address, city, postcode, birthdate, country, payment card, bank account, national ID; a matching key flags every value under it
- `pii` color in `COLORS`

## [0.91] — 2026-10-24

### Added

- `PAUSE_ON_UNLOAD` option: pauses in the DevTools debugger (`debugger;` in a `beforeunload` handler) before the page navigates away; off by default, a last-resort option that also pauses on page reload

### Fixed

- `Map` and `Set` in snapshots were logged as empty objects (`{}`); they are now copied as `Map` / `Set`, with circular references inside them marked `[circular]`

## [0.9] — 2026-09-30

Initial release.

### Added

- Logging of every `dataLayer.push` to the console, color-coded by type: `EVENT`, `gtm.*`, `GTAG`, `DATA`
- Detection of `gtag()` calls by `Arguments` object type
- Collapsed group with entries pushed before interception
- Snapshot of each push via recursive copy: circular references marked `[circular]`, DOM elements and functions replaced with readable strings
- `SHOW_GTAG` option to hide `gtag()` calls
- `SHOW_SOURCE` and `FRAMES` options to show the call stack of each push
- `COLORS` option to configure background and text color per type
- Protection against repeated interception, allowing use as a Live Expression
- Return value with container and tag IDs exposed via `google_tag_manager`
