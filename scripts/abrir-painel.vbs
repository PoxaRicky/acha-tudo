Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptsDir = fso.GetParentFolderName(WScript.ScriptFullName)
iniciarBat = fso.BuildPath(scriptsDir, "iniciar.bat")

psCmd = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command """ & _
  "$ok=$false; try { $c=New-Object System.Net.Sockets.TcpClient('127.0.0.1',3000); $c.Close(); $ok=$true } catch {}; " & _
  "if (-not $ok) { Start-Process -FilePath '" & iniciarBat & "' -WindowStyle Hidden; " & _
  "for ($i=0; $i -lt 30; $i++) { Start-Sleep -Seconds 2; try { $c=New-Object System.Net.Sockets.TcpClient('127.0.0.1',3000); $c.Close(); break } catch {} } }; " & _
  "Start-Process 'http://localhost:3000'"""

WshShell.Run psCmd, 0, False
