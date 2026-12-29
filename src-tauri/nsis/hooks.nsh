!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\.gaddon" "Content Type" "application/x-genesis-addon"
  WriteRegStr SHCTX "Software\Classes\.gaddon\OpenWithProgids" "Genesis.Addon" ""
  WriteRegStr SHCTX "Software\Classes\Genesis.Addon\DefaultIcon" "" "$INSTDIR\icons\gaddon.ico"
  !insertmacro UPDATEFILEASSOC
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue SHCTX "Software\Classes\.gaddon\OpenWithProgids" "Genesis.Addon"
  !insertmacro UPDATEFILEASSOC
!macroend
