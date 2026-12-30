# Builds Hemovore: tests the Blood code, compiles it to WebAssembly, and writes
#   web/virus.wasm          (used by web/index.html when served over http)
#   dist/hemovore.html      (one self-contained file: double-click to play)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# On Windows, find Blood and LLVM in their default install folders. Elsewhere (CI on Linux),
# blood, clang and wasm-ld are expected on PATH.
if ($IsWindows -or $env:OS -eq 'Windows_NT') {
    $bloodBin = Join-Path $env:LOCALAPPDATA 'Programs\Blood\bin'
    $llvmBin = 'C:\Program Files\LLVM\bin'
    foreach ($dir in @($bloodBin, $llvmBin)) {
        if ((Test-Path $dir) -and -not ($env:Path -split ';' -contains $dir)) { $env:Path = "$dir;$env:Path" }
    }
}

blood test
if ($LASTEXITCODE -ne 0) { throw 'blood test failed' }
blood build virus --emit cdylib --target wasm32-unknown-unknown -o web/virus.wasm
if ($LASTEXITCODE -ne 0) { throw 'blood build failed' }

New-Item -ItemType Directory -Force dist | Out-Null
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path web/virus.wasm)))
$html = Get-Content web/index.html -Raw
# Inline every local <script src="x.js">, putting the wasm (base64) before the first one.
$first = $true
$out = [regex]::Replace($html, '<script src="([\w.-]+\.js)"></script>', {
    param($m)
    $code = Get-Content (Join-Path 'web' $m.Groups[1].Value) -Raw
    $prefix = ''
    if ($script:first) { $prefix = "<script>window.VIRUS_WASM_B64 = '$b64';</script>`n"; $script:first = $false }
    "$prefix<script>`n$code`n</script>"
})
if ($first) { throw 'no script tags found in web/index.html' }
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist/hemovore.html'), $out)
Write-Host "Built dist/hemovore.html ($([math]::Round($out.Length / 1KB)) KB)"
