/* Editor UI logic: live preview, toolbar insertion, drafts, import/export. */
(function () {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  var SAMPLE = window.OSU_SAMPLE_BBCODE || '';
  var STORAGE_KEY = 'osu-description-editor:draft:v1';
  var PREVIEW_MODE_KEY = 'osu-description-editor:preview-mode:v2';
  var PREVIEW_MODES = ['full', 'web', 'mobile'];
  const access = window.OsuAccess;
  const preferences = new window.OsuPreferences.Preferences({ storage: localStorage, localization: l10n });
  new window.OsuPreferencesUI({ document, environment: window, preferences, localization: l10n,
    defaultHue: window.OsuPreferences.DEFAULT_HUE });

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var el = {
    textarea: $('#source'),
    preview: $('#preview'),
    previewPane: $('#previewPane'),
    previewScroll: $('#previewScroll'),
    previewTitle: $('#previewTitle'),
    previewModeBtns: $$('.preview-mode'),
    editorPane: $('#editorPane'),
    workspace: $('#workspace'),
    resizer: $('#resizer'),
    charCount: $('#charCount'),
    lint: $('#lintStatus'),
    toolbar: $('#toolbar'),
    colorInput: $('#colorInput'),
    colorTool: $('#colorInput').parentElement,
    sizeSelect: $('#sizeSelect'),
    copyBtn: $('#copyBtn'),
    importBtn: $('#importBtn'),
    importInput: $('#importInput'),
    sampleBtn: $('#sampleBtn'),
    helpBtn: $('#helpBtn'),
    helpDialog: $('#helpDialog'),
    helpClose: $('#helpClose'),
    hidePreview: $('#hidePreview'),
    closePreview: $('#closePreview'),
    showPreview: $('#showPreview'),
    editorWrap: $('.editor-wrap'),
    emptyState: $('#emptyState'),
    templatesBtn: $('#templatesBtn'),
    templatesDialog: $('#templatesDialog'),
    templatesClose: $('#templatesClose'),
    generatorForm: $('#generatorForm'),
    genBeatmapId: $('#genBeatmapId'),
    genBeatmapHelp: $('#genBeatmapHelp'),
    genAutoBtn: $('#genAutoBtn'),
    genAutoBtnLabel: $('#genAutoBtnLabel'),
    genFetchStatus: $('#genFetchStatus'),
    genMv: $('#genMv'),
    genBg: $('#genBg'),
    genHitsounds: $('#genHitsounds'),
    genMode: $('#genMode'),
    genBn: $('#genBn'),
    genBnLinks: $('#genBnLinks'),
    genMods: $('#genMods'),
    genModsLinks: $('#genModsLinks'),
    tplPreview: $('#tplPreview'),
    tplPreviewEmpty: $('#tplPreviewEmpty'),
    genHint: $('#genHint'),
    genInsertBtn: $('#genInsertBtn'),
    genReplaceBtn: $('#genReplaceBtn'),
    genQueueBtn: $('#genQueueBtn'),
    genViewQueue: $('#genViewQueue'),
    quickCards: $('#quickCards'),
    quickCount: $('#quickCount'),
    quickQueue: $('#quickQueue'),
    quickClear: $('#quickClear'),
    quickHelp: $('#quickHelp'),
    quickStatus: $('#quickStatus'),
    quickInsert: $('#quickInsert'),
    imageDialog: $('#imageDialog'),
    imageDialogClose: $('#imageDialogClose'),
    imageForm: $('#imageForm'),
    imageUrlInput: $('#imageUrlInput'),
    imageHelp: $('#imageHelp'),
    imageChoices: $('#imageChoices'),
    imageChoicesHead: $('#imageChoicesHead'),
    imagePreview: $('#imagePreview'),
    imagePreviewName: $('#imagePreviewName'),
    imagePreviewDims: $('#imagePreviewDims'),
    imagePreviewStatus: $('#imagePreviewStatus'),
    imageInsertBtn: $('#imageInsertBtn'),
    imageCancelBtn: $('#imageCancelBtn'),
    imgHover: $('#imgHover'),
    imgHoverImg: $('#imgHoverImg'),
    imgHoverStatus: $('#imgHoverStatus'),
    imgHoverUrl: $('#imgHoverUrl'),
    imgHoverDims: $('#imgHoverDims'),
  };

  var renderTimer = 0;
  var saveTimer = 0;
  var lastHtml = null;
  var boxState = new Map(); // "index:title" -> bool (expanded)
  let lastGenerated = null;
  var genTimer = 0;
  var beatmapHelpDefault = el.genBeatmapHelp.innerHTML;
  const IMAGE_TIMEOUT_MS = 45000;
  const GENERATOR_DEBOUNCE_MS = 110;
  let genAuto = { seq: 0, loading: false, id: '' };
  let hasRemoteLookup = false;
  const picker = new window.OsuDifficultyPicker({
    root: el.generatorForm,
    reorder: window.OsuReorder,
    templates: window.OsuTemplates,
    editor: new window.OsuDifficultyEditor({ menu: $('#difficultyMenu'), dialog: $('#difficultyEdit') }),
    onChange: updateGenerator,
  });
  var imageCheckTimer = 0;
  var imageDialogState = { token: 0, mode: 'url', covers: null, availability: { fullsize: null, card: null }, selected: '', url: '', valid: false };
  let imageSelection = null;
  const imageObjectUrls = new Set();
  var imageUrlRanges = [];
  var imageHoverUrl = '';
  var imageHoverToken = 0;
  var imageHoverX = 0;
  var imageHoverY = 0;
  var imageHoverVisible = false;

  // ------------------------------------------------------------ draft storage

  let pendingBlocks;
  let panelTarget = null;
  const app = $('.app');
  const dialogs = new window.OsuActionDialog($('#actionDialog'));
  const blockMode = () => app.dataset.view === 'blocks';
  const homeMode = () => app.dataset.view === 'home';
  let editorView = 'blocks';

  function showView(view) {
    const raw = view === 'source';
    const home = view === 'home';
    app.dataset.view = view;
    if (!home) editorView = view;
    for (const editor of $$('.nav-current, #navEditor')) editor.setAttribute('aria-current', home ? 'false' : 'page');
    $('#navHome').setAttribute('aria-current', home ? 'page' : 'false');
    el.workspace.hidden = home;
    el.emptyState.hidden = !home;
    el.toolbar.hidden = el.editorWrap.hidden = !raw;
    $('#blockPane').hidden = !blockMode();
    $('#sourceBtn').setAttribute('aria-pressed', String(raw));
    $('#blocksBtn').setAttribute('aria-pressed', String(blockMode()));
    updatePreviewHelp();
    if (raw) el.textarea.focus();
  }

  function updatePreviewHelp() {
    const enabled = preferences.value.previewLocate;
    l10n.attr(el.preview, 'title', () => enabled ? l10n.t('app.click-text-links-or-images-to',
      [app.dataset.view === 'source' ? l10n.t('app.source') : l10n.t('app.block')]) : l10n.t('preferences.preview-help-off'));
    l10n.text($('#previewInteractionHint'), () => l10n.t(enabled ?
      'interface.click-to-locate-right-click-to' : 'preferences.preview-hint-off'));
  }

  preferences.onChange(updatePreviewHelp);

  function showDraft(draft, view = draft.text || draft.blocks?.length ? 'blocks' : 'home', index = 0) {
    pendingBlocks = undefined;
    clearTimeout(saveTimer);
    $('#rawHelp').hidden = true;
    setSource(draft.text);
    el.textarea.scrollTop = el.previewScroll.scrollTop = 0;
    showView(view);
    recordEdit(draft);
    if (view !== 'source') blocks.open(draft, index);
    restorePanel(draft.panel);
  }

  function syncBlocks(entry) {
    pendingBlocks = entry;
    recordBlockEdit();
    el.copyBtn.disabled = !entry?.text;
    $('#checkBtn').disabled = !entry;
    if (!entry) {
      clearTimeout(renderTimer);
      clearTimeout(saveTimer);
      updateLint([l10n.t("app.the-block-is-incomplete")]);
      return;
    }
    el.textarea.value = entry.text;
    onSourceChanged();
  }

  function insertTemplate(entry) {
    if (app.dataset.view === 'source') return insertBlockText(entry.text);
    insertItems(blocks.parse(entry));
  }

  function beginBlockEditing() {
    if (!saveDraftNow()) return false;
    if (homeNeedsDraft() && !startDraft()) return false;
    if (homeMode()) blocks.open(library.current);
    showView('blocks');
    return true;
  }

  function insertItems(items) {
    if (!beginBlockEditing()) return;
    blocks.show([...blocks.blocks, ...items], blocks.rows.length);
  }

  const library = new window.OsuLibrary({
    storage: localStorage, oldKey: STORAGE_KEY, dialog: $('#libraryDialog'), label: $('#draftName'),
    navigate: showDraft, insert: insertTemplate, download, actions: dialogs,
    edited: draft => recordEdit(draft),
    templates: new window.OsuTemplateDialog({
      dialog: $('#templateFieldsDialog'), fields: window.OsuTemplateFields, localization: l10n,
      compile: compileTemplate,
    }),
    createStore: initial => new window.OsuLibraryStore({
      storage: localStorage, initial, identify: () => crypto.randomUUID(), clock: Date.now,
    }),
  });
  window.addEventListener('storage', event => library.changed(event));

  function compileTemplate(entry) {
    if (!entry.blocks) return entry;
    const items = blocks.parse(entry).map(prepareTemplateBlock);
    return { ...entry, blocks: items, text: window.OsuBlocks.join(items, window.OsuTemplates) };
  }

  function prepareTemplateBlock(block) {
    if (block.type === 'notice') return { ...block, children: block.children.map(prepareTemplateBlock) };
    if (block.type === 'resources') return { ...block, value: window.OsuTemplates.resourceLinks(block) };
    if (block.type !== 'panel') return block;
    const render = options => designs.styledSections(window.OsuTemplates, options);
    return { ...block, value: window.OsuBlocks.panelBlock(block.panel, render).value };
  }

  const editHistory = new window.OsuEditHistory.EditHistory({
    clone: value => structuredClone(value), clock: Date.now,
    changed: state => {
      $('#undoEdit').disabled = !state.undo;
      $('#redoEdit').disabled = !state.redo;
    },
  });
  const historyControls = new window.OsuEditHistory.HistoryControls({
    document, root: el.editorPane, history: editHistory,
    context: () => ({ view: app.dataset.view, index: blocks.index }),
    capture: captureEdit, restore: restoreEdit,
    enabled: () => !homeMode() && !document.querySelector('dialog[open]'),
  });

  function recordEdit(draft, valid = true) {
    const { text, blocks, panel } = draft;
    historyControls.record({ id: draft._record.id, value: { text, blocks, panel, valid } });
  }

  function recordBlockEdit() {
    const panel = blocks.blocks.find(block => block.type === 'panel')?.panel ?? library.current.panel;
    recordEdit({ ...library.current, text: pendingBlocks?.text ?? el.textarea.value, blocks: blocks.blocks, panel }, pendingBlocks !== null);
  }

  function captureEdit() {
    if (pendingBlocks !== undefined) return recordBlockEdit();
    if (blockMode()) return recordEdit(library.current);
    recordEdit({ ...library.current, text: el.textarea.value, blocks: null });
  }

  function restoreEdit(entry) {
    if (entry.value.valid && !library.restoreEdit(entry.value)) return false;
    const view = entry.value.valid && app.dataset.view === 'source' ? 'source' : 'blocks';
    showDraft({ ...library.current, ...entry.value }, view, entry.context.index);
    if (view === 'blocks' && blocks.rows.length) {
      blocks.list.children[blocks.index].querySelector('.block-title').focus({ preventScroll: true });
    }
    historyControls.focus(entry.context, view);
    return true;
  }

  function homeNeedsDraft() {
    return homeMode() && Boolean(library.current.text || library.current.blocks?.length);
  }

  function startDraft(entry) {
    return library.createDraft(l10n.t("app.new-draft-value", [library.state.drafts.length + 1]), entry);
  }

  function goHome() {
    if (homeMode()) return focusStart();
    if (!saveDraftNow()) return;
    resetStart();
    showView('home');
    focusStart();
  }

  function focusStart() {
    $(access.available() ? '#startUrl' : '#startBlank').focus();
  }

  function openLibrary() {
    if (!saveDraftNow()) return;
    if (!library.synchronize()) return;
    $('#libraryDialog').showModal();
    library.refresh();
  }

  $('#libraryBtn').onclick = openLibrary;
  $('#homeBtn').onclick = goHome;
  $('#navHome').onclick = () => { if (!homeMode()) goHome(); };
  $('#navEditor').onclick = () => { if (homeMode()) showView(editorView); };
  $('#draftName').onclick = openLibrary;
  window.addEventListener('pagehide', saveDraftNow);

  function saveDraftNow() {
    clearTimeout(saveTimer);
    if (pendingBlocks === null) {
      $('#blockHint').scrollIntoView({ block: 'nearest' });
      return false;
    }
    if (!pendingBlocks) return library.save(el.textarea.value);
    if (!library.saveBlocks(pendingBlocks)) return false;
    pendingBlocks = undefined;
    return true;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraftNow, 350);
  }

  // ------------------------------------------------------------ live preview

  function boxKey(box, index) {
    var titleEl = $('.bbcode-spoilerbox__link-text', box);
    return index + ':' + (titleEl ? titleEl.textContent : '');
  }

  function restoreBoxStates() {
    var boxes = $$('.bbcode-spoilerbox', el.preview);
    boxes.forEach(function (box, index) {
      var key = boxKey(box, index);
      var open = boxState.has(key) ? boxState.get(key) : true;
      box.classList.toggle('js-spoilerbox--open', open);
      var link = $('.bbcode-spoilerbox__link', box);
      if (link) link.setAttribute('aria-expanded', String(open));
    });
  }

  function updateLint(warnings) {
    if (!warnings.length) {
      l10n.text(el.lint, () => (l10n.t("app.valid-syntax")));
      el.lint.className = 'statusbar__lint statusbar__lint--ok';
      el.lint.removeAttribute('title');
    } else {
      l10n.text(el.lint, () => (l10n.t("app.value-syntax-hints", [warnings.length])));
      el.lint.className = 'statusbar__lint statusbar__lint--warn';
      l10n.attr(el.lint, "title", () => (warnings.join('\n')));
    }
  }

  function applyPreview() {
    imageUrlRanges = collectImageUrlRanges(el.textarea.value);
    hideImageHover();
    var result = window.OsuBBCode.render(el.textarea.value, { locate: true });
    if (result.html !== lastHtml) {
      lastHtml = result.html;
      el.preview.innerHTML = result.html;
      restoreBoxStates();
    }
    updateLint(result.warnings);
    if (blockMode() && !$('#rawHelp').hidden) refreshRaw();
    return result;
  }

  function updateCharCount() {
    l10n.text(el.charCount, () => (el.textarea.value.length.toLocaleString('zh-Hant')));
  }

  function onSourceChanged() {
    if (pendingBlocks === undefined) recordEdit({ ...library.current, text: el.textarea.value, blocks: null });
    updateCharCount();
    updateEmptyState();
    hideImageHover();
    clearTimeout(renderTimer);
    renderTimer = setTimeout(applyPreview, 130);
    scheduleSave();
  }

  function setSource(value) {
    el.textarea.value = value;
    updateCharCount();
    updateEmptyState();
    clearTimeout(renderTimer);
    applyPreview();
  }

  // ------------------------------------------------------------ insertion helpers

  // Selection offsets are relative to the inserted text. History is shared with blocks.
  function replaceSelection(text, selectFrom, selectTo) {
    var ta = el.textarea;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    ta.focus();
    ta.setSelectionRange(start, end);
    ta.setRangeText(text, start, end, 'end');
    if (typeof selectFrom !== 'number') selectFrom = text.length;
    if (typeof selectTo !== 'number') selectTo = selectFrom;
    ta.setSelectionRange(start + selectFrom, start + selectTo);
    onSourceChanged();
  }

  function wrapSelection(open, close, placeholder) {
    var ta = el.textarea;
    var selected = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    var body = selected || placeholder || '';
    replaceSelection(open + body + close, open.length, open.length + body.length);
  }

  function insertBlock(openTag, closeTag) {
    var ta = el.textarea;
    var value = ta.value;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = value.slice(start, end);
    var prefix = start > 0 && value.charAt(start - 1) !== '\n' ? '\n' : '';
    var suffix = end < value.length && value.charAt(end) !== '\n' ? '\n' : '';
    var text = prefix + openTag + '\n' + selected + '\n' + closeTag + suffix;
    var bodyStart = prefix.length + openTag.length + 1;
    replaceSelection(text, bodyStart, bodyStart + selected.length);
  }

  /*
   * Inserts a ready-made block (template output) at the cursor, ensuring it
   * starts and ends on its own lines. selFrom/selTo select a range inside
   * `text` for immediate typing, defaulting to the end of the inserted text.
   */
  function insertBlockText(text, selFrom, selTo) {
    var ta = el.textarea;
    var value = ta.value;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var prefix = start > 0 && value.charAt(start - 1) !== '\n' ? '\n' : '';
    var suffix = end < value.length && value.charAt(end) !== '\n' ? '\n' : '';
    if (typeof selFrom !== 'number') selFrom = text.length;
    if (typeof selTo !== 'number') selTo = selFrom;
    replaceSelection(prefix + text + suffix, prefix.length + selFrom, prefix.length + selTo);
  }

  function insertBox() {
    var ta = el.textarea;
    var value = ta.value;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = value.slice(start, end);
    var prefix = start > 0 && value.charAt(start - 1) !== '\n' ? '\n' : '';
    var suffix = end < value.length && value.charAt(end) !== '\n' ? '\n' : '';
    var title = l10n.t("app.block-title");
    var openTag = '[box=' + title + ']';
    var text = prefix + openTag + '\n' + selected + '\n[/box]' + suffix;
    var titleStart = prefix.length + '[box='.length;
    replaceSelection(text, titleStart, titleStart + title.length);
  }

  function insertLink() {
    var ta = el.textarea;
    var selected = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    var trimmed = selected.trim();
    if (trimmed && /^(?:https?|ftp):\/\/\S+$/i.test(trimmed)) {
      // [url=LINK]text[/url] is the form osu! renders reliably; use the URL
      // itself as the display text.
      var linked = '[url=' + trimmed + ']' + trimmed + '[/url]';
      replaceSelection(linked, linked.length, linked.length);
    } else if (selected) {
      var open = '[url=https://]';
      // select the "https://" part so typing or pasting a URL replaces it
      replaceSelection(open + selected + '[/url]', 5, 5 + 'https://'.length);
    } else {
      var text = l10n.t("app.url-https-example-com-link-text");
      // select the placeholder URL so a pasted link replaces it right away
      replaceSelection(text, 5, 5 + 'https://example.com'.length);
    }
  }

  function insertSimpleRaw(tag, placeholder) {
    var ta = el.textarea;
    var selected = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
    var body = selected || placeholder;
    var text = '[' + tag + ']' + body + '[/' + tag + ']';
    replaceSelection(text, tag.length + 2, tag.length + 2 + body.length);
  }

  function insertYoutube() {
    insertSimpleRaw('youtube', l10n.t("app.video-id"));
  }

  function insertProfile() {
    var ta = el.textarea;
    var selected = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
    if (selected) {
      var href = 'https://osu.ppy.sh/users/' + encodeURIComponent(selected);
      var text = '[url=' + href + ']' + selected + '[/url]';
      replaceSelection(text, text.length, text.length);
    } else {
      // osu! profile links via [url] work everywhere (the [profile] tag only
      // accepts a numeric user id and otherwise stays literal text).
      var template = l10n.t("app.url-https-osu-ppy-sh-users");
      var start = 5 + 'https://osu.ppy.sh/users/'.length;
      replaceSelection(template, start, start + l10n.t("app.user-id").length);
    }
  }

  function insertList(ordered) {
    var ta = el.textarea;
    var value = ta.value;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = value.slice(start, end);
    var openTag = ordered ? '[list=1]' : '[list]';
    var prefix = start > 0 && value.charAt(start - 1) !== '\n' ? '\n' : '';
    var suffix = end < value.length && value.charAt(end) !== '\n' ? '\n' : '';
    var hasSelection = selected.trim() !== '';
    var lines = hasSelection
      ? selected.replace(/\r\n?/g, '\n').split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
      : [];
    if (!lines.length) lines = [l10n.t("app.item-one"), l10n.t("app.item-two")];
    var items = lines.map(function (l) { return '[*]' + l; }).join('\n');
    var text = prefix + openTag + '\n' + items + '\n[/list]' + suffix;
    if (hasSelection) {
      replaceSelection(text, text.length, text.length);
    } else {
      var firstStart = prefix.length + openTag.length + 1 + 3; // right after the first [*]
      replaceSelection(text, firstStart, firstStart + lines[0].length);
    }
  }

  function insertImagemap() {
    var ta = el.textarea;
    var value = ta.value;
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var prefix = start > 0 && value.charAt(start - 1) !== '\n' ? '\n' : '';
    var suffix = end < value.length && value.charAt(end) !== '\n' ? '\n' : '';
    var imageUrl = 'https://example.com/image.png';
    var text = l10n.t("app.value-imagemap-value-10-10-30", [prefix, imageUrl, suffix]);
    var urlStart = prefix.length + '[imagemap]\n'.length;
    replaceSelection(text, urlStart, urlStart + imageUrl.length);
  }

  function applyColor(hex) {
    wrapSelection('[color=' + hex + ']', '[/color]');
  }

  function applySize(size) {
    wrapSelection('[size=' + size + ']', '[/size]');
  }

  var actions = {
    bold: function () { wrapSelection('[b]', '[/b]'); },
    italic: function () { wrapSelection('[i]', '[/i]'); },
    underline: function () { wrapSelection('[u]', '[/u]'); },
    strike: function () { wrapSelection('[s]', '[/s]'); },
    heading: function () { wrapSelection('[heading]', '[/heading]'); },
    centre: function () { wrapSelection('[centre]', '[/centre]'); },
    link: insertLink,
    image: openImageDialog,
    youtube: insertYoutube,
    profile: insertProfile,
    notice: function () { insertBlock('[notice]', '[/notice]'); },
    box: insertBox,
    quote: function () { insertBlock('[quote]', '[/quote]'); },
    code: function () { insertBlock('[code]', '[/code]'); },
    'inline-code': function () { wrapSelection('[c]', '[/c]'); },
    spoiler: function () { wrapSelection('[spoiler]', '[/spoiler]'); },
    list: function () { insertList(false); },
    olist: function () { insertList(true); },
    imagemap: insertImagemap,
  };

  // ------------------------------------------------------------ events: editor

  el.textarea.addEventListener('input', onSourceChanged);

  el.textarea.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var key = e.key.toLowerCase();
    if (key === 'b') { e.preventDefault(); actions.bold(); }
    else if (key === 'i') { e.preventDefault(); actions.italic(); }
    else if (key === 'u') { e.preventDefault(); actions.underline(); }
    else if (key === 'k') { e.preventDefault(); actions.link(); }
  });

  // ------------------------------------------------------------ editor image URL hover preview

  function collectImageUrlRanges(text) {
    var codeRanges = [];
    var codeRe = /\[code\][\s\S]*?\[\/code\]|\[c\][\s\S]*?\[\/c\]/gi;
    var cm;
    while ((cm = codeRe.exec(text))) codeRanges.push([cm.index, codeRe.lastIndex]);
    var ranges = [];
    var re = /\[img\]\s*(https?:\/\/[^\s\[\]]+|\/\/[^\s\[\]]+)\s*\[\/img\]/gi;
    var m;
    while ((m = re.exec(text))) {
      var url = m[1];
      var start = m.index + m[0].indexOf(url);
      var end = start + url.length;
      var inCode = codeRanges.some(function (r) { return start >= r[0] && end <= r[1]; });
      if (!inCode) ranges.push({ start: start, end: end, url: url });
    }
    return ranges;
  }

  function positionImageHover(x, y) {
    imageHoverX = x;
    imageHoverY = y;
    if (!imageHoverVisible) return;
    var rect = el.imgHover.getBoundingClientRect();
    var pad = 8;
    var left = x + 16;
    if (left + rect.width > window.innerWidth - pad) left = x - rect.width - 14;
    if (left < pad) left = pad;
    var top = y + 18;
    if (top + rect.height > window.innerHeight - pad) top = y - rect.height - 14;
    if (top < pad) top = pad;
    el.imgHover.style.left = Math.round(left) + 'px';
    el.imgHover.style.top = Math.round(top) + 'px';
  }

  function hideImageHover() {
    if (!imageHoverVisible) return;
    imageHoverVisible = false;
    imageHoverUrl = '';
    imageHoverToken++;
    el.imgHover.hidden = true;
    el.imgHover.className = 'img-hover';
    el.imgHoverImg.onload = null;
    el.imgHoverImg.onerror = null;
    el.imgHoverImg.removeAttribute('src');
  }

  function showImageHover(url, x, y) {
    var src = /^\/\//.test(url) ? 'https:' + url : url;
    if (imageHoverVisible && imageHoverUrl === src) {
      positionImageHover(x, y);
      return;
    }
    hideImageHover();
    imageHoverVisible = true;
    imageHoverUrl = src;
    var token = ++imageHoverToken;
    el.imgHover.hidden = false;
    el.imgHover.className = 'img-hover is-loading';
    l10n.text(el.imgHoverUrl, () => (src));
    l10n.text(el.imgHoverDims, () => (''));
    l10n.text(el.imgHoverStatus, () => (l10n.t("app.loading")));
    var img = el.imgHoverImg;
    img.onload = function () {
      if (token !== imageHoverToken) return;
      el.imgHover.classList.remove('is-loading');
      el.imgHover.classList.add('is-loaded');
      l10n.text(el.imgHoverDims, () => (img.naturalWidth + ' × ' + img.naturalHeight));
      positionImageHover(imageHoverX, imageHoverY);
    };
    img.onerror = function () {
      if (token !== imageHoverToken) return;
      el.imgHover.classList.remove('is-loading');
      el.imgHover.classList.add('is-error');
      l10n.text(el.imgHoverStatus, () => (l10n.t("app.unable-to-load-image")));
      positionImageHover(imageHoverX, imageHoverY);
    };
    img.src = src;
    positionImageHover(x, y);
  }

  el.textarea.addEventListener('mousemove', function (e) {
    if (el.imageDialog.open || !imageUrlRanges.length) {
      hideImageHover();
      return;
    }
    if (typeof document.caretPositionFromPoint !== 'function') return;
    var pos = document.caretPositionFromPoint(e.clientX, e.clientY);
    if (!pos || pos.offsetNode !== el.textarea) {
      hideImageHover();
      return;
    }
    var hovered = null;
    for (var i = 0; i < imageUrlRanges.length; i++) {
      var range = imageUrlRanges[i];
      if (pos.offset >= range.start && pos.offset <= range.end) {
        hovered = range;
        break;
      }
    }
    if (!hovered) {
      hideImageHover();
      return;
    }
    showImageHover(hovered.url, e.clientX, e.clientY);
  });

  el.textarea.addEventListener('mouseleave', hideImageHover);
  el.textarea.addEventListener('scroll', hideImageHover);
  window.addEventListener('blur', hideImageHover);

  // Keep the textarea focused (and selection intact) while clicking toolbar buttons.
  el.toolbar.addEventListener('mousedown', function (e) {
    if (e.target.closest && e.target.closest('button')) e.preventDefault();
  });

  el.toolbar.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-action]') : null;
    if (!btn) return;
    var fn = actions[btn.dataset.action];
    if (fn) fn();
  });

  el.colorInput.addEventListener('input', function () {
    el.colorTool.style.setProperty('--swatch', el.colorInput.value);
  });

  el.colorInput.addEventListener('change', function () {
    el.colorTool.style.setProperty('--swatch', el.colorInput.value);
    applyColor(el.colorInput.value);
  });

  el.sizeSelect.addEventListener('change', function () {
    var value = el.sizeSelect.value;
    el.sizeSelect.value = '';
    if (value) applySize(value);
  });

  // ------------------------------------------------------------ events: preview

  el.preview.addEventListener('click', function (e) {
    var link = e.target.closest ? e.target.closest('.js-spoilerbox__link') : null;
    if (!link) return;
    e.preventDefault();
    var box = link.closest('.js-spoilerbox');
    if (!box) return;
    var boxes = $$('.bbcode-spoilerbox', el.preview);
    var key = boxKey(box, boxes.indexOf(box));
    var open = !box.classList.contains('js-spoilerbox--open');
    box.classList.toggle('js-spoilerbox--open', open);
    link.setAttribute('aria-expanded', String(open));
    boxState.set(key, open);
  });

  // Remember which images failed so the preview can show their source URL.
  function handleImageError(e) {
    var target = e.target;
    if (target && target.tagName === 'IMG') {
      var wrap = target.closest ? target.closest('.bbcode-image') : null;
      if (wrap) wrap.classList.add('bbcode-image--error');
    }
  }

  el.preview.addEventListener('error', handleImageError, true);
  window.OsuChecks.bind({
    dialog: $('#checkDialog'), button: $('#checkBtn'), source: el.textarea,
    preview: el.preview, refresh: applyPreview, locateBlock: start => blocks.locate(start),
    previewLocates: () => preferences.value.previewLocate,
  });

  // ------------------------------------------------------------ preview show / hide

  function setPreviewVisible(visible) {
    el.previewPane.hidden = !visible;
    el.resizer.hidden = !visible;
    el.showPreview.hidden = visible;
    el.workspace.classList.toggle('preview-hidden', !visible);
    if (visible) applyPreview();
  }

  el.hidePreview.addEventListener('click', function () {
    setPreviewVisible(false);
  });

  el.closePreview.addEventListener('click', function () {
    setPreviewVisible(false);
  });

  el.showPreview.addEventListener('click', function () {
    setPreviewVisible(true);
  });

  // ------------------------------------------------------------ preview mode (full / web / mobile)

  function loadPreviewMode() {
    try {
      var stored = localStorage.getItem(PREVIEW_MODE_KEY);
      return PREVIEW_MODES.indexOf(stored) !== -1 ? stored : 'full';
    } catch (err) {
      return 'full';
    }
  }

  function setPreviewMode(mode) {
    var next = PREVIEW_MODES.indexOf(mode) !== -1 ? mode : 'full';
    el.previewScroll.setAttribute('data-preview-mode', next);
    l10n.text(el.previewTitle, () => (next === 'full' ? 'Full Description' : 'Description'));
    el.previewModeBtns.forEach(function (btn) {
      var active = btn.getAttribute('data-preview-mode') === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    try { localStorage.setItem(PREVIEW_MODE_KEY, next); } catch (err) { /* storage unavailable */ }
  }

  el.previewModeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setPreviewMode(btn.getAttribute('data-preview-mode'));
    });
  });

  // ------------------------------------------------------------ events: top bar

  function flashLabel(btn, message) {
    var label = $('.btn__label', btn);
    if (!label) return;
    l10n.text(label, () => (message));
    btn.classList.add('is-flash');
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(function () {
      l10n.restore(label);
      btn.classList.remove('is-flash');
    }, 1500);
  }

  function copySource() {
    var text = el.textarea.value;
    function done(ok) { flashLabel(el.copyBtn, () => (ok ? l10n.t("app.copied") : l10n.t("app.copy-failed"))); }
    function fallback() {
      const selection = document.createElement('textarea');
      selection.value = text;
      selection.style.position = 'fixed';
      selection.style.opacity = '0';
      document.body.append(selection);
      selection.select();
      let ok;
      try { ok = document.execCommand('copy'); } finally { selection.remove(); }
      done(ok);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else {
      fallback();
    }
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type + ';charset=utf-8' });
    downloadBlob(filename, blob);
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function approveReplacement(title) {
    const draft = library.current;
    if (!draft.text && !draft.blocks?.length) return true;
    return dialogs.ask({
      title, action: () => (l10n.t("app.replace-content")),
      message: () => (l10n.t("app.replace-all-content-in-value-the", [draft.name])),
    });
  }

  async function loadText(text, title) {
    if (!saveDraftNow()) return false;
    if (homeNeedsDraft()) return startDraft({ text });
    if (text === library.current.text) return true;
    if (!await approveReplacement(title)) return false;
    return library.replace({ text }, l10n.t("app.before-value", [title]));
  }

  async function importFile(file) {
    if (!file) return;
    let text;
    try {
      access.require();
      text = await file.text();
      access.require();
    } catch (error) {
      return dialogs.notice(() => (l10n.t("app.unable-to-read-file")), () => (error.message));
    }
    return loadText(text.replace(/\r\n?/g, '\n'), l10n.t("app.import-file"));
  }

  el.copyBtn.addEventListener('click', copySource);
  const players = new window.OsuPlayerBook({ dialog: $('#playersDialog'), storage: localStorage, download, actions: dialogs });
  for (const button of $$('[data-players]')) {
    button.addEventListener('click', () => {
      try {
        players.open(document.getElementById(button.dataset.players));
      } catch (error) {
        return dialogs.notice(() => (l10n.t("app.unable-to-open-the-player-list")), () => (error.message));
      }
    });
  }

  async function loadDescription(id, signal) {
    return access.read('/api/description/' + id, { signal });
  }

  function createDescriptionDraft({ name, text }) {
    const panel = el.templatesDialog.open ? panelSnapshot() : library.current.panel;
    if (!saveDraftNow() || !library.createDraft(name, { text }, panel)) throw new Error($('#draftName').textContent);
    closeTemplates();
    setPreviewVisible(true);
    el.previewScroll.scrollTop = 0;
  }

  const descriptionDialog = new window.OsuDescriptionDialog({
    dialog: $('#descriptionDialog'), description: window.OsuDescription,
    render: window.OsuBBCode.render, load: loadDescription, apply: createDescriptionDraft,
    importFile: () => el.importInput.click(),
    authorize: () => access.require(),
  });
  function openDescription(value = '', fromGenerator = false) {
    try { descriptionDialog.open(value, fromGenerator); } catch (error) {
      if (['account_restricted', 'feature_maintenance'].includes(error.code)) return;
      dialogs.notice(() => (l10n.t("app.login-required")), () => (error.message));
    }
  }
  el.importBtn.onclick = () => openDescription();
  $('#genDescription').onclick = () => openDescription(el.genBeatmapId.value, true);

  el.importInput.addEventListener('change', function () {
    var file = el.importInput.files && el.importInput.files[0];
    el.importInput.value = '';
    importFile(file);
  });

  el.sampleBtn.addEventListener('click', async function () {
    if (await loadText(SAMPLE, l10n.t("app.load-example"))) el.helpDialog.close();
  });

  el.helpBtn.addEventListener('click', function () {
    if (el.templatesDialog.open) el.templatesDialog.close();
    if (typeof el.helpDialog.showModal === 'function') el.helpDialog.showModal();
    else el.helpDialog.setAttribute('open', '');
  });

  el.helpClose.addEventListener('click', function () {
    el.helpDialog.close();
  });

  el.helpDialog.addEventListener('click', function (e) {
    if (e.target === el.helpDialog) el.helpDialog.close();
  });

  function bindCiallo({ trigger, clips, random, onError }) {
    const SILENT_CLICKS = 2;
    let remainingClicks = SILENT_CLICKS;
    let activePlayback = null;
    trigger.addEventListener('click', () => {
      if (remainingClicks > 0) {
        remainingClicks -= 1;
        return;
      }
      const clip = clips[Math.floor(random() * clips.length)];
      const previousPlayback = activePlayback;
      const playback = { clip };
      activePlayback = playback;
      if (previousPlayback) previousPlayback.clip.pause();
      clip.currentTime = 0;
      clip.play().catch(error => {
        // A newer click intentionally interrupts the previous play request.
        if (error.name === 'AbortError' && activePlayback !== playback) return;
        onError(clip, error);
      });
    });
  }

  bindCiallo({
    trigger: $('#cialloTrigger'), clips: $$('audio[data-ciallo]'), random: Math.random,
    onError: (clip, error) => {
      console.error('Ciallo playback failed:', clip.getAttribute('src'), error);
      dialogs.notice(() => (l10n.t("app.unable-to-play-sound")), () => (clip.getAttribute('src') + '：' + error.message));
    },
  });

  function bindSources(dialog, iconUrl) {
    const body = $('.sources-body', dialog);
    const decorations = $('#decorationSources', dialog);
    const afterDecorations = decorations.nextElementSibling;
    const examples = $('#badgeExamples', dialog);
    const sampleRatings = [0, 0.1, 2, 3.3, 4.2, 5, 6.7, 9];
    function example(rating) {
      const cell = document.createElement('span');
      const icon = document.createElement('img');
      icon.alt = '';
      icon.referrerPolicy = 'no-referrer';
      icon.src = iconUrl(rating, 'mania', true);
      cell.append(icon, rating + '★');
      return cell;
    }
    for (const button of $$('[data-sources]')) {
      button.onclick = () => {
        if (!examples.childElementCount) examples.append(...sampleRatings.map(example));
        const fromLibrary = button.dataset.sources === 'materials';
        body.insertBefore(decorations, fromLibrary ? body.firstElementChild : afterDecorations);
        dialog.showModal();
        body.scrollTop = 0;
      };
    }
    dialog.onclick = event => {
      if (event.target === dialog) dialog.close();
    };
  }

  bindSources($('#sourcesDialog'), window.OsuTemplates.difficultyIconUrl);

  // Drag & drop a .txt file anywhere on the page (prevents the browser from navigating to it).
  function hasFiles(e) {
    var dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.types) return Array.prototype.indexOf.call(dt.types, 'Files') !== -1;
    return dt.files && dt.files.length > 0;
  }

  document.addEventListener('dragover', function (e) {
    if (hasFiles(e)) e.preventDefault();
  });

  el.editorPane.addEventListener('dragenter', function (e) {
    if (hasFiles(e)) el.editorPane.classList.add('is-dragover');
  });

  el.editorPane.addEventListener('dragover', function (e) {
    if (hasFiles(e)) el.editorPane.classList.add('is-dragover');
  });

  el.editorPane.addEventListener('dragleave', function (e) {
    if (e.target === el.editorPane || !el.editorPane.contains(e.relatedTarget)) {
      el.editorPane.classList.remove('is-dragover');
    }
  });

  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    el.editorPane.classList.remove('is-dragover');
    if ($('#actionDialog').open) return;
    if ($('#collageDialog').open) return collage.loadFiles([...e.dataTransfer.files]);
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (library.dialog.open && library.tab === 'templates') return library.importTemplate(file);
    importFile(file);
  });

  // ------------------------------------------------------------ resizer

  function setSplit(pct) {
    var clamped = Math.min(72, Math.max(28, pct));
    el.workspace.style.setProperty('--split', clamped.toFixed(2) + '%');
    el.resizer.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }

  function currentSplit() {
    var inline = parseFloat(el.workspace.style.getPropertyValue('--split'));
    if (!isNaN(inline)) return inline;
    return 50;
  }

  var dragPointerId = null;

  el.resizer.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    e.preventDefault();
    dragPointerId = e.pointerId;
    try { el.resizer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    el.workspace.classList.add('is-resizing');
    moveSplitTo(e.clientX);
    el.resizer.focus();
  });

  el.resizer.addEventListener('pointermove', function (e) {
    if (dragPointerId !== e.pointerId) return;
    moveSplitTo(e.clientX);
  });

  function endDrag(e) {
    if (dragPointerId === null) return;
    dragPointerId = null;
    el.workspace.classList.remove('is-resizing');
    try { el.resizer.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  el.resizer.addEventListener('pointerup', endDrag);
  el.resizer.addEventListener('pointercancel', endDrag);

  function moveSplitTo(clientX) {
    var rect = el.workspace.getBoundingClientRect();
    if (rect.width <= 0) return;
    setSplit(((clientX - rect.left) / rect.width) * 100);
  }

  el.resizer.addEventListener('dblclick', function () {
    setSplit(50);
  });

  el.resizer.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setSplit(currentSplit() + (e.key === 'ArrowLeft' ? -3 : 3));
  });

  // ------------------------------------------------------------ image insert dialog

  const IMAGE_DIALOG_HELP = el.imageHelp.textContent;
  var IMAGE_VARIANTS = ['fullsize', 'card'];

  function setImageHelp(text, isError) {
    l10n.text(el.imageHelp, () => (text));
    el.imageHelp.classList.toggle('img-help--error', !!isError);
  }

  function imageCoverCard(variant) {
    return $('.img-choice[data-variant="' + variant + '"]', el.imageChoices);
  }

  function resetImageCoverCard(card) {
    var radio = $('input[type="radio"]', card);
    var img = $('img', card);
    card.classList.remove('is-loading', 'is-loaded', 'is-unavailable');
    radio.disabled = true;
    radio.checked = false;
    img.onload = null;
    img.onerror = null;
    img.removeAttribute('src');
    l10n.text($('.img-choice__status', card), () => (''));
    l10n.text($('.img-choice__dims', card), () => (''));
  }

  function updateImageInsertState() {
    var state = imageDialogState;
    var ok = state.mode === 'beatmap'
      ? !!(state.selected && state.availability[state.selected] === true)
      : !!state.valid;
    el.imageInsertBtn.disabled = !ok;
  }

  function selectImageCoverVariant(variant) {
    var state = imageDialogState;
    if (state.mode !== 'beatmap' || state.availability[variant] !== true) return;
    state.selected = variant;
    IMAGE_VARIANTS.forEach(function (v) {
      var radio = $('input[type="radio"]', imageCoverCard(v));
      radio.checked = v === variant;
    });
    updateImageInsertState();
  }

  function settleImageCoverChoices(token) {
    var state = imageDialogState;
    if (token !== state.token || state.mode !== 'beatmap') return;
    var avail = state.availability;
    if (avail.fullsize === null || avail.card === null) return;
    if (state.selected && avail[state.selected] === true) {
      updateImageInsertState();
      return;
    }
    if (avail.card === true) {
      selectImageCoverVariant('card');
    } else if (avail.fullsize === true) {
      selectImageCoverVariant('fullsize');
    } else {
      state.selected = '';
      l10n.text(el.imageChoicesHead, () => (l10n.t("app.detected-an-osu-beatmap-url-set", [state.covers.id])));
      setImageHelp(l10n.t("app.this-beatmap-has-no-available-cover"), true);
      updateImageInsertState();
    }
  }

  function probeImageCover(variant, token) {
    var card = imageCoverCard(variant);
    var radio = $('input[type="radio"]', card);
    var img = $('img', card);
    var status = $('.img-choice__status', card);
    var dims = $('.img-choice__dims', card);
    resetImageCoverCard(card);
    card.classList.add('is-loading');
    l10n.text(status, () => (l10n.t("app.checking")));
    var settled = false;
    var timer = 0;
    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (token !== imageDialogState.token) return;
      img.onload = null;
      img.onerror = null;
      card.classList.remove('is-loading');
      if (ok) {
        card.classList.add('is-loaded');
        l10n.text(status, () => (''));
        l10n.text(dims, () => (img.naturalWidth + ' × ' + img.naturalHeight));
        radio.disabled = false;
        imageDialogState.availability[variant] = true;
      } else {
        card.classList.add('is-unavailable');
        l10n.text(status, () => (l10n.t("app.cover-not-found")));
        l10n.text(dims, () => (''));
        img.removeAttribute('src');
        radio.disabled = true;
        radio.checked = false;
        imageDialogState.availability[variant] = false;
      }
      settleImageCoverChoices(token);
    }
    timer = setTimeout(function () { finish(false); }, IMAGE_TIMEOUT_MS);
    img.onload = function () { finish(true); };
    img.onerror = function () { finish(false); };
    loadCoverPreview({ variant, token, img, finish });
  }

  function loadCoverPreview({ variant, token, img, finish }) {
    access.read('/api/cover/' + imageDialogState.covers.id + '/' + variant, { format: 'blob' }).then(blob => {
      if (token !== imageDialogState.token) return;
      const objectUrl = URL.createObjectURL(blob);
      imageObjectUrls.add(objectUrl);
      img.onload = () => { finish(true); releaseImageUrl(objectUrl); };
      img.onerror = () => { finish(false); releaseImageUrl(objectUrl); };
      img.src = objectUrl;
    }).catch(error => {
      if (token !== imageDialogState.token) return;
      finish(false);
      setImageHelp(error.message, true);
    });
  }

  function resetImageDialog() {
    for (const url of imageObjectUrls) releaseImageUrl(url);
    clearTimeout(imageCheckTimer);
    imageCheckTimer = 0;
    var state = imageDialogState;
    state.token++;
    state.mode = 'url';
    state.covers = null;
    state.availability = { fullsize: null, card: null };
    state.selected = '';
    state.url = '';
    state.valid = false;

    var previewImg = $('img', el.imagePreview);
    previewImg.onload = null;
    previewImg.onerror = null;
    previewImg.removeAttribute('src');
    el.imagePreview.className = 'img-preview';
    el.imagePreview.hidden = true;
    l10n.text(el.imagePreviewName, () => (''));
    l10n.text(el.imagePreviewDims, () => (''));
    l10n.text(el.imagePreviewStatus, () => (''));
    el.imageChoices.hidden = true;
    return previewImg;
  }

  function updateImageDialog() {
    const previewImg = resetImageDialog();
    const raw = el.imageUrlInput.value.trim();
    const token = imageDialogState.token;
    if (!raw) {
      setImageHelp(IMAGE_DIALOG_HELP, false);
      updateImageInsertState();
      return;
    }

    const beatmapId = window.OsuTemplates.parseBeatmapsetId(raw);
    if (beatmapId) return previewBeatmapCover(beatmapId, token);
    previewExternalImage({ raw, token, previewImg });
  }

  function previewBeatmapCover(id, token) {
    if (!access.available()) {
      setImageHelp(l10n.t("app.log-in-with-osu-to-look"), true);
      updateImageInsertState();
      return;
    }
    try { access.require(); } catch (error) {
      setImageHelp(error.message, true);
      updateImageInsertState();
      return;
    }
    imageDialogState.mode = 'beatmap';
    imageDialogState.covers = window.OsuTemplates.coverUrlsFromBeatmapsetId(id);
    el.imageChoices.hidden = false;
    l10n.text(el.imageChoicesHead, () => (l10n.t("app.detected-an-osu-beatmap-url-set-2", [id])));
    setImageHelp(IMAGE_DIALOG_HELP, false);
    updateImageInsertState();
    IMAGE_VARIANTS.forEach(variant => probeImageCover(variant, token));
  }

  function previewExternalImage({ raw, token, previewImg }) {
    const state = imageDialogState;
    var normalized = window.OsuTemplates.normalizeUrl(raw);
    if (!/^https?:\/\/[^\s\[\]<>"']+$/i.test(normalized) || !URL.canParse(normalized)) {
      setImageHelp(l10n.t("app.enter-a-valid-image-url-beginning"), true);
      updateImageInsertState();
      return;
    }
    state.url = normalized;
    state.valid = true;
    updateImageInsertState();
    setImageHelp(IMAGE_DIALOG_HELP, false);
    el.imagePreview.hidden = false;
    el.imagePreview.className = 'img-preview is-loading';
    l10n.text(el.imagePreviewName, () => (normalized));
    l10n.text(el.imagePreviewStatus, () => (l10n.t("app.loading")));
    previewImg.onload = function () {
      if (token !== imageDialogState.token) return;
      el.imagePreview.classList.remove('is-loading');
      el.imagePreview.classList.add('is-loaded');
      l10n.text(el.imagePreviewDims, () => (previewImg.naturalWidth + ' × ' + previewImg.naturalHeight));
    };
    previewImg.onerror = function () {
      if (token !== imageDialogState.token) return;
      el.imagePreview.classList.remove('is-loading');
      el.imagePreview.classList.add('is-error');
      l10n.text(el.imagePreviewStatus, () => (l10n.t("app.preview-unavailable-you-can-still-insert")));
    };
    previewImg.src = normalized;
  }

  function imageDialogResolvedUrl() {
    var state = imageDialogState;
    if (state.mode === 'beatmap') {
      return state.selected && state.covers ? state.covers[state.selected] : '';
    }
    return state.valid ? state.url : '';
  }

  function openImageDialog({ onPick, initial, submitLabel = l10n.t("app.insert") } = {}) {
    hideImageHover();
    if (el.helpDialog.open) el.helpDialog.close();
    var ta = el.textarea;
    imageSelection = { start: ta.selectionStart, end: ta.selectionEnd, onPick };
    l10n.text(el.imageInsertBtn, () => (submitLabel));
    var selected = initial ?? ta.value.slice(imageSelection.start, imageSelection.end).trim();
    var wrapped = /^\[img\]\s*([\s\S]*?)\s*\[\/img\]$/i.exec(selected);
    if (wrapped) selected = wrapped[1].trim();
    el.imageUrlInput.value = selected && !/\s/.test(selected) ? selected : '';
    if (typeof el.imageDialog.showModal === 'function') {
      if (!el.imageDialog.open) el.imageDialog.showModal();
    } else {
      el.imageDialog.setAttribute('open', '');
    }
    updateImageDialog();
    el.imageUrlInput.focus();
    el.imageUrlInput.select();
  }

  function closeImageDialog() {
    clearTimeout(imageCheckTimer);
    imageCheckTimer = 0;
    imageDialogState.token++;
    if (el.imageDialog.open) el.imageDialog.close();
    else el.imageDialog.removeAttribute('open');
  }

  function insertImageFromDialog() {
    var url = imageDialogResolvedUrl();
    if (!url) return;
    const { start, end, onPick } = imageSelection;
    closeImageDialog();
    if (onPick) return onPick(url);
    var ta = el.textarea;
    ta.focus();
    ta.setSelectionRange(start, end);
    var text = '[img]' + url + '[/img]';
    replaceSelection(text, text.length, text.length);
  }

  el.imageDialogClose.addEventListener('click', closeImageDialog);
  el.imageCancelBtn.addEventListener('click', closeImageDialog);

  el.imageDialog.addEventListener('click', function (e) {
    if (e.target === el.imageDialog) closeImageDialog();
  });

  el.imageDialog.addEventListener('close', function () {
    if (el.imageDialog.open) return;
    imageSelection = null;
    clearTimeout(imageCheckTimer);
    imageCheckTimer = 0;
    imageDialogState.token++;
  });

  el.imageForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (imageCheckTimer) {
      clearTimeout(imageCheckTimer);
      imageCheckTimer = 0;
      updateImageDialog();
    }
    if (!el.imageInsertBtn.disabled) insertImageFromDialog();
  });

  el.imageUrlInput.addEventListener('input', function () {
    clearTimeout(imageCheckTimer);
    imageCheckTimer = setTimeout(updateImageDialog, 240);
  });

  el.imageUrlInput.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    // Flush a pending debounced check so Enter inserts what is typed.
    if (imageCheckTimer) {
      clearTimeout(imageCheckTimer);
      imageCheckTimer = 0;
      updateImageDialog();
    }
  });

  el.imageChoices.addEventListener('change', function (e) {
    if (!e.target || e.target.name !== 'imageCoverVariant') return;
    selectImageCoverVariant(e.target.value);
  });

  // ------------------------------------------------------------ templates dialog

  function updateEmptyState() {
    const empty = !el.textarea.value;
    el.previewScroll.hidden = empty;
    $('#previewEmpty').hidden = !empty;
    el.copyBtn.disabled = empty;
    $('#checkBtn').disabled = false;
  }

  var templatesTabs = $$('.dialog__tab', el.templatesDialog);
  var templatesPanels = $$('.tpl-panel', el.templatesDialog);

  function selectTemplatesTab(name) {
    templatesTabs.forEach(function (tab) {
      var active = tab.dataset.tab === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    const target = templatesTabs.find(tab => tab.dataset.tab === name).getAttribute('aria-controls');
    templatesPanels.forEach(function (panel) {
      panel.hidden = panel.id !== target;
    });
    $('.dialog__body--templates', el.templatesDialog).scrollTop = 0;
    if (name === 'generator') updateGenerator();
    if (name === 'materials') studio.preview();
  }

  function closeTemplates() {
    if (el.templatesDialog.open) el.templatesDialog.close();
    else el.templatesDialog.removeAttribute('open');
  }

  function setPanelPage(id) {
    $('#genIntroBtn').hidden = app.dataset.view !== 'home' || id !== 'mapFields';
    for (const page of $$('.panel-page')) page.hidden = page.id !== id;
    for (const button of $$('.panel-pages button')) {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-controls') === id));
    }
    $('#generatorForm .gen__fields').scrollTop = 0;
    $('.dialog__body--templates', el.templatesDialog).scrollTop = 0;
  }

  for (const button of $$('.panel-pages button')) {
    button.onclick = () => setPanelPage(button.getAttribute('aria-controls'));
  }

  function openTemplates(tab, index = null, page = 'mapFields') {
    if (!saveDraftNow()) return;
    panelTarget = index;
    l10n.text($('#templatesTitle'), () => (app.dataset.view === 'home' ? l10n.t("app.create-a-beatmap-description") : l10n.t("app.templates-and-panel-builder")));
    setPanelPage(page);
    if (el.helpDialog.open) el.helpDialog.close();
    const raw = app.dataset.view === 'source';
    const start = raw ? el.textarea.selectionStart : 0;
    const end = raw ? el.textarea.selectionEnd : 0;
    quickList.start(start, end);
    const activePanel = blockMode() ? blocks.rows[blocks.index]?.block.panel : null;
    studio.prepare(el.textarea.value.slice(start, end), activePanel?.layout ?? library.current.panel?.layout);
    if (!raw) l10n.text($('#materialInsert'), () => (l10n.t("app.add-blocks")));
    selectTemplatesTab(tab);
    if (typeof el.templatesDialog.showModal === 'function') {
      if (!el.templatesDialog.open) el.templatesDialog.showModal();
    } else {
      el.templatesDialog.setAttribute('open', '');
    }
  }

  function generatorOptions() {
    return {
      beatmapsetId: el.genBeatmapId.value,
      coverUrl: $('#panelCover').value.trim(),
      coverRegions: panelCoverRegions,
      mv: el.genMv.value,
      hitsounds: el.genHitsounds.value,
      bg: el.genBg.value,
      mode: el.genMode.value,
      difficulties: picker.selected,
      order: generatorOrder, notice: $('#panelNotice').checked,
      layout: studio.layout, title: $('#panelTitle').value, message: $('#panelMessage').value,
      decorations: studio.decorations.read(),
      centerTitle: $('#panelTitleCenter').checked, centerMessage: $('#panelMessageCenter').checked,
      centerDifficulties: $('#panelDifficultiesCenter').checked,
      display: Object.fromEntries($$('#badgeOptions input').map(input => [input.value, input.checked])),
      bnText: el.genBn.value,
      bnLinks: el.genBnLinks.checked,
      modsText: el.genMods.value,
      modsLinks: el.genModsLinks.checked,
    };
  }

  function panelSnapshot() {
    const { difficulties, ...fields } = generatorOptions();
    return { ...fields, badges: picker.snapshot() };
  }

  function restorePanel(panel) {
    hasRemoteLookup = false;
    const opts = panel ?? initialPanel;
    generatorOrder = window.OsuDesigns.panelOrder(opts);
    $('#panelNotice').checked = opts.notice !== false;
    panelCoverRegions = opts.coverRegions ?? [];
    $('#panelCover').value = opts.coverUrl ?? '';
    clearTimeout(genTimer);
    genTimer = 0;
    const fields = { genBeatmapId: 'beatmapsetId', genMv: 'mv', genHitsounds: 'hitsounds', genBg: 'bg',
      genBn: 'bnText', genMods: 'modsText', panelTitle: 'title', panelMessage: 'message' };
    for (const [id, name] of Object.entries(fields)) document.getElementById(id).value = opts[name];
    $('#panelTitleCenter').checked = Boolean(opts.centerTitle);
    $('#panelMessageCenter').checked = Boolean(opts.centerMessage);
    $('#panelDifficultiesCenter').checked = Boolean(opts.centerDifficulties);
    el.genBnLinks.checked = opts.bnLinks;
    el.genModsLinks.checked = opts.modsLinks;
    for (const input of $$('#badgeOptions input')) input.checked = Boolean(opts.display[input.value]);
    studio.restoreLayout(opts.layout);
    studio.decorations.restore(studio.layout, opts.decorations);
    const id = window.OsuTemplates.parseBeatmapsetId(opts.beatmapsetId);
    const loaded = opts.badges.preset === 'beatmap';
    setLookup(loaded ? id : '', false);
    picker.resume(opts.badges, id);
    setAutoStatus('ok', () => (loaded ? l10n.t("app.restored-saved-beatmap-data-and-difficulty") : ''));
    lastGenerated = null;
  }

  function setAutoStatus(kind, message) {
    el.genFetchStatus.hidden = !message;
    l10n.text(el.genFetchStatus, () => (message || ''));
    el.genFetchStatus.className = 'gen__help gen__fetch' + (kind ? ' gen__fetch--' + kind : '');
  }

  function setLookup(id, loading) {
    genAuto = { seq: genAuto.seq + 1, id, loading };
    el.genAutoBtn.disabled = loading || !access.available();
    el.genAutoBtn.dataset.loading = String(loading);
    l10n.text(el.genAutoBtnLabel, () => (loading ? l10n.t("app.reading") : l10n.t("app.read-difficulties")));
  }

  function resetAutoDifficulties() {
    setLookup('', false);
    picker.unload();
    setAutoStatus('', '');
  }

  function syncAutoDifficulties() {
    if (!genAuto.id) return;
    const parsed = window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value);
    if (parsed !== genAuto.id) resetAutoDifficulties();
  }

  async function loadBeatmapsetInfo(id) {
    const raw = await access.read('/api/beatmapsets/' + id);
    const set = window.OsuTemplates.normalizeBeatmapset(raw);
    if (!set || set.id !== id) throw l10n.error(() => (l10n.t("app.the-returned-beatmap-data-is-invalid")));
    return set;
  }

  function finishLookup(request, set, error) {
    if (request.seq !== genAuto.seq) return;
    if (window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value) !== request.id) {
      resetAutoDifficulties();
      updateGenerator();
      return;
    }
    setLookup(request.id, false);
    if (error) {
      setAutoStatus('error', () => (error.message));
    } else if (!set.beatmaps.length) {
      setAutoStatus('error', () => (l10n.t("app.this-beatmap-currently-has-no-difficulties")));
    } else {
      hasRemoteLookup = true;
      picker.load(set);
      const title = set.title ? '《' + set.title + '》' : '#' + request.id;
      const guests = set.beatmaps.filter(item => item.guestMappers).length;
      const incomplete = set.beatmaps.some(item => item.guestMappers == null);
      const owners = guests ? l10n.t("app.value-include-guest-mapper-credits", [guests]) : '';
      const info = incomplete ? l10n.t("app.some-mapper-data-is-missing-you") : '';
      setAutoStatus('ok', () => (l10n.t("app.read-value-difficulties-from-value-valuevalue", [title, set.beatmaps.length, (guests ? l10n.t("app.value-include-guest-mapper-credits", [guests]) : ''), (incomplete ? l10n.t("app.some-mapper-data-is-missing-you") : '')])));
    }
    updateGenerator();
  }

  function runAutoGenerate() {
    if (!access.available()) return setAutoStatus('error', () => (l10n.t("app.log-in-with-osu-before-reading")));
    const id = window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value);
    if (!id) {
      el.genBeatmapHelp.classList.add('gen__help--error');
      l10n.text(el.genBeatmapHelp, () => (l10n.t("app.enter-a-beatmapset-id-or-paste")));
      el.genBeatmapId.focus();
      return;
    }
    normalizeBeatmapIdInput();
    setLookup(id, true);
    updateGenerator();
    const request = genAuto;
    setAutoStatus('', () => (l10n.t("app.reading-difficulties-for-beatmapset-value", [id])));
    loadBeatmapsetInfo(id).then(
      set => finishLookup(request, set),
      error => finishLookup(request, null, error)
    );
  }

  function updateBeatmapHelp() {
    var idState = window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value);
    if (idState === null) {
      el.genBeatmapHelp.classList.add('gen__help--error');
      l10n.text(el.genBeatmapHelp, () => (l10n.t("app.enter-a-numeric-id-or-paste")));
    } else if (el.genBeatmapHelp.classList.contains('gen__help--error')) {
      el.genBeatmapHelp.classList.remove('gen__help--error');
      el.genBeatmapHelp.innerHTML = beatmapHelpDefault;
      l10n.apply(el.genBeatmapHelp);
    }
  }

  function updateGenerator() {
    syncAutoDifficulties();
    updateBeatmapHelp();
    const options = generatorOptions();
    let text;
    try {
      text = window.OsuDesigns.styledSections(window.OsuTemplates, options);
    } catch (error) {
      lastGenerated = null;
      l10n.text(el.genHint, () => (error.message));
      el.tplPreview.replaceChildren();
      el.tplPreviewEmpty.hidden = true;
      for (const button of [el.genInsertBtn, el.genReplaceBtn, el.genQueueBtn, $('#panelToBlocks')]) button.disabled = true;
      return;
    }
    const hasDraft = !homeMode() && Boolean(el.textarea.value || library.current.blocks?.length);
    l10n.text(el.genReplaceBtn, () => (panelTarget !== null ? l10n.t("app.update-panel") : hasDraft ? l10n.t("app.replace-all-content") : l10n.t("app.use-in-editor")));
    el.genInsertBtn.hidden = !hasDraft || panelTarget !== null;
    l10n.text(el.genInsertBtn, () => (blockMode() ? l10n.t("app.add-blocks") : l10n.t("app.insert-at-cursor")));
    el.genQueueBtn.hidden = panelTarget !== null;
    for (const button of [el.genInsertBtn, el.genReplaceBtn, el.genQueueBtn, $('#panelToBlocks')]) {
      button.disabled = !text || genAuto.loading;
    }
    if (text === lastGenerated) return;
    lastGenerated = text;
    if (!text) {
      el.tplPreview.innerHTML = '';
      el.tplPreviewEmpty.hidden = false;
      l10n.text(el.genHint, () => (l10n.t("app.no-content-yet")));
    } else {
      var result = window.OsuBBCode.render(text);
      el.tplPreview.innerHTML = result.html;
      el.tplPreviewEmpty.hidden = true;
      l10n.text(el.genHint, () => (l10n.t("app.will-generate-value-charactersvalue", [text.length.toLocaleString('zh-Hant'), result.warnings.length ? l10n.t("app.value-formatting-hints", [result.warnings.length]) : ''])));
    }
  }

  function scheduleGeneratorUpdate() {
    clearTimeout(genTimer);
    genTimer = setTimeout(function () {
      genTimer = 0;
      updateGenerator();
    }, GENERATOR_DEBOUNCE_MS);
  }

  function flushGeneratorUpdate() {
    if (!genTimer) return;
    clearTimeout(genTimer);
    genTimer = 0;
    updateGenerator();
  }

  function bindQuickCards() {
    for (const tpl of window.OsuTemplates.quick) {
      const card = $('[data-tpl="' + tpl.id + '"]', el.quickCards);
      l10n.text($('.tpl-card__title', card), () => l10n.caption(tpl.title));
      l10n.text($('.tpl-card__desc', card), () => tpl.desc);
      l10n.text($('.tpl-card__code code', card), () => tpl.example);
      l10n.text($('[data-insert-tpl]', card), () => l10n.t('quick.insert-separately'));
      l10n.text($('[data-add-tpl]', card), () => '＋ ' + l10n.t('app.add-to-queue'));
    }
  }

  function renderQuickCards() {
    var T = window.OsuTemplates;
    el.quickCards.innerHTML = T.quick.map(function (tpl) {
      var controls = '';
      if (tpl.control === 'difficulty') {
        controls = '<div class="gen__checks tpl-card__controls">' + T.badgeOrder.map(function (name) {
          var dot = T.diffColors[name];
          return '<label class="check-chip" style="--dot:' + dot + '">' +
            '<input type="checkbox" name="quickDifficulty" value="' + name + '" checked><span>' + name + '</span></label>';
        }).join('') + '</div>';
      }
      return l10n.t("app.valuevaluevaluevalueinsert-separately-add-to-queue", [tpl.id, tpl.icon, escapeHtml(tpl.title), escapeHtml(tpl.desc), controls, escapeHtml(tpl.example), tpl.id, tpl.id]);
    }).join('');
    bindQuickCards();
    const controls = $('.tpl-card__controls', el.quickCards);
    window.OsuReorder.bind(controls, {
      item: '.check-chip', handle: '.check-chip',
      onMove(from, to) {
        const ordered = window.OsuReorder.move([...controls.children], from, to);
        controls.replaceChildren(...ordered);
        $('input', ordered[to]).focus();
      },
    });
  }

  function queueButton(action, index, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = action;
    button.dataset.index = String(index);
    l10n.text(button, () => (action === 'earlier' ? '←' : '×'));
    l10n.attr(button, "title", () => (l10n.t("app.value-item-value-value", [action === 'earlier' ? l10n.t("app.move-earlier") : l10n.t("app.remove"), index + 1, label])));
    l10n.attr(button, 'aria-label', () => (button.title));
    return button;
  }

  function queueItem(entry, index) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    l10n.text(label, () => ((index + 1) + '. ' + entry.title));
    l10n.attr(item, "title", () => (entry.text));
    if (index > 0) item.append(queueButton('earlier', index, entry.title));
    item.append(label, queueButton('remove', index, entry.title));
    return item;
  }

  function renderQueue(entries, hasSelection) {
    const count = entries.length;
    const empty = count === 0;
    l10n.text(el.quickStatus, () => (empty ? l10n.t("app.insertion-queue") : l10n.t("app.insertion-order-value-items", [count])));
    el.quickHelp.hidden = !empty;
    l10n.text(el.quickCount, () => (String(count)));
    el.quickCount.hidden = empty;
    el.quickQueue.hidden = empty;
    el.quickClear.hidden = empty;
    el.genViewQueue.hidden = empty;
    l10n.text(el.genViewQueue, () => (l10n.t("app.view-queue-value", [count])));
    el.quickInsert.disabled = empty;
    l10n.text(el.quickInsert, () => (hasSelection ? l10n.t("app.replace-selection") : l10n.t("app.insert-all")));
    el.quickQueue.replaceChildren(...entries.map(queueItem));
    for (const card of $$('.tpl-card', el.quickCards)) {
      const copies = entries.filter(entry => entry.id === card.dataset.tpl).length;
      card.classList.toggle('is-queued', copies > 0);
      l10n.text($('.tpl-card__count', card), () => (copies ? l10n.t("app.queued-value-times", [copies]) : ''));
      $('[data-insert-tpl]', card).hidden = !empty;
    }
  }

  function createQuickList(joinBlocks) {
    let entries = [];
    let range;
    function refresh(items) {
      entries = items;
      renderQueue(items, range.start !== range.end);
    }
    function start(start, end) {
      range = { start, end };
      refresh([]);
      el.quickCards.scrollTop = 0;
    }
    function insert(block, batch = [block]) {
      closeTemplates();
      if (app.dataset.view !== 'source') return insertItems(batch.flatMap(entry => blocks.parse(entry)));
      el.textarea.focus();
      el.textarea.setSelectionRange(range.start, range.end);
      if (block.inline) replaceSelection(block.text, ...block.sel);
      else insertBlockText(block.text, ...block.sel);
    }
    function add(block) {
      refresh([...entries, block]);
      el.quickQueue.scrollTop = el.quickQueue.scrollHeight;
    }
    function edit(event) {
      const button = event.target.closest('button[data-index]');
      if (!button) return;
      const index = Number(button.dataset.index);
      const remaining = entries.filter((_, position) => position !== index);
      if (button.dataset.action === 'earlier') {
        refresh([...remaining.slice(0, index - 1), entries[index], ...remaining.slice(index - 1)]);
        return focusQueueItem(index - 1, 'earlier');
      }
      refresh(remaining);
      focusQueueItem(Math.min(index, remaining.length - 1), 'remove');
    }
    el.quickQueue.addEventListener('click', edit);
    window.OsuReorder.bind(el.quickQueue, {
      item: 'li', handle: 'li > span',
      onMove(from, to) {
        refresh(window.OsuReorder.move(entries, from, to));
        focusQueueItem(to, 'remove');
      },
    });
    el.quickInsert.addEventListener('click', () => insert(joinBlocks(entries), entries));
    el.quickClear.addEventListener('click', () => {
      refresh([]);
      $('#tabQuick').focus();
    });
    el.templatesDialog.addEventListener('close', () => {
      if (!el.templatesDialog.open) refresh([]);
    });
    return { start, add, insert };
  }

  function focusQueueItem(index, action) {
    if (index < 0) return $('#tabQuick').focus();
    const item = el.quickQueue.children[index];
    const target = index === 0 ? 'remove' : action;
    $('button[data-action="' + target + '"]', item).focus();
  }

  const quickList = createQuickList(window.OsuTemplates.joinBlocks);
  const customMaterials = new window.OsuCustomMaterials({
    storage: localStorage, builtins: window.OsuDesigns.materials, get: id => document.getElementById(id), actions: dialogs,
  });
  const designs = { ...window.OsuDesigns, get materials() { return customMaterials.items; } };
  const studio = new window.OsuStudio({
    materialBlocks: window.OsuBlocks.materialBlocks,
    designs, render: window.OsuBBCode.render, change: updateGenerator,
    insert: quickList.insert, enqueue(block) { quickList.add(block); viewQueue(); },
  });
  let panelCoverRegions = [];
  let generatorOrder = window.OsuDesigns.PANEL_ORDER;
  const initialPanel = panelSnapshot();
  $('#materialsBtn').addEventListener('click', () => openTemplates('materials'));

  const blocks = new window.OsuBlocks({
    root: $('#blockPane'), templates: window.OsuTemplates, bbcode: window.OsuBBCode, reorder: window.OsuReorder,
    studio: window.OsuStudio,
    BadgeEditor: window.OsuBlockBadges, PanelEditor: window.OsuPanelEditor, colors: $('#badgeColors'),
    pickImage: openImageDialog, designs, sync: syncBlocks, refreshRaw,
    editPanel(panel, index) {
      if (!saveDraftNow()) return;
      restorePanel(panel);
      openTemplates('generator', index);
    },
  });
  customMaterials.bind({
    selected: () => studio.selected,
    refresh(material) {
      studio.refreshCatalog(material);
      blocks.refreshMaterials();
    },
  });
  const collage = new window.OsuCollage({
    dialog: $('#collageDialog'), download: downloadBlob, validateUrl: window.OsuBlocks.webAddress,
    reorder: window.OsuReorder, localOrigin: '', access,
  });
  $('#blockAddCollage').onclick = () => collage.open({
    label: () => (l10n.t("app.add-top-cover")),
    apply: image => blocks.show([window.OsuBlocks.make('image', image), ...blocks.blocks], 0),
  });
  $('#blockReplaceCollage').onclick = () => collage.open({
    initial: $('#blockValue').value,
    savedRegions: blocks.rows[blocks.index].block.regions,
    label: () => (l10n.t("app.replace-this-image")),
    apply(image) {
      blocks.update(image);
      blocks.select(blocks.index);
    },
  });
  $('#panelCollage').onclick = () => collage.open({
    initial: $('#panelCover').value,
    savedRegions: panelCoverRegions,
    label: () => (l10n.t("app.apply-to-panel")),
    apply({ value, regions }) {
      $('#panelCover').value = value;
      panelCoverRegions = regions;
      updateGenerator();
    },
  });
  const previewEditor = new window.OsuPreviewEditor($('#previewEdit'));
  window.OsuPreviewEditor.presets($('#blockPresets'), color => blocks.setColor(color));
  previewEditor.bind(el.preview, () => {
    clearTimeout(renderTimer);
    applyPreview();
    return el.textarea.value;
  }, savePreviewEdit);

  function refreshRaw() {
    const range = blocks.ranges.find(item => item.index === blocks.index);
    const view = { source: el.textarea.value, preview: el.preview, range };
    previewEditor.quickEdits($('#rawItems'), view, savePreviewEdit);
  }

  async function editPreviewBlock(items, change) {
    const result = window.OsuBlocks.editBlocks(items, change, window.OsuTemplates);
    if (!result.converted) return result;
    const { name } = result;
    const accepted = await dialogs.ask({
      title: () => (l10n.t("app.convert-to-a-bbcode-block")), action: () => (l10n.t("app.convert-and-save")),
      message: () => (l10n.t("app.this-edit-requires-converting-value-to", [name])),
    });
    return accepted ? result : null;
  }

  async function savePreviewEdit(change) {
    if (change.source !== el.textarea.value) throw l10n.error(() => (l10n.t("app.the-source-has-changed-select-the")));
    if (!saveDraftNow()) throw new Error(pendingBlocks === null ? $('#blockHint').textContent : $('#draftName').textContent);
    const draft = library.current;
    if (blockMode() || draft.blocks) {
      const raw = !blockMode();
      const edited = await editPreviewBlock(raw ? blocks.parse(draft) : blocks.blocks, change);
      if (!edited) return false;
      const text = window.OsuBlocks.join(edited.blocks, window.OsuTemplates);
      const entry = { text, blocks: edited.blocks, panel: draft.panel };
      const position = el.previewScroll.scrollTop;
      if (!library.replace(entry, l10n.t("app.before-preview-edit"))) throw new Error($('#draftName').textContent);
      el.previewScroll.scrollTop = position;
      if (raw) showView('source');
      else blocks.select(edited.index);
      return;
    }
    return () => {
      el.textarea.setSelectionRange(change.start, change.end);
      replaceSelection(change.text);
      clearTimeout(renderTimer);
      applyPreview();
    };
  }

  function panelEntries(panel, split, target) {
    const original = target !== null ? blocks.rows[target].block : null;
    const parts = split ? window.OsuBlocks.ungroupPanel(panel, window.OsuTemplates)
      : [window.OsuBlocks.panelBlock(panel, blocks.renderPanel)];
    return original ? parts.map((block, index) => ({
      ...block, hidden: original.hidden, gap: index === parts.length - 1 ? original.gap : block.gap,
    })) : parts;
  }

  $('#ungroupPanel').onclick = () => {
    if (!saveDraftNow()) return;
    const index = blocks.index;
    const { panel } = blocks.rows[index].block;
    const entries = panelEntries(panel, true, index);
    const next = blocks.replaceAt(index, entries);
    const text = window.OsuBlocks.join(next, window.OsuTemplates);
    if (library.replace({ text, blocks: next, panel }, l10n.t("app.before-ungrouping")) && next.length) {
      blocks.select(Math.min(index, blocks.rows.length - 1));
    }
  };

  async function usePanel(split) {
    flushGeneratorUpdate();
    if (!lastGenerated || !saveDraftNow()) return;
    const panel = panelSnapshot();
    const editing = panelTarget !== null;
    const entries = panelEntries(panel, split, panelTarget);
    const next = editing ? blocks.replaceAt(panelTarget, entries) : entries;
    const text = window.OsuBlocks.join(next, window.OsuTemplates);
    const entry = { text, blocks: next, panel };
    if (homeNeedsDraft()) {
      if (startDraft(entry)) closeTemplates();
      return;
    }
    if (!editing && !await approveReplacement(l10n.t("app.apply-panel"))) return;
    if (!library.replace(entry, l10n.t("app.before-applying-panel"))) return;
    if (editing && entries.length) blocks.select(panelTarget);
    closeTemplates();
  }

  $('#blocksBtn').onclick = () => {
    if (blockMode() || !saveDraftNow()) return;
    showView('blocks');
    blocks.open(library.current);
  };
  $('#sourceBtn').onclick = () => {
    if (saveDraftNow()) showView('source');
  };
  $('#panelToBlocks').onclick = () => usePanel(true);
  $('#newPanel').onclick = el.templatesBtn.onclick = () => openTemplates('generator');
  $('#backStart').onclick = goHome;
  $('#startBlank').onclick = () => {
    if (beginBlockEditing()) blocks.add('text');
  };
  const resetStart = window.OsuStart.bind({
    root: el.emptyState, parse: window.OsuDescription.parseId,
    read: value => openDescription(value), available: () => access.available(),
    create({ id, page }) {
      if (homeNeedsDraft() || !access.available()) restorePanel(initialPanel);
      el.genBeatmapId.value = id;
      openTemplates('generator', null, page);
      if (id) runAutoGenerate();
    },
  });
  $('#genIntroBtn').onclick = () => {
    setPanelPage('layoutFields');
    $('#panelTitle').focus();
  };
  $('#genShowPreview').addEventListener('click', function () {
    flushGeneratorUpdate();
    const preview = $('#genPreview');
    preview.focus({ preventScroll: true });
    preview.scrollIntoView({ block: 'start' });
  });
  el.templatesClose.addEventListener('click', closeTemplates);

  el.templatesDialog.addEventListener('click', function (e) {
    if (e.target === el.templatesDialog) closeTemplates();
  });

  templatesTabs.forEach(function (tab) {
    tab.addEventListener('click', function () { selectTemplatesTab(tab.dataset.tab); });
  });

  el.templatesDialog.addEventListener('keydown', function (e) {
    if (!e.target.classList || !e.target.classList.contains('dialog__tab')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    var index = templatesTabs.indexOf(e.target);
    var next = templatesTabs[(index + (e.key === 'ArrowRight' ? 1 : templatesTabs.length - 1)) % templatesTabs.length];
    next.focus();
    selectTemplatesTab(next.dataset.tab);
  });

  el.generatorForm.addEventListener('input', function (event) {
    if (event.target.closest('.gen__difficulties, #genMode, #genDifficultyPreset')) return;
    scheduleGeneratorUpdate();
  });
  $('#genDifficultyPreset').addEventListener('change', function () {
    if (genAuto.loading) resetAutoDifficulties();
  });

  function normalizeBeatmapIdInput() {
    var parsed = window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value);
    // A pasted beatmapsets URL collapses to the numeric id on blur/change
    // (rewriting while typing would cut the URL off mid-input).
    if (parsed && el.genBeatmapId.value.trim() !== parsed) el.genBeatmapId.value = parsed;
    updateGenerator();
  }

  el.genBeatmapId.addEventListener('change', normalizeBeatmapIdInput);
  el.genAutoBtn.addEventListener('click', runAutoGenerate);
  $('#badgeOptions').addEventListener('change', updateGenerator);
  $('#panelDifficultiesCenter').addEventListener('change', updateGenerator);
  $('#readMetadata').addEventListener('click', () => $('#metadataFile').click());
  $('#metadataFile').addEventListener('change', async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      const set = window.OsuTemplates.importBeatmapset(await file.text());
      if (picker.current.edited && !await dialogs.ask({
        title: () => (l10n.t("app.reload-beatmap")), action: () => (l10n.t("app.reload")),
        message: () => (l10n.t("app.the-file-will-replace-your-manually")),
      })) return;
      el.genBeatmapId.value = set.id;
      el.genMode.value = 'all';
      setLookup(set.id, false);
      finishLookup(genAuto, set);
      hasRemoteLookup = false;
    } catch (error) {
      setAutoStatus('error', () => (l10n.t("app.unable-to-import-select-an-osu", [error.message])));
    }
  });

  el.genReplaceBtn.addEventListener('click', () => usePanel(false));

  el.genInsertBtn.addEventListener('click', function () {
    flushGeneratorUpdate();
    const text = lastGenerated;
    if (!text) return;
    closeTemplates();
    if (blockMode()) return insertItems([window.OsuBlocks.panelBlock(panelSnapshot(), blocks.renderPanel)]);
    insertBlockText(text, text.length, text.length);
  });

  function viewQueue() {
    selectTemplatesTab('quick');
    $('#tabQuick').focus();
    el.quickQueue.scrollTop = el.quickQueue.scrollHeight;
  }

  el.genViewQueue.addEventListener('click', viewQueue);
  el.genQueueBtn.addEventListener('click', function () {
    flushGeneratorUpdate();
    if (!lastGenerated) return;
    const end = lastGenerated.length;
    const id = window.OsuTemplates.parseBeatmapsetId(el.genBeatmapId.value);
    const title = id ? l10n.t("app.panel-value", [id]) : l10n.t("app.custom-panel");
    quickList.add({ id: 'panel', title, panel: panelSnapshot(), text: lastGenerated, sel: [end, end] });
    viewQueue();
  });

  el.quickCards.addEventListener('change', function (event) {
    if (!event.target.matches('input[name="quickDifficulty"]')) return;
    const card = event.target.closest('.tpl-card');
    const empty = !$('input[name="quickDifficulty"]:checked', card);
    for (const button of $$('button', card)) button.disabled = empty;
  });

  el.quickCards.addEventListener('click', function (event) {
    const button = event.target.closest('button[data-insert-tpl], button[data-add-tpl]');
    if (!button || button.disabled) return;
    const id = button.dataset.addTpl || button.dataset.insertTpl;
    const card = button.closest('.tpl-card');
    const title = $('.tpl-card__title', card).textContent.split('（')[0];
    const accept = button.dataset.addTpl ? quickList.add : quickList.insert;
    function build(options) {
      const block = window.OsuTemplates.buildQuick(id, options);
      const label = id === 'difficulty' ? title + '（' + options.names.length + '）' : title;
      const entries = window.OsuBlocks.quickBlocks(id, options, block.text);
      accept({ id, title: label, blocks: entries, ...block });
    }
    if (id === 'cover') {
      openImageDialog({
        onPick: url => build({ url }),
        submitLabel: () => (button.dataset.addTpl ? l10n.t("app.add-to-queue") : l10n.t("app.insert")),
      });
      return;
    }
    const names = $$('input[name="quickDifficulty"]:checked', card).map(input => input.value);
    build({ mode: el.genMode.value, names });
  });

  function toggleTemplateBox(e) {
    var link = e.target.closest ? e.target.closest('.js-spoilerbox__link') : null;
    if (!link) return;
    e.preventDefault();
    var box = link.closest('.js-spoilerbox');
    if (!box) return;
    var open = !box.classList.contains('js-spoilerbox--open');
    box.classList.toggle('js-spoilerbox--open', open);
    link.setAttribute('aria-expanded', String(open));
  }

  el.tplPreview.addEventListener('click', toggleTemplateBox);
  descriptionDialog.preview.addEventListener('click', toggleTemplateBox);
  descriptionDialog.preview.addEventListener('error', handleImageError, true);
  el.tplPreview.addEventListener('error', handleImageError, true);

  const backupSchema = new window.OsuBackupSchema({
    l10n, format: window.OsuBackup.FORMAT, version: window.OsuBackup.VERSION,
    validators: {
      templateFields: window.OsuTemplateFields.validFields,
      preferences: window.OsuPreferences.valid,
      players: window.OsuPlayerBook.validate,
      materials: entries => window.OsuCustomMaterials.catalog(entries, window.OsuDesigns.materials),
      panelOrder: window.OsuDesigns.panelOrder, colorStyle: window.OsuDesigns.colorStyle,
    },
  });
  const backup = new window.OsuBackup.Backup({
    storage: localStorage, store: library.store, schema: backupSchema, clock: () => new Date(), l10n,
  });
  new window.OsuBackupDialog({
    root: $('#libraryBackup'), backup, actions: dialogs, download, l10n,
    prepare: () => saveDraftNow() && library.synchronize(), current: () => library.state,
    restored() {
      clearTimeout(saveTimer);
      clearTimeout(renderTimer);
      clearTimeout(genTimer);
      window.removeEventListener('pagehide', saveDraftNow);
      window.location.reload();
    },
  });

  setPreviewMode(loadPreviewMode());
  el.colorTool.style.setProperty('--swatch', el.colorInput.value);
  renderQuickCards();
  showDraft(library.current, preferences.value.startup === 'resume' ? undefined : 'home');
  const cloudUI = new window.OsuCloudSyncUI({ document, localization: l10n, actions: dialogs });
  const cloudLibrary = new window.OsuCloudSyncLibrary({
    library, storage: localStorage, identify: () => crypto.randomUUID(), clock: Date.now, save: saveDraftNow, localization: l10n,
    playersChanged: () => players.cloudChanged(),
  });
  const cloudSync = new window.OsuCloudSync({
    access, bridge: cloudLibrary, storage: localStorage, environment: window,
    lock: action => navigator.locks.request('osu-description-editor:cloud-sync', action),
    changed: state => cloudUI.render(state),
  });
  cloudUI.bind(cloudSync);
  library.store.committed = () => cloudSync.dirty();
  players.saved = () => cloudSync.dirty();

  const siteContent = new window.OsuSiteContent({ document, access, localization: l10n, actions: dialogs,
    apply: loadText, render: window.OsuBBCode.render, environment: window });
  const adminConsole = new window.OsuAdminConsole({ document, access, actions: dialogs, render: window.OsuBBCode.render });
  adminConsole.bind({ accounts: new window.OsuAdminAccounts({ view: adminConsole }),
    content: new window.OsuAdminContent({ view: adminConsole, published: kind => siteContent.published(kind) }) });

  function accessChanged(state) {
    adminConsole.changed(state);
    siteContent.session(state);
    cloudSync.session(state);
    if (!state.authenticated || state.restriction) {
      collage.clearRemote();
      for (const url of imageObjectUrls) releaseImageUrl(url);
      setLookup('', false);
      if (hasRemoteLookup) picker.unload();
      hasRemoteLookup = false;
      setAutoStatus('', '');
      descriptionDialog.reset();
      if (descriptionDialog.dialog.open) descriptionDialog.dialog.close();
      imageDialogState = { ...imageDialogState, token: imageDialogState.token + 1, availability: { fullsize: null, card: null }, selected: '' };
      for (const variant of IMAGE_VARIANTS) resetImageCoverCard(imageCoverCard(variant));
      updateImageInsertState();
      if (homeMode() && $('#startForm').contains(document.activeElement)) focusStart();
    }
  }

  function releaseImageUrl(url) {
    URL.revokeObjectURL(url);
    imageObjectUrls.delete(url);
  }

  function saveBeforeAuth(remember) {
    if (!saveDraftNow()) return false;
    if (remember) sessionStorage.setItem('osu-description-editor:return-view', app.dataset.view);
    return true;
  }

  const returnView = sessionStorage.getItem('osu-description-editor:return-view');
  new window.OsuMastheadMotion({ document, environment: window, random: Math.random, preferences });
  new window.OsuContextHelp({ document, localization: l10n, viewport: window });
  new window.OsuCommunity({ document, localization: l10n, catalogs: window.OsuTranslationCatalog,
    download: ({ filename, text }) => download(filename, text, 'application/json'),
    copy: text => navigator.clipboard.writeText(text) });
  const translationSession = new window.OsuTranslationSession({ storage: localStorage, model: window.OsuTranslationProject,
    source: l10n.catalogs['zh-Hant'], clock: Date.now,
    lock: action => navigator.locks.request('osu-description-editor:translation-progress', action) });
  const translationEditor = new window.OsuTranslationEditor({ document, localization: l10n, session: translationSession,
    actions: dialogs, environment: window, download: ({ filename, text }) => download(filename, text, 'application/json') });
  translationEditor.bind({ browser: new window.OsuTranslationBrowser({ document, localization: l10n, session: translationSession,
    edit: selection => translationEditor.openEntry(selection) }),
    languagePicker: new window.OsuTranslationLanguagePicker({ document, localization: l10n, languages: window.OsuTranslationLanguages,
      changed: () => translationEditor.seedOption() }) });
  new window.OsuTranslationTargets({ document, localization: l10n, viewport: window,
    active: () => translationEditor.active, edit: selection => translationEditor.openEntry(selection) });
  sessionStorage.removeItem('osu-description-editor:return-view');
  if (['home', 'blocks', 'source'].includes(returnView)) showView(returnView);
  window.OsuAccessUI.bind({ access, save: saveBeforeAuth, changed: accessChanged, actions: dialogs }).then(() => {
    const sharedDescription = /^#description\/([1-9]\d*)$/.exec(location.hash);
    if (sharedDescription) openDescription(sharedDescription[1]);
  });
  const authError = new URLSearchParams(location.search).get('auth_error');
  if (authError) {
    history.replaceState(null, '', location.pathname + location.hash);
    dialogs.notice(() => (l10n.t("app.osu-login-incomplete")), () => (l10n.t("app.authorization-was-cancelled-expired-or-could", [authError])));
  }
})();
