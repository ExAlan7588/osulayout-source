# osu! Layout — Beatmap Description Editor

[繁體中文](README.md) · [English](README.en.md) · [Website](https://osulayout.com/) · [Documentation](docs/README.md)

An unofficial osu! beatmap description editor with Traditional Chinese and English interfaces. Arrange text, headings, images, credits and difficulty badges as blocks, or edit BBCode directly. Preview your description, then copy it to osu!.

The **local edition works without an account or API credentials**. On the [public website](https://osulayout.com/), osu! login unlocks online beatmap lookups and description imports. The editor does not publish descriptions, upload images or sync drafts to a server.

## Getting started

1. Keep the downloaded folder structure and open [index.html](index.html) in your browser. For online lookups, start the local service as described below.
2. Choose **Start from scratch** or **Use a layout template**. To look up a beatmap, paste its URL or enter its beatmapset ID: the number after /beatmapsets/, before any # fragment.
3. Arrange blocks, colors and credits, or switch to BBCode. Use the full, website and mobile previews; clicking preview content locates its editor.
4. Run **Pre-publish check**, choose **Copy BBCode**, then paste it into osu! and check the result there before saving.

Clicking the **logo** saves the current draft and returns home. **My work** opens drafts and history or creates a named draft. The **flag button** switches interface language without translating draft contents or custom names. The white character avatar starts osu! login on the public website. The changelog also follows the selected language.

## Local service

| Feature | Open HTML directly | Network required |
| --- | --- | --- |
| Text editing, templates, local drafts and .txt import/export | Yes | No, except external media |
| Collage creation from local images and PNG export | Yes | No |
| Automatic difficulty lookup | Start the local service | Yes |
| Remote badges, images and videos | Yes | Yes |
| Public description import and fetching official covers for collages | Start the local service | Yes |

Use [Node.js](https://nodejs.org/) **22.17.1 or later**. The local service has no npm dependencies.

- **Windows:** double-click [啟動編輯器.cmd](啟動編輯器.cmd) and keep its console open.
- **Other platforms or manual startup:** run `node server.js` from the project root, then open [the local website](http://127.0.0.1:18764/). Press Ctrl+C to stop it.

The local service listens only on 127.0.0.1:18764 and has no public authentication or rate limiting. Keep it private. Public hosting requires [the public backend](docs/PUBLIC_DEPLOYMENT.md); static hosting alone cannot provide OAuth or protected APIs.

## Drafts and backups

Drafts, player lists, personal templates and custom materials live in the current browser. Use the same browser profile and origin: opening a file and visiting the local URL can use different draft libraries. Clearing site data can remove them.

Multiple tabs preserve conflicting edits as separate conflict versions. Updates from another tab do not replace text currently being edited. Reopen **My work** to see the latest list.

- **Public descriptions:** import by URL and open as a new draft. The editor reconstructs public formatting; this may differ from the author's original BBCode. Use only content you have permission to use.
- **Personal templates:** .txt export saves template text, not the entire draft library, panel settings, hidden blocks or history.
- **Player lists:** export JSON separately; see [the example format](players.example.json).
- **Collages:** source images are held in the current page. Download the PNG before reloading, upload it yourself and paste its direct URL back into the editor.

## Difficulty badge colors

| Manual star rating | Badge |
| --- | --- |
| Empty | Restore the original rating, or use the template/difficulty name |
| 0★ | Gray NA |
| Above 0★ and below 9★ | Nearest available colored icon from 0.1★ to 8.9★; 0.05★ uses 0.1★ and 8.99★ uses 8.9★ |
| 9★ or higher | Black 9★ icon |

These settings affect display only. Choosing a color preserves the difficulty name.

## Data and hosting

Lookups pass through the backend. The local edition reads public osu! pages; the public edition validates sessions and uses the official API, shared quotas and cache. Remote media still connects to its respective host. Drafts are not uploaded. See [third-party sources](THIRD_PARTY_NOTICES.md) and [deployment instructions](docs/PUBLIC_DEPLOYMENT.md).

Public source exports include program code, dependency locks, licenses and deployment tools. Production-only Easter egg audio, credentials and private handover documents are excluded. The playback code remains available; self-hosters need separately authorized audio. See [release contents and rolling updates](docs/RELEASE_CONTENTS.md).

## Development

The frontend starts at [index.html](index.html); [js/](js/) contains editor logic and [css/](css/) contains styles. The public backend lives in [backend/](backend/) and installs its locked dependencies with `npm ci`. Existing checks are in [tests/](tests/); run `node --test` with a hard 60-second process timeout. No tests were added for this release.

The current translation catalogs are JavaScript modules. A downloadable JSON translation/contribution system is planned separately and is not included in this release.

## AI-assisted development

This project uses AI tools to assist with implementation, debugging, interface copy, translation and documentation. ExAlan7588 is responsible for project decisions and maintenance. AI-assisted output can contain errors; assess the actual behavior and source code. This disclosure does not change the licenses of the program or third-party assets.

## License

Copyright © 2026 ExAlan7588.

Licensed under [GNU AGPL version 3](LICENSE), or any later version you choose (AGPL-3.0-or-later), without warranty. Network deployments of modified versions must provide users with free access to the corresponding source as required by section 13. Keep third-party notices and licenses. osu! and related trademarks belong to their respective owners; this project is not affiliated with or endorsed by osu!.
