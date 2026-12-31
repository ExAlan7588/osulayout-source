<h1 align="center">osu! Layout</h1>
<p align="center">Build your osu! beatmap description with blocks, preview it, and copy the BBCode.</p>

<p align="center">
  <a href="https://osulayout.com/"><strong>Open the editor</strong></a> · <a href="README.md">繁體中文</a> · <a href="docs/DEVELOPMENT.md">Development &amp; deployment</a> · <a href="docs/README.md">Documentation</a>
</p>

Start from a blank draft or a layout template. Add your introduction, images, difficulty badges, and credits while previewing the result. No installation or BBCode knowledge is needed. The interface supports English and Traditional Chinese.

![Block editor and live preview: edit your content on the left and see the description on the right](docs/images/editor-preview.jpg)

*Screenshots show the actual website in Traditional Chinese with a separate example draft. Difficulty names are template defaults.*

## Get started

1. Open **[osulayout.com](https://osulayout.com/)**. Blank drafts and templates work without signing in. Sign in with osu! when you need online beatmap lookups or public description imports.
2. Choose **Start from scratch** or **Use a layout template**. If you already have a beatmap, sign in, paste its URL or beatmapset ID, and choose **Read beatmap**.
3. Arrange your text, images, colors, and block order. Switch between **Full**, **Website**, and **Mobile** previews, or use **BBCode** to edit the source.
4. Run **Pre-publish check**, choose **Copy BBCode**, and paste the result into your beatmap description on osu!. Check the result there before saving.

Select the **osu! Layout logo** to save your draft and return home. On mobile, tap **☰** at the top left to switch between **Home** and **Editor** or open **My work**. You can copy BBCode directly from the top bar while editing.

The editor does not publish descriptions or upload images for you.

## What you can do

| Feature | Use it to |
| --- | --- |
| Block editing | Arrange text, images, links, Notice boxes, difficulty badges, and BN/Mods credits; center the title, introduction, and difficulty list independently |
| Undo and redo | Use the editor buttons or Ctrl+Z / Ctrl+Y (also Ctrl+Shift+Z; Mac: ⌘Z / ⌘⇧Z) for text, blocks, ordering, colors, applied templates, and preview edits |
| Layout templates | Pick Classic, Memoria, Minimal, Pastel, or another style and add your content |
| Live preview | Check full, website, and mobile layouts; click preview content to locate its editor |
| Beatmap data | Sign in to load public beatmap covers and difficulties or import an existing public description |
| Image tools | Build a collage, download a PNG, and define clickable image regions |
| My work | Keep multiple drafts, personal templates, and version history in your browser |
| Preferences | Open the avatar menu to adjust theme color, circular or rounded-square avatars, editor font size, click-to-locate behavior, startup screen, and motion; changes apply immediately and stay in this browser |

<details>
<summary><strong>See layout templates</strong></summary>

![Choose a layout, enter a title and introduction, and preview the template](docs/images/layout-templates.jpg)

</details>

<details>
<summary><strong>See the mobile preview</strong></summary>

![Check how your beatmap description fits a narrow screen using the mobile preview](docs/images/mobile-preview.jpg)

</details>

## Personal templates with fillable fields

1. Finish a reusable layout, then choose **My work → Personal templates → Save as a personal template**.
2. Select existing text in the template content, enter a field name such as Song title, Author, or Credits, and choose **Replace matching text with field**. Every matching occurrence shares the field while keeping the block layout. You can also write markers such as `{{Song title}}` in the editor first.
3. Set default values and save. When you **Apply** or **Insert** the template, fill each field once to update all matching occurrences. Multiple lines are supported; leaving a field empty removes its text.

Choose **Set up fields** on a saved template to change its fields and defaults. Filling or cancelling keeps the original template intact. Full backups preserve field definitions; `.txt` files only keep BBCode and its field markers, without defaults or block settings.

## Drafts and backups

**Drafts are saved in this browser first. After signing in, you can enable account cloud sync.** Choose **Account menu → Account cloud sync → Enable cloud sync**, or open sync settings from My work. This merges and syncs drafts, block and panel settings, version history, personal templates (including fillable fields), and saved players. Sign in with the same osu! account and enable sync on another computer, then open drafts in My work.

Edits sync automatically, and Sync now is also available. Before closing the page, check that it says Synced. Concurrent draft edits are kept as separate versions; conflicting player lists require a choice. Failures show their cause and keep local data; choose Sync now to retry. Pausing, signing out, and deleting cloud data keep local content. Deleting cloud data pauses other devices when they next connect. Custom materials, interface preferences, and cover-tool images are outside the sync scope; keep using full backups for those. See [cloud sync](docs/CLOUD_SYNC.md) for implementation and deployment details.

Undo and redo steps are kept separately for each draft in this page's memory. Reloading or closing the page clears these steps. Continuous typing is grouped into one step, and editing after undo clears the previous redo steps. Saved drafts and the version history below are retained separately.

- Open **My work** to resume drafts, view history, or create a named draft.
- Choose **My work → Full backup / restore → Export full backup** to download a JSON file containing all drafts, blocks and panel settings (including hidden blocks), history, personal templates, custom decorations, saved players, interface language, preview mode, and preferences. Restoring an older backup without preferences keeps your current preferences.
- Choose **Restore from backup**, select a JSON file, and review its date, counts, and active draft. Confirming replaces the data listed above in this browser and reloads the page without merging existing data. Invalid files are rejected before writing. Failed writes reinstate the previous data; any rollback failure is reported explicitly. Export your current data before restoring.
- For just the current draft's BBCode text, use **My work → Personal templates → Export template** to download a `.txt` file. It does not include block settings or the full library.
- Export player lists separately as JSON; see [players.example.json](players.example.json).
- Backups save image and video URLs, not remote source files or sign-in sessions. Temporary collage images are not included. Download the PNG before reloading or restoring, upload it yourself, and paste its direct URL into the editor.

## Common questions

<details>
<summary><strong>Do I need an account or API key?</strong></summary>

Editing text, using templates, previewing, and saving drafts do not require an account. Online beatmap lookups, URL imports, and official cover requests on the website require osu! sign-in. You do not need to apply for an API key. Authorization takes place on the official `osu.ppy.sh` website.

Public-site lookups pass through the website backend. Remote images, badges, and videos may still connect to their respective hosts. See the website's privacy and usage limits page for data retention details.

</details>

<details>
<summary><strong>Can I use a downloaded copy?</strong></summary>

Yes. On the [GitHub source page](https://github.com/ExAlan7588/osulayout-source), choose **Code → Download ZIP**, extract the archive, and keep its folder structure. Open `index.html` to edit, use templates, and import or export `.txt` files without signing in. Remote media still requires an internet connection.

For difficulty lookups, public description imports by URL, or official cover requests, install [Node.js](https://nodejs.org/) first. The project requires version 22.17.1 or later.

- **Windows:** double-click `啟動編輯器.cmd` and keep its console window open.
- **Other platforms:** run `node server.js` from the extracted project directory, then open `http://127.0.0.1:18764/`. Press `Ctrl+C` to stop.

The local service needs no npm dependencies. Opening the HTML file and visiting the local URL can use different draft libraries, so use one method consistently.

</details>

<details>
<summary><strong>How do manual star ratings change badges?</strong></summary>

| Manual rating | Appearance |
| --- | --- |
| Empty | Restore the original badge, or use the template/difficulty name when no rating is available |
| 0★ | Gray NA |
| Above 0★ and below 9★ | The nearest available colored icon between 0.1★ and 8.9★ |
| 9★ or above | Black 9★ icon |

This affects appearance only, without changing the actual beatmap star rating or difficulty name on osu!.

</details>

<details>
<summary><strong>What if a draft is missing, or I edit in multiple tabs?</strong></summary>

Check your original browser, profile, and address first. The website, a directly opened HTML file, and the local URL can each have a different draft library.

If multiple tabs or synced devices edit the same item, both versions are preserved and marked as sync conflict versions in **My work**. Changes from another tab or device do not replace text you are currently typing. Reopen **My work** to see the latest list.

Public description imports reconstruct the visible formatting, so they may differ from the author's original BBCode. Use content you have permission to use.

</details>

## Feedback and contributions

Open **Contact and feedback** from the home footer or Help to find osu!, Discord, and Gmail contact details. Include reproduction steps, the expected and actual result, and screenshots when reporting a problem.

To help translate, choose **Help translate** in the flag menu and read the [translation guide](docs/TRANSLATING.md). To modify the application or host your own site, see the [development and deployment guide](docs/DEVELOPMENT.md). Detailed maintainer documentation is currently in Traditional Chinese.

## Project and license

An unofficial tool maintained by **ExAlan7588**, with no affiliation with or endorsement by osu!. The maintainer's website is **[osulayout.com](https://osulayout.com/)** and the source repository is **[ExAlan7588/osulayout-source](https://github.com/ExAlan7588/osulayout-source)**. Other domains are operated independently; see [security and project identity](docs/SECURITY.md).

AI tools assist with implementation, debugging, interface copy, translation, and documentation. ExAlan7588 is responsible for project decisions and maintenance. AI-assisted output still needs verification against actual behavior and source code.

Copyright © 2026 ExAlan7588. Licensed under [AGPL-3.0-or-later](LICENSE), without warranty. Network deployments of modified versions must provide corresponding source as required by the license. See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled assets and trademarks.
