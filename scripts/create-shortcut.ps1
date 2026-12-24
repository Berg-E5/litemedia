$proj = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$oldLnk = Join-Path $desktop "OpenPost 自由发.lnk"
if (Test-Path $oldLnk) { Remove-Item $oldLnk -Force -ErrorAction SilentlyContinue }
$lnkPath = Join-Path $desktop "轻媒助手.lnk"
$wsh = New-Object -ComObject WScript.Shell
$sc = $wsh.CreateShortcut($lnkPath)
$sc.TargetPath = Join-Path $proj "node_modules\electron\dist\electron.exe"
$sc.Arguments = "."
$sc.WorkingDirectory = $proj
$sc.IconLocation = Join-Path $proj "electron\icon.ico"
$sc.Description = "轻媒助手 · LiteMedia - 免费开源多平台自媒体矩阵管理工具"
$sc.Save()
Write-Output "SHORTCUT_CREATED: $lnkPath"
