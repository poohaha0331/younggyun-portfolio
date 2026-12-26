# Removes files the site never loads, so the build is small enough to upload (about 40 MB instead of 200 MB).
# Run from the project folder:  powershell -ExecutionPolicy Bypass -File scripts\clean-for-deploy.ps1
$ErrorActionPreference = 'SilentlyContinue'
$targets = @(
    'static\sounds\musics\*.wav',          # music sources (the site plays the .mp3 files)
    'static\projects',                     # Bruno's project images (projects area removed)
    'static\lab',                          # Bruno's lab images (lab area removed)
    'static\ui\previews\*.png',            # menu pictures (the site uses the .webp files)
    'static\ui\map\*.png',                 # old map pictures (the site uses the .webp files)
    'static\draco\draco_encoder.js',       # only needed to create files, not to view them
    'static\draco\gltf\draco_encoder.js',
    'dist'
)
foreach($t in $targets)
{
    if(Test-Path $t)
    {
        Remove-Item $t -Recurse -Force
        Write-Host "removed  $t"
    }
}
Write-Host ''
Write-Host 'Done. Now run:  npm run build'
