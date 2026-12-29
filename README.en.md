<h1 align="center">osu! Layout — Beatmap Description Editor</h1>

<p align="center">
  <a href="README.md">繁體中文</a> · <a href="README.en.md">English</a> · <a href="https://osulayout.com/">Website</a> · <a href="docs/README.md">Documentation</a>
</p>

An unofficial osu! beatmap description editor with Traditional Chinese and English interfaces. Arrange text, headings, images, credits and difficulty badges as blocks, or edit BBCode directly. Preview your description, then copy it to osu!.

The [public website](https://osulayout.com/) works directly in your browser. Sign in with osu! for online beatmap lookups and description imports; there is nothing to download or run. The **downloaded local edition works without an account or API credentials**. The editor does not publish descriptions, upload images or sync drafts to a server.

The website maintained by ExAlan7588 is **[osulayout.com](https://osulayout.com/)**, and the public source repository is **[ExAlan7588/osulayout-source](https://github.com/ExAlan7588/osulayout-source)**. Deployments on other domains are operated independently. A similar name, matching interface, or osu! login button does not imply endorsement by the maintainer. See [security and project identity](docs/SECURITY.md) for verification and reporting guidance.

## Getting started

1. On the website, open the site and sign in with osu! for online lookups and URL imports. For the downloaded local edition, keep the folder structure and open [index.html](index.html); URL imports also need the local service described below.
2. Choose **Start from scratch** or **Use a layout template**. To look up a beatmap, paste its URL or enter its beatmapset ID: the number after /beatmapsets/, before any # fragment.
3. Arrange blocks, colors and credits, or switch to BBCode. Use the full, website and mobile previews; clicking preview content locates its editor.
4. Run **Pre-publish check**, choose **Copy BBCode**, then paste it into osu! and check the result there before saving.

Clicking the **logo** saves the current draft and returns home. **My work** opens drafts and history or creates a named draft. The **flag button** switches interface language without translating draft contents or custom names. The white character avatar starts osu! login on the public website; after login, click your avatar to open the account menu and sign out. Release notes retain the author's original text when the interface language changes. Administrators can use **撰寫更新紀錄** in the account menu to write, preview, and publish notes. File-based maintenance is also available; see [the changelog guide](docs/CHANGELOG.md).

The signed-in account menu shows your profile banner, name, and osu! profile link, along with sign out and administrator-only settings. Banner details are captured at login; existing sessions and cover changes require signing in again.

System settings provide update checks, confirmed installation, and rollback to the previous version. The backend authorizes these operations using ADMIN_OSU_USER_ID. The updater accepts stable GitHub Releases only from the server-configured UPDATER_REPOSITORY and verifies the fixed source commit, asset hashes, and manifest. Independent deployments can configure their own trusted release and public source repositories in protected server settings. Export and packaging tools must use the same UPDATER_SOURCE_REPOSITORY; the browser cannot choose an update source. See [administrator updates](docs/ADMIN_UPDATES.md) for setup and publishing instructions. Local integration is complete; Release downloads and PM2 switching still require verification in the deployment environment.

Choose **Help translate** in the flag menu to download the Traditional Chinese source zh-Hant.json or an existing language JSON and view its string count and completion. The **Changelog** navigation button is translated; **release-note contents are excluded.** See [the contribution guide](docs/TRANSLATING.md).

Administrators can compare website changelog entries with an update package in system settings, keep either version or edit each entry, and save the merged result. Saving publishes the text immediately; installing the application remains a separate action. This requires the updated release assets and independent updater service. See [administrator updates](docs/ADMIN_UPDATES.md).

For problems, suggestions, or translation submissions, open **Contact and feedback** from the home footer or Help to find osu!, Discord, and Gmail contact details.

## Local service

These startup instructions apply only to the downloaded local edition. Website users do not need to run a .cmd file or start a local service.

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

## Development

The frontend starts at [index.html](index.html); [js/](js/) contains editor logic and [css/](css/) contains styles. The public backend lives in [backend/](backend/) and installs its locked dependencies with `npm ci`. Existing checks are in [tests/](tests/); run `node --test` with a hard 60-second process timeout.

## AI-assisted development

This project uses AI tools to assist with implementation, debugging, interface copy, translation and documentation. ExAlan7588 is responsible for project decisions and maintenance. AI-assisted output can contain errors; assess the actual behavior and source code. This disclosure does not change the licenses of the program or third-party assets.

## License

Copyright © 2026 ExAlan7588.

Licensed under [GNU AGPL version 3](LICENSE), or any later version you choose (AGPL-3.0-or-later), without warranty. Network deployments of modified versions must provide users with free access to the corresponding source as required by section 13. Keep third-party notices and licenses. osu! and related trademarks belong to their respective owners; this project is not affiliated with or endorsed by osu!.
