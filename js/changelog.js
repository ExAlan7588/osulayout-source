/* Bilingual release notes follow <html lang>; keep this catalog separate from automatic text extraction. */
'use strict';
{

  const messages = Object.freeze({
    zh: Object.freeze({
      title: '更新紀錄',
      intro: '在這裡查看各版本的新功能、調整與修正。',
      current: '目前版本',
      initial: '首次發布',
      close: '關閉更新紀錄',
      editingTitle: '編輯與即時預覽',
      editing: '使用區塊或 BBCode 編輯譜面說明，並切換完整、網頁與手機預覽。',
      materialsTitle: '排版範本與素材',
      materials: '套用排版範本，加入圖片、難度徽章與玩家署名，也能製作多圖封面。',
      draftsTitle: '草稿與歷史版本',
      drafts: '在目前瀏覽器儲存草稿與個人範本，查看歷史版本，並保留分頁衝突時的雙方內容。',
      exportTitle: '匯入與發布前檢查',
      export: '匯入既有說明或 .txt 檔案，檢查語法與圖片，再複製 BBCode 或匯出個人範本。',
    }),
    en: Object.freeze({
      title: 'Changelog',
      intro: 'See new features, improvements, and fixes for each version.',
      current: 'Current version',
      initial: 'Initial release',
      close: 'Close changelog',
      editingTitle: 'Editing and live preview',
      editing: 'Edit beatmap descriptions with blocks or BBCode, and switch between full, web, and mobile previews.',
      materialsTitle: 'Layouts and assets',
      materials: 'Apply layout templates, add images, difficulty badges, and player credits, or create a cover collage.',
      draftsTitle: 'Drafts and version history',
      drafts: 'Save drafts and personal templates in this browser, browse version history, and preserve both copies when tabs conflict.',
      exportTitle: 'Import and pre-publish checks',
      export: 'Import an existing description or a .txt file, check syntax and images, then copy BBCode or export a personal template.',
    }),
  });
  const root = document.documentElement;
  const trigger = document.getElementById('changelogBtn');
  const dialog = document.getElementById('changelogDialog');
  const close = dialog.querySelector('.dialog__close');

  function updateLanguage() {
    const language = new Intl.Locale(root.lang).language;
    const text = messages[language];
    if (!text) throw new Error('Unsupported changelog language: ' + root.lang);
    for (const element of document.querySelectorAll('[data-changelog-text]')) {
      element.textContent = text[element.dataset.changelogText];
    }
    const version = dialog.querySelector('[data-changelog-current]').textContent;
    trigger.querySelector('.changelog-version').textContent = version;
    trigger.setAttribute('aria-label', text.title + ' · ' + version);
    trigger.title = text.title + ' · ' + version;
    close.setAttribute('aria-label', text.close);
  }

  trigger.addEventListener('click', () => {
    dialog.showModal();
    dialog.querySelector('.dialog__body').scrollTop = 0;
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  new MutationObserver(updateLanguage).observe(root, { attributes: true, attributeFilter: ['lang'] });
  updateLanguage();
}
