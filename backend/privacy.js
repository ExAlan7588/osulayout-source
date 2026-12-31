'use strict';

const { escapeHtml } = require('./http');
const l10n = require('../js/localization');

// Keep the full text and configured limits readable even with JavaScript disabled.
function message(key, ...params) {
  const values = params.length ? ' data-l10n-params="' + escapeHtml(JSON.stringify(params)) + '"' : '';
  return `<span data-l10n="${key}"${values}>${escapeHtml(l10n.t(key, params))}</span>`;
}

function limit(key, count) {
  return `<div><dt>${message(key)}</dt><dd>${message('privacy.count', count)}</dd></div>`;
}

function privacy(config) {
  const contactLabel = escapeHtml(config.contact);
  const contact = config.contact.startsWith('https://') ? `<a href="${contactLabel}">${contactLabel}</a>` : contactLabel;
  const back = message('privacy.back');
  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#66ccff">
  <title>${escapeHtml(l10n.t('interface.privacy-and-usage-limits'))} · osu! Layout</title>
  <link rel="icon" type="image/svg+xml" href="beatmark.svg">
  <link rel="stylesheet" href="css/nunito.css">
  <link rel="stylesheet" href="css/app.css">
  <link rel="stylesheet" href="css/workspace.css">
  <link rel="stylesheet" href="css/preferences.css">
  <link rel="stylesheet" href="css/privacy.css">
  <script defer src="js/locale-zh-hant.js"></script>
  <script defer src="js/locale-en.js"></script>
  <script defer src="js/localization.js"></script>
  <script defer src="js/preferences.js"></script>
  <script defer src="js/masthead-motion.js"></script>
  <script defer src="js/privacy.js"></script>
</head>
<body>
  <div class="app" data-view="home">
    <div class="masthead" aria-hidden="true"></div>
    <header class="topbar">
      <a class="privacy-brand" href="/"><span class="brand"><img src="beatmark.svg" alt=""></span>osu! Layout</a>
      <nav class="topbar__actions">
        <a class="btn" href="/"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>${back}</a>
      </nav>
    </header>
    <main class="start privacy">
      <header class="start-panel">
        <svg class="start-trail" viewBox="0 0 260 116" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M10 88 94 47" stroke-width="4" stroke-linecap="round" stroke-dasharray="0 13"/>
          <path d="M120 46C178 46 182 124 275 12" stroke-width="44" stroke-linecap="round"/>
          <path class="trail-track" d="M120 46C178 46 182 124 275 12" stroke-width="40" stroke-linecap="round"/>
          <circle cx="120" cy="46" r="35" stroke-width="1.5"/><circle cx="120" cy="46" r="18" stroke-width="2"/>
          <path d="m111 46 6 6 12-13" stroke-width="3" stroke-linejoin="round"/>
        </svg>
        <h1 class="start-title">${message('interface.privacy-and-usage-limits')}</h1>
        <p class="start-hint">${message('privacy.intro')}</p>
      </header>
      <div class="privacy-sections">
        <section>
          <h2><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.5 7 5.5 5.5 0 0 1 18 18Z"/></svg>${message('cloud.title')}</h2>
          <p>${message('privacy.sync')}</p>
          <p>${message('privacy.delete')}</p>
        </section>
        <section>
          <h2><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/></svg>${message('privacy.sign-in')}</h2>
          <p>${message('privacy.identity')}</p>
          <p>${message('privacy.connections')}</p>
        </section>
        <section>
          <h2><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>${message('privacy.activity')}</h2>
          <p>${message('privacy.records')}</p>
          <p>${message('privacy.retention', config.auditDays)}</p>
        </section>
        <section>
          <h2><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></svg>${message('privacy.limits')}</h2>
          <p>${message('privacy.window')}</p>
          <dl>
            ${limit('privacy.player', config.userLimit)}
            ${limit('privacy.source', config.sourceLimit)}
            ${limit('privacy.login', config.loginLimit)}
            ${limit('privacy.api', config.apiLimit)}
          </dl>
        </section>
        <section>
          <h2><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5Z"/><path d="m8 12 3 3 5-6"/></svg>${message('privacy.restrictions')}</h2>
          <p>${message('privacy.admin')}</p>
          <p>${message('privacy.blocked')}</p>
          <p>${message('privacy.contact')}<br>${contact}</p>
        </section>
      </div>
      <footer class="start-footer"><a href="/">${back}</a>　<a href="/source">${message('interface.source-code')}</a></footer>
    </main>
  </div>
</body>
</html>`;
}

module.exports = { privacy };
