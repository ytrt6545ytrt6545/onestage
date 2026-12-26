; OneStage (壹舞台) NSIS 自訂反安裝鉤子（UTF-8 BOM）
; - 覆蓋升級（Silent / isUpdated）時完全不彈窗、不刪除使用者資料
; - 使用者主動從控制台解除安裝時，跳出繁體中文確認框，確認後全部清除

!macro customUnInit
  IfSilent onestage_skip_uninit_prompt
  MessageBox MB_YESNO|MB_ICONEXCLAMATION "解除安裝 OneStage 將一併清除所有永久素材庫、設定與已下載語音模型，確定要繼續嗎？" IDYES onestage_uninit_ok
  Abort
onestage_uninit_ok:
onestage_skip_uninit_prompt:
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    IfSilent onestage_skip_cleanup
    RMDir /r "$APPDATA\OneStage"
    RMDir /r "$LOCALAPPDATA\onestage-updater"
    RMDir /r "$TEMP\onestage-update"
  onestage_skip_cleanup:
  ${endIf}
!macroend