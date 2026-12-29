param(
    [string]$KiwixZip = "",
    [string]$KiwixDir = ""
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$VendorKiwix = Join-Path $PSScriptRoot "vendor\kiwix"
$SpecPath = Join-Path $PSScriptRoot "OfflineMallards.spec"
$IssPath = Join-Path $PSScriptRoot "installer.iss"

Write-Host "==> Preparing Offline Mallards Windows build..." -ForegroundColor Cyan

# 1. Stage kiwix-serve.exe (optional, strongly recommended for average users)
New-Item -ItemType Directory -Force -Path $VendorKiwix | Out-Null

if ($KiwixZip -and (Test-Path $KiwixZip)) {
    Write-Host "==> Extracting kiwix-tools from $KiwixZip..."
    $TmpDir = Join-Path $env:TEMP "om_kiwix_extract"
    if (Test-Path $TmpDir) { Remove-Item -Recurse -Force $TmpDir }
    Expand-Archive -Path $KiwixZip -DestinationPath $TmpDir -Force
    Get-ChildItem -Path $TmpDir -Recurse -Include "kiwix-serve.exe","*.dll" | Copy-Item -Destination $VendorKiwix -Force
    Remove-Item -Recurse -Force $TmpDir
} elseif ($KiwixDir -and (Test-Path $KiwixDir)) {
    Write-Host "==> Copying kiwix-serve.exe from $KiwixDir..."
    Get-ChildItem -Path $KiwixDir -File | Where-Object { $_.Name -eq "kiwix-serve.exe" -or $_.Extension -eq ".dll" } | Copy-Item -Destination $VendorKiwix -Force
} elseif (-not (Test-Path (Join-Path $VendorKiwix "kiwix-serve.exe"))) {
    $Found = Get-Command kiwix-serve.exe -ErrorAction SilentlyContinue
    if ($Found) {
        $FoundDir = Split-Path -Parent $Found.Source
        Write-Host "==> Found kiwix-serve.exe at $($Found.Source); staging binaries..."
        Get-ChildItem -Path $FoundDir -File | Where-Object { $_.Name -eq "kiwix-serve.exe" -or $_.Extension -eq ".dll" } | Copy-Item -Destination $VendorKiwix -Force
    } else {
        Write-Warning "kiwix-serve.exe not found. Download kiwix-tools for Windows and re-run with -KiwixZip <path> to bundle it."
    }
}

# 2. Check PyInstaller
$PyInstaller = Get-Command pyinstaller -ErrorAction SilentlyContinue
if (-not $PyInstaller) {
    Write-Error "PyInstaller is not installed. Run: pip install pyinstaller pystray pillow"
}

# 3. Build OfflineMallards.exe (--onedir)
Push-Location $Root
try {
    Write-Host "==> Building OfflineMallards.exe with PyInstaller..." -ForegroundColor Cyan
    pyinstaller --clean --noconfirm $SpecPath
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed." }
} finally {
    Pop-Location
}

# 4. Build OfflineMallards-Setup.exe with Inno Setup
$Iscc = Get-Command iscc -ErrorAction SilentlyContinue
if (-not $Iscc) {
    $Candidates = @(
        "${env:LOCALAPPDATA}\Programs\Inno Setup 6\ISCC.exe",
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "${env:ProgramFiles}\Inno Setup 6\ISCC.exe"
    )
    foreach ($Candidate in $Candidates) {
        if ($Candidate -and (Test-Path $Candidate)) {
            $Iscc = Get-Item $Candidate
            break
        }
    }
}
if ($Iscc) {
    $IsccPath = if ($Iscc.Source) { $Iscc.Source } else { $Iscc.FullName }
    Write-Host "==> Building installer with Inno Setup..." -ForegroundColor Cyan
    & $IsccPath $IssPath
    if ($LASTEXITCODE -ne 0) { throw "Inno Setup build failed." }
    Write-Host "==> Done! Installer created at: $(Join-Path $Root 'dist\OfflineMallards-Setup.exe')" -ForegroundColor Green
} else {
    Write-Warning "Inno Setup (ISCC.exe) not found. Portable folder built at: $(Join-Path $Root 'dist\OfflineMallards')"
    Write-Warning "Install Inno Setup 6 and run: iscc packaging\installer.iss"
}
