!ifdef LUME_NATIVE_X64
Target amd64-unicode
!endif
Unicode true
RequestExecutionLevel user
ManifestSupportedOS all
ManifestDPIAware true
SetCompressor /FINAL zlib
SetDateSave off
SetOverwrite on
CRCCheck force
Name "Lume"
OutFile "..\dist\Lume-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Lume"
BrandingText "Lume ${VERSION}   ·   Windows x64"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1049 "ProductName" "Lume"
VIAddVersionKey /LANG=1049 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "FileDescription" "Установка Lume для Windows x64"
VIAddVersionKey /LANG=1049 "LegalCopyright" "Lume contributors"
!include "MUI2.nsh"
!include "FileFunc.nsh"
Var Updating
Var Attempts
!include "x64.nsh"
!include "WinVer.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!define LUME_AUMID "Lume.Browser.Desktop"
!define TASKBAR_IDS "Software\Mozilla\Lume\TaskBarIDs"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LumeBrowser"
!define CLIENT "Software\Clients\StartMenuInternet\Lume"
!define PROGID "Software\Classes\LumeURL"
!define MUI_ICON "..\app\assets\logo.ico"
!define MUI_UNICON "..\app\assets\logo.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "Установка Lume ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Браузер с вертикальными вкладками и эффектом жидкого стекла.$\r$\n$\r$\nLume будет установлен для текущего пользователя в папку$\r$\n$INSTDIR$\r$\n$\r$\nЗакройте открытые окна Lume перед обновлением. Закладки и настройки сохранятся. После перехода с версии 1.x потребуется снова войти на сайты."
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipDuringUpdate
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Lume установлен"
!define MUI_FINISHPAGE_TEXT "Теперь Lume можно открыть из меню «Пуск»."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Lume.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Открыть Lume"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Создать ярлык на рабочем столе"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipDuringUpdate
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Удалить Lume с этого компьютера? Профили, закладки и история останутся в папке $APPDATA\Lume."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "Russian"

Function SkipDuringUpdate
  ${If} $Updating == 1
    Abort
  ${EndIf}
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Для Lume требуется Windows 10 или 11 x64." /SD IDOK
    Abort
  ${EndIf}
  ${GetParameters} $0
  ${If} $0 == "/LUMEUPDATE"
    StrCpy $Updating 1
    StrCpy $Attempts 60
  ${EndIf}
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Lume"
FunctionEnd

; Explorer pairs the engine's top-level window with a shortcut by AppUserModelID.
; Keep the target on the profile-aware launcher, even when pinned from a window.
Function LumeShortcut
  Pop $9
  CreateShortcut "$9" "$INSTDIR\Lume.exe" "" "$INSTDIR\Lume.exe" 0 SW_SHOWNORMAL "" "Lume"
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IPersistFile} r0 ""
  ${If} $0 P<> 0
    ${IPersistFile::Load} $0 '("$9",${STGM_READWRITE}).r1'
    ${If} $1 = 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r1)'
      ${If} $1 P<> 0
        System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r2'
        System::Call '*(&w64 "${LUME_AUMID}")p.r3'
        System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_LPWSTR},,p r3)p.r4'
        ${IPropertyStore::SetValue} $1 '($2,$4).r5'
        ${If} $5 = 0
          ${IPropertyStore::Commit} $1 ""
          ${IPersistFile::Save} $0 '("$9",1)'
        ${EndIf}
        System::Free $4
        System::Free $3
        System::Free $2
        ${IUnknown::Release} $1 ""
      ${EndIf}
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
FunctionEnd

Function DesktopShortcut
  Push "$DESKTOP\Lume.lnk"
  Call LumeShortcut
  WriteRegDWORD HKCU "${REGKEY}" "DesktopShortcut" 1
FunctionEnd

!macro CheckClosed
  retry:
  IfFileExists "$INSTDIR\engine\Lume.exe" 0 legacy
  ClearErrors
  FileOpen $0 "$INSTDIR\engine\Lume.exe" a
  IfErrors locked
  FileClose $0
  legacy:
  IfFileExists "$INSTDIR\engine\firefox.exe" 0 launcher
  ClearErrors
  FileOpen $0 "$INSTDIR\engine\firefox.exe" a
  IfErrors locked
  FileClose $0
  launcher:
  IfFileExists "$INSTDIR\Lume.exe" 0 ready
  ClearErrors
  FileOpen $0 "$INSTDIR\Lume.exe" a
  IfErrors locked
  FileClose $0
  Goto ready
  locked:
  ; The updater starts this installer while holding a read lock on its
  ; verified image. Give the old launcher time to finish exiting.
  ${If} $Attempts > 0
    IntOp $Attempts $Attempts - 1
    Sleep 150
    Goto retry
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Закройте все окна Lume и нажмите «Повторить»." /SD IDCANCEL IDRETRY retry
  Abort
  ready:
!macroend

Section "Lume"
  !insertmacro CheckClosed
  !include "..\dist\payload.nsh"
  ; Only remove the previous engine from an installed 1.x instance.
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  ${If} $0 == "$INSTDIR"
    ${If} ${FileExists} "$INSTDIR\resources\app.asar"
      !include "remove-1.x.nsh"
    ${EndIf}
    ReadRegStr $1 HKCU "${REGKEY}" "DisplayVersion"
    ${If} $1 == "2.0.0"
      Delete "$INSTDIR\engine\firefox.exe"
      Delete "$INSTDIR\engine\firefox.exe.sig"
      Delete "$INSTDIR\engine\firefox.VisualElementsManifest.xml"
    ${EndIf}
  ${EndIf}
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; WinTaskbar::GenerateAppUserModelID looks up the *engine directory*.
  WriteRegStr HKCU "${TASKBAR_IDS}" "$INSTDIR\engine" "${LUME_AUMID}"
  Push "$SMPROGRAMS\Lume.lnk"
  Call LumeShortcut
  ReadRegDWORD $0 HKCU "${REGKEY}" "DesktopShortcut"
  ${If} $0 == 1
  ${AndIf} ${FileExists} "$DESKTOP\Lume.lnk"
    Call DesktopShortcut
  ${EndIf}
  ; Advertise HTTP(S) to Windows. Only the user can select the default.
  WriteRegStr HKCU "${PROGID}" "" "URL:Lume"
  WriteRegStr HKCU "${PROGID}" "URL Protocol" ""
  WriteRegStr HKCU "${PROGID}\DefaultIcon" "" '"$INSTDIR\Lume.exe",0'
  WriteRegStr HKCU "${PROGID}\shell\open\command" "" '"$INSTDIR\Lume.exe" --open-url -- "%1"'
  WriteRegStr HKCU "${CLIENT}" "" "Lume"
  WriteRegStr HKCU "${CLIENT}\DefaultIcon" "" '"$INSTDIR\Lume.exe",0'
  WriteRegStr HKCU "${CLIENT}\shell\open\command" "" '"$INSTDIR\Lume.exe"'
  WriteRegStr HKCU "${CLIENT}\Capabilities" "ApplicationName" "Lume"
  WriteRegStr HKCU "${CLIENT}\Capabilities" "ApplicationDescription" "Браузер с вертикальными вкладками и рабочими пространствами"
  WriteRegStr HKCU "${CLIENT}\Capabilities" "ApplicationIcon" '"$INSTDIR\Lume.exe",0'
  WriteRegStr HKCU "${CLIENT}\Capabilities\Startmenu" "StartMenuInternet" "Lume"
  WriteRegStr HKCU "${CLIENT}\Capabilities\URLAssociations" "http" "LumeURL"
  WriteRegStr HKCU "${CLIENT}\Capabilities\URLAssociations" "https" "LumeURL"
  WriteRegStr HKCU "Software\RegisteredApplications" "Lume" "${CLIENT}\Capabilities"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "Lume"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Lume Browser"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\Lume.exe,0"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${REGKEY}" "URLInfoAbout" "https://github.com/Aferon-08/safari-like-browser"
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ${If} $Updating == 1
    SetAutoClose true
    Exec '"$INSTDIR\Lume.exe" --after-update'
  ${EndIf}
SectionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Lume"
FunctionEnd

Section "Uninstall"
  !insertmacro CheckClosed
  ReadRegDWORD $0 HKCU "${REGKEY}" "DesktopShortcut"
  ${If} $0 == 1
    Delete "$DESKTOP\Lume.lnk"
  ${EndIf}
  Delete "$SMPROGRAMS\Lume.lnk"
  DeleteRegValue HKCU "${TASKBAR_IDS}" "$INSTDIR\engine"
  DeleteRegKey /ifempty HKCU "${TASKBAR_IDS}"
  DeleteRegKey /ifempty HKCU "Software\Mozilla\Lume"
  !include "..\dist\remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Lume"
  DeleteRegKey HKCU "${CLIENT}"
  DeleteRegKey HKCU "${PROGID}"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
