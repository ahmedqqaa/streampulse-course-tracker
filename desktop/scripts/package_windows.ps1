param(
  [string]$BuildDir = "$PSScriptRoot\..\build",
  [string]$DistRoot = "$PSScriptRoot\..\..\dist",
  [string]$Version = "2.0.0"
)

$ErrorActionPreference = "Stop"

$RootDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$PkgName = "DeepStudy-$Version-Windows-x64"
$StageDir = Join-Path $DistRoot $PkgName
$ExePath = Join-Path $BuildDir "DeepStudy.exe"

if (-not (Test-Path $ExePath)) {
  $ReleaseCandidate = Join-Path $BuildDir "Release\DeepStudy.exe"
  if (Test-Path $ReleaseCandidate) {
    $ExePath = $ReleaseCandidate
  } else {
    throw "DeepStudy.exe not found in $BuildDir"
  }
}

if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $StageDir "memes") | Out-Null

Copy-Item $ExePath (Join-Path $StageDir "DeepStudy.exe")
Copy-Item (Join-Path $RootDir "eng.traineddata") (Join-Path $StageDir "eng.traineddata")
Copy-Item (Join-Path $RootDir "desktop\resources\deepstudy.svg") (Join-Path $StageDir "deepstudy.svg")
Copy-Item (Join-Path $RootDir "README.md") (Join-Path $StageDir "README.md")
Copy-Item (Join-Path $RootDir "desktop\BUILD_WINDOWS.md") (Join-Path $StageDir "BUILD_WINDOWS.md")

$WinDeployQt = Get-Command windeployqt6 -ErrorAction SilentlyContinue
if (-not $WinDeployQt) { $WinDeployQt = Get-Command windeployqt -ErrorAction SilentlyContinue }
if (-not $WinDeployQt) { throw "windeployqt was not found on PATH." }

& $WinDeployQt.Source --release --compiler-runtime --no-translations (Join-Path $StageDir "DeepStudy.exe")
if ($LASTEXITCODE -ne 0) { throw "windeployqt failed with exit code $LASTEXITCODE" }

@"
DeepStudy Portable Windows Package ($Version)
=============================================

1. Double-click DeepStudy.exe to launch.
2. Drop custom roast video/image/audio clips into the `memes` folder next to DeepStudy.exe.
3. Optional Native OCR CLI: install Tesseract-OCR to `C:\Program Files\Tesseract-OCR\tesseract.exe`
   if you want standalone local toolbar OCR without connecting to Node server.js.
4. Optional Cloud Sync / YouTube Fetch / Local AI:
   - Run local Ollama (`ollama serve`) with `qwen3.5:0.8b` pulled for offline AI monitoring.
   - Or connect via Account / Sync to a running DeepStudy Node server (`node server.js`).
"@ | Set-Content -Encoding UTF8 (Join-Path $StageDir "QUICKSTART.txt")

$ZipPath = Join-Path $DistRoot "$PkgName.zip"
if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
Compress-Archive -Path $StageDir -DestinationPath $ZipPath -CompressionLevel Optimal
Write-Host "Packaged Windows zip: $ZipPath"
