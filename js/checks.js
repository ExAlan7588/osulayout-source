(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const PLACEHOLDERS = /使用者(?:[一二]|ID|名稱)|提示標題|提示內容|清單標題|項目[一二]|引用內容|影片ID|example\.com|連結文字|連結提示|區塊標題|圖片網址|\[quote="作者"\]/gi;

  function placeholders(text) {
    return [...text.matchAll(PLACEHOLDERS)].map(match => ({
      get label() { return l10n.t("checks.possibly-unchanged-placeholder-value", [match[0]]); }, start: match.index, length: match[0].length,
    }));
  }

  function imageIssues(images) {
    return images.filter(image => !image.complete || !image.naturalWidth).map(image => {
      const { offset, length } = image.closest('[data-offset]').dataset;
      const status = image.complete ? l10n.t("checks.image-failed-to-load") : l10n.t("checks.image-is-loading");
      return { label: status + '：' + image.src, start: Number(offset), length: Number(length) };
    });
  }

  function locate(source, start, length) {
    const measure = document.createElement('div');
    const style = getComputedStyle(source);
    for (const prop of ['font', 'lineHeight', 'letterSpacing', 'whiteSpace', 'overflowWrap', 'padding', 'tabSize', 'boxSizing']) {
      measure.style[prop] = style[prop];
    }
    measure.style.position = 'fixed';
    measure.style.visibility = 'hidden';
    measure.style.width = source.clientWidth + 'px';
    l10n.text(measure, () => (source.value.slice(0, start) + '\u200b'));
    document.body.append(measure);
    const height = measure.offsetHeight;
    measure.remove();
    source.focus();
    source.setSelectionRange(start, start + length);
    source.scrollTop = height - source.clientHeight / 2;
  }

  function locatePreviewClick(event, select, enabled) {
    const target = event.target;
    if (target.closest('button, [role="button"], audio, iframe')) return;
    const link = target.closest('a[href]');
    if (link && (event.ctrlKey || event.metaKey)) return;
    if (link) event.preventDefault();
    if (!enabled || !global.getSelection().isCollapsed) return;

    const element = target.closest('[data-offset]');
    if (element) return select(Number(element.dataset.offset), Number(element.dataset.length));
    if (link?.dataset.range) {
      const [, start, end] = link.dataset.range.split(':').map(Number);
      select(start, end - start);
    }
  }

  function bind({ dialog, preview, source, refresh, button, locateBlock, previewLocates }) {
    const select = (start, length) => {
      if (source.closest('[hidden]')) return locateBlock(start);
      locate(source, start, length);
    };
    preview.addEventListener('click', event => locatePreviewClick(event, select, previewLocates()));
    dialog.querySelector('.dialog__close').onclick = () => dialog.close();
    button.onclick = () => {
      const warnings = refresh().warnings;
      const issues = placeholders(source.value);
      const images = [...preview.querySelectorAll('.bbcode-image img, .imagemap__image')];
      const update = () => report(dialog, source, { issues: [...issues, ...imageIssues(images)], warnings, images, select });
      const events = new AbortController();
      for (const image of images) {
        image.addEventListener('load', update, { signal: events.signal });
        image.addEventListener('error', update, { signal: events.signal });
        image.loading = 'eager';
      }
      dialog.addEventListener('close', () => events.abort(), { once: true });
      update();
      dialog.showModal();
    };
  }

  function report(dialog, source, { issues, warnings, images, select }) {
    const total = issues.length + warnings.length;
    const summary = total ? l10n.t("checks.value-items-to-review", [total]) : l10n.t("checks.no-syntax-placeholder-or-image-issues");
    l10n.text(dialog.querySelector('[role=status]'), () => (source.value.trim() ? l10n.t("checks.value-checked-value-images", [(total ? l10n.t("checks.value-items-to-review", [total]) : l10n.t("checks.no-syntax-placeholder-or-image-issues")), images.length]) : l10n.t("checks.no-description-entered-yet")));
    const messages = warnings.map(warning => {
      const row = document.createElement('div');
      l10n.text(row, () => (warning));
      return row;
    });
    const buttons = issues.map(issue => {
      const row = document.createElement('button');
      row.className = 'gen__link';
      l10n.text(row, () => (issue.label));
      row.onclick = () => {
        dialog.close();
        select(issue.start, issue.length);
      };
      return row;
    });
    dialog.querySelector('#checkList').replaceChildren(...messages, ...buttons);
  }

  if (typeof module !== 'undefined') module.exports = { placeholders };
  else global.OsuChecks = { bind };
})(globalThis);
