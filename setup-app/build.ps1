# Builds Creator-Launcher-Setup.exe with the C# compiler that comes with Windows (.NET Framework 4).
param([string]$Out = "dist\Creator-Launcher-Setup.exe", [string]$Version = "0.0.0")
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Out) | Out-Null
$info = Join-Path $env:TEMP "SetupInfo.cs"
Set-Content -Path $info -Value "[assembly: System.Reflection.AssemblyTitle(`"Creator Client - instalator`")][assembly: System.Reflection.AssemblyProduct(`"Creator Client`")][assembly: System.Reflection.AssemblyFileVersion(`"$Version`")][assembly: System.Reflection.AssemblyVersion(`"$Version`")]"
& $csc /nologo /target:winexe /optimize+ /platform:anycpu "/out:$Out" `
  "/win32icon:$here\icon.ico" "/win32manifest:$here\app.manifest" `
  "/resource:$here\minecraft-five-bold.ttf,font.ttf" "/resource:$here\FONT-LICENSE.txt,FONT-LICENSE.txt" "/resource:$here\FONT-README.txt,FONT-README.txt" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll "$here\Setup.cs" $info
if ($LASTEXITCODE -ne 0) { throw "csc failed" }
Get-Item $Out | Format-List Name, Length
