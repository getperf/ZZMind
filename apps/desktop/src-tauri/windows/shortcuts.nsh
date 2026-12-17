; Store the selected folder with the per-user uninstall entry.
!define MUI_STARTMENUPAGE_REGISTRY_ROOT HKCU
!define MUI_STARTMENUPAGE_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZZMind"
!define MUI_STARTMENUPAGE_REGISTRY_VALUENAME "StartMenuFolder"

Var ZZMindUninstallFolder

!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode <> 1
  ${AndIf} $UpdateMode <> 1
    !insertmacro MUI_STARTMENU_WRITE_BEGIN Application
      ; Move the launch shortcut from the previous installer into the selected folder.
      !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      Pop $0
      ${If} $0 = 1
        CreateDirectory "$SMPROGRAMS\$AppStartMenuFolder"
        ${IfNot} ${FileExists} "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
          Rename "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
        ${Else}
          Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
        ${EndIf}
      ${EndIf}
      ${If} ${FileExists} "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
        CreateShortcut "$SMPROGRAMS\$AppStartMenuFolder\Uninstall ZZMind.lnk" "$INSTDIR\uninstall.exe"
      ${EndIf}
    !insertmacro MUI_STARTMENU_WRITE_END
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Tauri removes the uninstall registry entry before the post-uninstall hook.
  !insertmacro MUI_STARTMENU_GETFOLDER Application $ZZMindUninstallFolder
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro IsShortcutTarget "$SMPROGRAMS\$ZZMindUninstallFolder\Uninstall ZZMind.lnk" "$INSTDIR\uninstall.exe"
    Pop $0
    ${If} $0 = 1
      Delete "$SMPROGRAMS\$ZZMindUninstallFolder\Uninstall ZZMind.lnk"
      RMDir "$SMPROGRAMS\$ZZMindUninstallFolder"
    ${EndIf}
  ${EndIf}
!macroend
