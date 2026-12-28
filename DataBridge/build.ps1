param(
    [switch]$Clean,
    [switch]$PortableExe,
    [switch]$Installer
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$Py = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$PyInstaller = Join-Path $PSScriptRoot ".venv\Scripts\pyinstaller.exe"

if (-not (Test-Path $PyInstaller)) {
    throw "PyInstaller is not installed in .venv. Run: .\.venv\Scripts\python -m pip install pyinstaller"
}

$env:QT_QPA_PLATFORM = "offscreen"
& $Py (Join-Path $PSScriptRoot "packaging\make_icon.py")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($Clean) {
    Remove-Item -Recurse -Force (Join-Path $PSScriptRoot "build") -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force (Join-Path $PSScriptRoot "dist") -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force (Join-Path $PSScriptRoot "installer_out") -ErrorAction SilentlyContinue
}

& $PyInstaller --noconfirm --clean (Join-Path $PSScriptRoot "DataBridge.spec")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($PortableExe) {
    $Icon = Join-Path $PSScriptRoot "assets\databridge.ico"
    $SampleArgs = @()
    Get-ChildItem (Join-Path $PSScriptRoot "samples\*.xlsx") | Where-Object { -not $_.Name.StartsWith("~$") } | ForEach-Object {
        $SampleArgs += "--add-data"
        $SampleArgs += ($_.FullName + ";samples")
    }
    & $PyInstaller --noconfirm --clean --onefile --windowed `
        --name "DataBridge-Portable" `
        --icon $Icon `
        @SampleArgs `
        --hidden-import "openpyxl.cell._writer" `
        --exclude-module "PySide6.QtWebEngineCore" `
        --exclude-module "PySide6.QtWebEngineWidgets" `
        --exclude-module "PySide6.QtWebEngineQuick" `
        --exclude-module "PySide6.QtPdf" `
        --exclude-module "PySide6.QtQml" `
        --exclude-module "PySide6.QtQuick" `
        --exclude-module "PySide6.Qt3DCore" `
        --exclude-module "PySide6.Qt3DRender" `
        --exclude-module "PySide6.QtMultimedia" `
        --exclude-module "PySide6.QtCharts" `
        --exclude-module "PySide6.QtSql" `
        --exclude-module "pytest" `
        --exclude-module "tkinter" `
        (Join-Path $PSScriptRoot "app.py")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if ($Installer) {
    $IsccPaths = @(
        "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        "C:\Program Files\Inno Setup 6\ISCC.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe")
    )
    $Iscc = $IsccPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $Iscc) {
        $Cmd = Get-Command iscc.exe -ErrorAction SilentlyContinue
        if ($Cmd) { $Iscc = $Cmd.Source }
    }
    if (-not $Iscc) {
        Write-Warning "Inno Setup 6 (ISCC.exe) not found. Install it (`winget install -e --id JRSoftware.InnoSetup`) and re-run .\build.ps1 -Installer to compile SpareSetu-DataBridge-Setup.exe."
    } else {
        & $Iscc (Join-Path $PSScriptRoot "installer\DataBridge.iss")
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

Write-Host "Build completed. Output in $PSScriptRoot\dist\"
