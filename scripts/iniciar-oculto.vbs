Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptsDir = fso.GetParentFolderName(WScript.ScriptFullName)
batPath = fso.BuildPath(scriptsDir, "iniciar.bat")
WshShell.Run Chr(34) & batPath & Chr(34), 0, False
