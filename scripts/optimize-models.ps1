# Lag step 2: fewer triangles + Draco compression for the big character models.
# Run from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\optimize-models.ps1
# Optional: a different amount of triangles to keep (0.35 = 35%):
#   powershell -ExecutionPolicy Bypass -File scripts\optimize-models.ps1 -Ratio 0.5
#
# Always starts from the *-backup.glb originals (made on the first run), so it can be run again safely.

# Only the bicycle by default (the walkers keep their full shape: their walk looked wrong once simplified).
#   -Only people / -Only all to include the people file.

param(
    [double]$Ratio = 0.35,
    [string]$Only = 'vehicle'
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$models = @()
if($Only -eq 'vehicle' -or $Only -eq 'all') { $models += 'static\vehicle\default.glb' }
if($Only -eq 'people' -or $Only -eq 'all') { $models += 'static\people\people.glb' }

# Options that keep the game's structure: separate moving parts (pedals, wheels, steering, limbs),
# the palette texture and the textures untouched.
$options = @(
    '--compress', 'draco',
    '--texture-compress', 'false',
    '--flatten', 'false',
    '--join', 'false',
    '--instance', 'false',
    '--palette', 'false',
    '--simplify-ratio', $Ratio.ToString([System.Globalization.CultureInfo]::InvariantCulture),
    '--simplify-error', '0.002'
)

foreach($model in $models)
{
    $backup = $model -replace '\.glb$', '-backup.glb'

    # First run: keep the original. Later runs: the backup is the original.
    if(-not (Test-Path $backup))
    {
        Copy-Item $model $backup
        Write-Host "backup: $backup"
    }

    Write-Host ""
    Write-Host "optimizing $model (keep $([int]($Ratio * 100))% of the triangles)..." -ForegroundColor Cyan
    # The bicycle (and its rider) is only compressed, not simplified: simplifying made holes in the rider's hair
    $modelOptions = $options
    if($model -like '*vehicle*')
    {
        $modelOptions = @($options | Select-Object -First 12) + @('--simplify', 'false')
    }
    & npx --yes @gltf-transform/cli optimize $backup $model @modelOptions
    if($LASTEXITCODE -ne 0) { throw "gltf-transform failed on $model" }
}

Write-Host ""
Write-Host "done:" -ForegroundColor Green
Get-Item $models | Select-Object Name, @{ Name = 'MB'; Expression = { [math]::Round($_.Length / 1MB, 2) } } | Format-Table -AutoSize
Write-Host "Restart 'npm run dev' and do a hard refresh in the browser."
