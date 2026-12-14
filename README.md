# OneStage (壹舞台)

> **萬源歸一，全場唯一純淨舞台。**  
> 以第一性原則打造的新世代講堂與活動導播控場系統（原生 PPT 60fps 動畫圖層吸納 × 零腳本防毒免疫 × AI-Native 原生可控）。

## 核心特色

1. **唯一合成舞台視窗**：PPT、影片、圖片、內嵌網頁（大慈恩／廣論）與頂層 DSK（時間／倒數／字卡）全部收斂於單一 Electron GPU 畫布，徹底消滅多視窗 Z-Order 互搶與 WPF 雙重維護。
2. **100% 保留原生 PPT 頁內動畫**：背景驅動原生 PowerPoint 放映，透過 Windows Graphics Capture (WGC) 以 60fps 視訊流吸納進舞台與主控台雙監視器。
3. **防毒零木馬特徵**：0 `.bat`、0 `.ps1` PowerShell、0 全域視窗 Hook、0 無名小 `.exe`。
4. **超低記憶體與 60 秒環形黑盒子**：單一 Chromium 共用核心，搭配 `< 5 MB` 記憶體環形錄影黑盒子，一鍵打包最近 60 秒畫面與 5 分鐘完整事件軌跡。
5. **AI-Native 原生可控**：單一 JSON 狀態樹 ＋ 統一指令匯流排 ＋ 本機 AI 控制埠（`http://127.0.0.1:8892/api/ai/schema`）。

## 啟動與測試

```bash
npm start
npm test
```
