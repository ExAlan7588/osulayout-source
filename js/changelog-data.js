(function (global) {
  'use strict';

  // Add file-maintained entries here, newest first. Keep existing IDs unchanged.
  const entries = Object.freeze([
    Object.freeze({
      id: 'release-1-1',
      version: '1.1',
      date: '2026-12-29',
      title: '就地說明、翻譯與介面互動更新',
      content: '說明就在功能旁\n使用說明改為三步快速入門與主題目錄。功能按鈕可按右鍵選「這是什麼？」查看對應說明，也可使用問號按鈕或 Shift + F10；BBCode 語法依分類展開，保留預覽編輯及難度徽章原有的右鍵操作。\n\n' +
        '匯入說明與語言修正\n網頁版顯示 osu! 登入後直接匯入的步驟。修正切換語言後匯入提示仍停留在舊語言的問題，中英文說明同步調整。\n\n' +
        '翻譯貢獻與聯絡方式\n國旗選單新增協助翻譯，可下載來源與現有語言 JSON，查看翻譯完成度及交稿方式。新增聯絡與回饋視窗，提供 osu!、Discord 與 Gmail，並以較深色區塊和「推薦」標籤標示 osu! 聯絡方式。更新紀錄原文，不納入翻譯檔。\n\n' +
        '網站資訊\n補充專案來源、網站辨識與安全回報說明，並改善網站分享資訊。\n\n',
    }),
    Object.freeze({
      id: 'release-1-0',
      version: '1.0',
      date: '',
      title: '首次發布',
      content: '編輯與即時預覽\n使用區塊或 BBCode 編輯譜面說明，並切換完整、網頁與手機預覽。\n\n' +
        '排版範本與素材\n套用排版範本，加入圖片、難度徽章與玩家署名，也能製作多圖封面。\n\n' +
        '草稿與歷史版本\n在目前瀏覽器儲存草稿與個人範本，查看歷史版本，並保留分頁衝突時的雙方內容。\n\n' +
        '匯入與發布前檢查\n匯入既有說明或 .txt 檔案，檢查語法與圖片，再複製 BBCode 或匯出個人範本。',
    }),
  ]);

  if (typeof module !== 'undefined') module.exports = entries;
  else global.OsuChangelogData = entries;
})(globalThis);
