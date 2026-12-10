param(
    [string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe',
    [int]$Threads = 8,
    [switch]$InspectBacks,
    [switch]$KeepPasses
)

$ErrorActionPreference = 'Stop'
$argsBlender = @('-b', '--factory-startup', '-t', $Threads, '--python-exit-code', '1', '--python')
& $Blender @argsBlender (Join-Path $PSScriptRoot 'build.py')
if ($LASTEXITCODE) { throw 'Hero export failed.' }
& node (Join-Path $PSScriptRoot 'check.mjs') --render
if ($LASTEXITCODE) { throw 'Native binding or clip playback check failed.' }
$passes = @('rest', 'faces', 'motion')
if ($InspectBacks) { $passes += 'audit' }
& $Blender @argsBlender (Join-Path $PSScriptRoot 'render.py') -- @passes
if ($LASTEXITCODE) { throw 'Camera pass failed.' }
& node (Join-Path $PSScriptRoot 'sheet.mjs')
if ($LASTEXITCODE) { throw 'Atlas compositing failed.' }
if (-not $KeepPasses) {
    foreach ($pass in $passes) {
        Remove-Item -LiteralPath (Join-Path $PSScriptRoot "$pass.png"), (Join-Path $PSScriptRoot "aov-${pass}Glow.png")
    }
    Remove-Item -LiteralPath (Join-Path $PSScriptRoot 'pose-samples.json')
}
