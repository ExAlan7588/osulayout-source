(function (global) {
  'use strict';

  // Keep existing IDs unchanged. Website imports are reviewed before writing this file.
  const entries = Object.freeze([
  {
    "id": "HoKN-_kuN289dBHNlCeK6hf80jtvdasxjt1llZ7KJNE",
    "version": "1.2.0",
    "date": "2026-12-29",
    "title": "更新使用者偏好設定...etc.",
    "content": "個人化設定\n新增偏好設定，可調整主題配色、圓形／圓角方形頭貼、編輯字體大小、預覽點擊定位、開啟時顯示首頁或繼續草稿，以及動畫效果。設定會儲存在目前瀏覽器。\n\n復原與重做\n新增編輯操作的復原／重做，支援文字修改、區塊增刪與排序、配色、套用範本及預覽修改。提供操作按鈕與鍵盤快捷鍵；各草稿分別記錄，重新整理後清除操作步驟。\n\n完整備份與還原\n「我的作品」新增完整備份功能，可匯出及還原草稿、區塊設定、歷史版本、個人範本、自訂素材、常用玩家與介面設定。還原前會顯示備份資訊供確認。\n\n個人範本欄位\n可將歌名、作者、致謝等文字設成可填寫欄位。套用範本時只需填寫一次，相同欄位會一起替換，並保留原始範本與預設值。\n\n帳號雲端同步\n使用 osu! 登入並啟用後，可跨裝置同步草稿、歷史版本、個人範本與常用玩家。資料仍會先儲存在本機；同時修改的草稿會保留雙方版本，登出或暫停同步也會保留本機資料。\n\n翻譯工作區\n新增直接對照畫面的翻譯工具，可右鍵選取介面文字、搜尋句子、預覽譯文，以及儲存、匯入和匯出翻譯進度。翻譯投稿經維護者審核後才會正式採用。\n\n官方範本\n新增官方範本入口，可瀏覽、預覽並套用網站發布的排版範本。\n\n頭貼錯誤\n改善右上角頭貼載入失敗時的外觀，保留所選形狀的底色與外框。"
  },
  {
    "id": "roecG0pRtWfO2sOsvHUSLR8l2TegzeDoKNNKLQ_oAbY",
    "version": "1.1.13",
    "date": "2026-12-29",
    "title": "更新Readme",
    "content": "更新Github上的Readme，使其更容易理解。"
  },
  {
    "id": "ko7mUfB66LwDojrSaAmU471jxlIuGCp9IraaYBmZGHk",
    "version": "1.1.2",
    "date": "2026-12-29",
    "title": "Bug",
    "content": "修正首頁標記錯誤"
  },
  {
    "id": "release-1-1",
    "version": "1.1",
    "date": "2026-12-29",
    "title": "就地說明、翻譯與介面互動更新",
    "content": "說明就在功能旁\n使用說明改為三步快速入門與主題目錄。功能按鈕可按右鍵選「這是什麼？」查看對應說明，也可使用問號按鈕或 Shift + F10；BBCode 語法依分類展開，保留預覽編輯及難度徽章原有的右鍵操作。\n\n匯入說明與語言修正\n網頁版顯示 osu! 登入後直接匯入的步驟。修正切換語言後匯入提示仍停留在舊語言的問題，中英文說明同步調整。\n\n翻譯貢獻與聯絡方式\n國旗選單新增協助翻譯，可下載來源與現有語言 JSON，查看翻譯完成度及交稿方式。新增聯絡與回饋視窗，提供 osu!、Discord 與 Gmail，並以較深色區塊和「推薦」標籤標示 osu! 聯絡方式。更新紀錄原文，不納入翻譯檔。\n\n網站資訊\n補充專案來源、網站辨識與安全回報說明，並改善網站分享資訊。"
  },
  {
    "id": "release-1-0",
    "version": "1.0",
    "date": "",
    "title": "首次發布",
    "content": "編輯與即時預覽\n使用區塊或 BBCode 編輯譜面說明，並切換完整、網頁與手機預覽。\n\n排版範本與素材\n套用排版範本，加入圖片、難度徽章與玩家署名，也能製作多圖封面。\n\n草稿與歷史版本\n在目前瀏覽器儲存草稿與個人範本，查看歷史版本，並保留分頁衝突時的雙方內容。\n\n匯入與發布前檢查\n匯入既有說明或 .txt 檔案，檢查語法與圖片，再複製 BBCode 或匯出個人範本。"
  }
].map(entry => Object.freeze(entry)));

  if (typeof module !== 'undefined') module.exports = entries;
  else global.OsuChangelogData = entries;
})(globalThis);
