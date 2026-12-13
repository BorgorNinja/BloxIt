; BloxIt — master NSIS installer (MUI2).
;
; Installs BOTH BloxItPlayer and BloxItStudio (the electron-builder "dir"
; outputs) under $INSTDIR, with Start-menu + desktop shortcuts and a single
; "BloxIt (Player + Studio)" uninstall entry.
;
; Normal build (from the bloxit\ folder, icons first, then the two
; electron-builder dir builds):
;   npm run desktop:installer
; which runs scripts/build-desktop.js -> makensis with absolute -D overrides.
;
; Manual compile (after dist\player\win-unpacked and
; dist\studio\win-unpacked exist):
;   makensis -V2 installer\BloxIt.nsi
; PLAYER_DIR / STUDIO_DIR / OUTFILE can be overridden, e.g.:
;   makensis -DPLAYER_DIR="D:\build\player\win-unpacked" installer\BloxIt.nsi

Unicode true

!define PRODUCTNAME "BloxIt"
!define VERSION "1.0.0"
!define PUBLISHER "BorgorNinja"

!ifndef PLAYER_DIR
  !define PLAYER_DIR "dist\player\win-unpacked"
!endif
!ifndef STUDIO_DIR
  !define STUDIO_DIR "dist\studio\win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "dist\BloxIt-Setup.exe"
!endif

Name "${PRODUCTNAME} ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$PROGRAMFILES64\BloxIt"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${PRODUCTNAME}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "FileDescription" "BloxIt installer (Player + Studio)"
VIAddVersionKey "LegalCopyright" "Copyright (C) ${PUBLISHER}"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

; Installer / uninstaller icons (overridable via -DMUI_ICON=...).
!ifndef MUI_ICON
  !define MUI_ICON "..\build\icons\icon-player.ico"
!endif
!ifndef MUI_UNICON
  !define MUI_UNICON "..\build\icons\icon-player.ico"
!endif

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to the BloxIt installer"
!define MUI_WELCOMEPAGE_TEXT "This wizard installs BloxIt Player (the game selector / player) and BloxIt Studio (the creator studio) on this computer.$\r$\n$\r$\nBoth apps need 64-bit Windows 10 or newer and roughly 450 MB of disk space. Shortcuts will be added to the Start menu (BloxIt folder) and to the desktop for all users."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Player\BloxItPlayer.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch BloxIt Player"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${If} ${RunningX64}
  ${Else}
    MessageBox MB_OK "BloxIt needs 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

; ---------------- BloxIt Player ----------------
Section "BloxIt Player" SecPlayer
  SectionIn RO

  SetOutPath "$INSTDIR\Player"
  File /r "${PLAYER_DIR}\*.*"

  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\BloxIt"
  CreateShortcut "$SMPROGRAMS\BloxIt\BloxIt Player.lnk" "$INSTDIR\Player\BloxItPlayer.exe" "" "$INSTDIR\Player\BloxItPlayer.exe" 0 SW_SHOWNORMAL "" "BloxIt Player — pick a game and play"
  CreateShortcut "$DESKTOP\BloxIt Player.lnk" "$INSTDIR\Player\BloxItPlayer.exe" "" "$INSTDIR\Player\BloxItPlayer.exe" 0 SW_SHOWNORMAL "" "BloxIt Player — pick a game and play"
SectionEnd

; ---------------- BloxIt Studio ----------------
Section "BloxIt Studio" SecStudio
  SectionIn RO

  SetOutPath "$INSTDIR\Studio"
  File /r "${STUDIO_DIR}\*.*"

  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\BloxIt"
  CreateShortcut "$SMPROGRAMS\BloxIt\BloxIt Studio.lnk" "$INSTDIR\Studio\BloxItStudio.exe" "" "$INSTDIR\Studio\BloxItStudio.exe" 0 SW_SHOWNORMAL "" "BloxIt Studio — create games"
  CreateShortcut "$DESKTOP\BloxIt Studio.lnk" "$INSTDIR\Studio\BloxItStudio.exe" "" "$INSTDIR\Studio\BloxItStudio.exe" 0 SW_SHOWNORMAL "" "BloxIt Studio — create games"
SectionEnd

; ---------------- Main (uninstaller + registry) ----------------
Section "-" SecMain
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "DisplayName" "BloxIt (Player + Studio)"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "Publisher" "${PUBLISHER}"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "DisplayIcon" "$INSTDIR\Player\BloxItPlayer.exe"
  ; Approximate installed size in KB (two Electron apps, ~450 MB).
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "EstimatedSize" 460800
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "NoModify" 1
  WriteRegDWORD HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt" "NoRepair" 1
SectionEnd

; ---------------- Uninstall ----------------
Section "Uninstall"
  SetShellVarContext all

  Delete "$SMPROGRAMS\BloxIt\BloxIt Player.lnk"
  Delete "$SMPROGRAMS\BloxIt\BloxIt Studio.lnk"
  RMDir "$SMPROGRAMS\BloxIt"
  Delete "$DESKTOP\BloxIt Player.lnk"
  Delete "$DESKTOP\BloxIt Studio.lnk"

  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\BloxIt"

  RMDir /r "$INSTDIR"
SectionEnd
