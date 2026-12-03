Set WshShell = CreateObject("WScript.Shell")
batPath = WshShell.ExpandEnvironmentStrings("%USERPROFILE%") & "\Documents\Acha-tudo\iniciar-segundo-plano.bat"
WshShell.Run Chr(34) & batPath & Chr(34), 0, False
