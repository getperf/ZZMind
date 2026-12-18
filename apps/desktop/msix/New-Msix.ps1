# Builds an MSIX of the desktop app. Run it in the Visual Studio developer shell
# (apps/desktop/README.md, Requirements).
# Test (default): signed with a self-signed certificate of this PC; the package, its public
# certificate and SHA-256 go to src-tauri/target/msix/<version>/.
# -Store: the identity reserved in Partner Center, unsigned (the Store signs it); the package and
# its SHA-256 go to src-tauri/target/msix-store/<version>/. Check it with WACK before submitting.
[CmdletBinding()]
param(
    # Four parts. Default: package.json's version with .0; raise the last part to update an installed test package.
    [ValidatePattern('^\d+\.\d+\.\d+\.\d+$')][string]$Version,
    [string]$CertificateThumbprint,
    # Package the zzmind.exe already built instead of building it.
    [switch]$SkipBuild,
    [switch]$Store
)
$ErrorActionPreference = 'Stop'
$desktop = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repo = [IO.Path]::GetFullPath((Join-Path $desktop '../..'))
$tauri = Join-Path $desktop 'src-tauri'
if (!$Version) {
    $Version = (Get-Content (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json).version + '.0'
    if ($Version -notmatch '^\d+\.\d+\.\d+\.0$') { throw "package.json's version is not x.y.z: $Version" }
}

$sdkRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/bin'
$sdk = Get-ChildItem $sdkRoot -Directory | Where-Object {
    $_.Name -match '^10\.0\.\d+\.0$' -and
    (Test-Path (Join-Path $_.FullName 'x64/makeappx.exe')) -and
    (Test-Path (Join-Path $_.FullName 'x64/makepri.exe')) -and
    (Test-Path (Join-Path $_.FullName 'x64/signtool.exe'))
} | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (!$sdk) { throw 'Install the Windows SDK with MakeAppx, MakePri and SignTool.' }
$makeappx = Join-Path $sdk.FullName 'x64/makeappx.exe'
$makepri = Join-Path $sdk.FullName 'x64/makepri.exe'
$signtool = Join-Path $sdk.FullName 'x64/signtool.exe'

if ($Store) {
    if ($Version -notmatch '\.0$') { throw 'A Store package needs the last part 0 (e.g. 0.1.0.0).' }
    $identityName = 'Getperf.ZZMind'
    $publisher = 'CN=23AC604C-6803-421F-8152-B36628D2ED05'
    $publisherDisplayName = 'Getperf'
} else {
    $identityName = 'ZZMind.Preview'
    $publisher = 'CN=ZZMind Development'
    $publisherDisplayName = 'ZZMind Development'
}

# The test certificate: made once, kept in CurrentUser/My with a key that cannot leave this PC.
# Losing it means the next package cannot update the installed one.
if ($Store) {
    $certificate = $null
} elseif ($CertificateThumbprint) {
    $certificate = Get-Item "Cert:/CurrentUser/My/$CertificateThumbprint"
} else {
    $certificate = Get-ChildItem Cert:/CurrentUser/My | Where-Object {
        $_.Subject -eq $publisher -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date).AddDays(7) -and
        (@($_.EnhancedKeyUsageList.ObjectId) -contains '1.3.6.1.5.5.7.3.3')
    } | Sort-Object NotAfter -Descending | Select-Object -First 1
    if (!$certificate) {
        $certificate = New-SelfSignedCertificate -Type Custom -Subject $publisher -FriendlyName 'ZZMind Preview MSIX' `
            -CertStoreLocation 'Cert:/CurrentUser/My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 `
            -KeyUsage DigitalSignature -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddYears(2) `
            -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
    }
}
if (!$Store -and ($certificate.Subject -ne $publisher -or !$certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date))) {
    throw 'A valid signing certificate matching the manifest Publisher is required.'
}

$exe = Join-Path $tauri 'target/x86_64-pc-windows-msvc/release/zzmind.exe'
if (!$SkipBuild) {
    # The page is built into the exe: the package needs only zzmind.exe beside its assets.
    Push-Location $desktop
    try {
        & npx tauri build --target x86_64-pc-windows-msvc --no-bundle
        if ($LASTEXITCODE -ne 0) { throw 'tauri build failed (run it in the Visual Studio developer shell).' }
    } finally { Pop-Location }
}
if (!(Test-Path $exe)) { throw "No ${exe}: build it, or run without -SkipBuild." }

$work = Join-Path $tauri "target/msix-work/$Version/$([guid]::NewGuid().ToString('N'))"
$stage = Join-Path $work 'stage'
$output = Join-Path $tauri "target/$(if ($Store) { 'msix-store' } else { 'msix' })/$Version"
$assets = Join-Path $stage 'Assets'
New-Item -ItemType Directory -Force $stage, $assets, $output | Out-Null
Copy-Item $exe $stage
Copy-Item (Join-Path $repo 'LICENSE') (Join-Path $stage 'LICENSE.txt')
Copy-Item (Join-Path $desktop 'THIRD_PARTY_NOTICES.md') $stage

# The tile and taskbar images, scaled from the app's 512 px icon.
Add-Type -AssemblyName System.Drawing
$source = [Drawing.Bitmap]::new((Join-Path $tauri 'icons/icon.png'))
function Save-IconPng([int]$size, [string]$name) {
    $bitmap = [Drawing.Bitmap]::new($size, $size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.Clear([Drawing.Color]::Transparent)
        $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.DrawImage($source, [Drawing.Rectangle]::new(0, 0, $size, $size))
        $bitmap.Save((Join-Path $assets $name), [Drawing.Imaging.ImageFormat]::Png)
    } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
try {
    foreach ($logo in @(@('Square44x44Logo', 44), @('Square150x150Logo', 150), @('StoreLogo', 50))) {
        Save-IconPng $logo[1] "$($logo[0]).png"
        foreach ($scale in @(100, 125, 150, 200, 400)) {
            Save-IconPng ([int][Math]::Ceiling($logo[1] * $scale / 100)) "$($logo[0]).scale-$scale.png"
        }
    }
    foreach ($size in @(16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256)) {
        foreach ($suffix in @('', '_altform-unplated', '_altform-lightunplated')) {
            Save-IconPng $size "Square44x44Logo.targetsize-$size$suffix.png"
        }
    }
} finally { $source.Dispose() }

[xml]$manifest = Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml') -Raw
$manifest.Package.Identity.SetAttribute('Version', $Version)
$manifest.Package.Identity.SetAttribute('Name', $identityName)
$manifest.Package.Identity.SetAttribute('Publisher', $publisher)
$manifest.Package.Properties.PublisherDisplayName = $publisherDisplayName
$manifest.Save((Join-Path $stage 'AppxManifest.xml'))

# The shell picks the plated, unplated and scaled images through resources.pri, not by file name.
$priConfig = Join-Path $work 'priconfig.xml'
& $makepri createconfig /cf $priConfig /dq 'lang-ja-JP' /o
if ($LASTEXITCODE -ne 0) { throw 'MakePri configuration failed.' }
[xml]$priSettings = Get-Content $priConfig -Raw
$null = $priSettings.resources.RemoveChild($priSettings.resources.packaging)
$resourceList = Join-Path $stage 'icon-assets.resfiles'
Get-ChildItem $assets -Filter '*.png' | Sort-Object Name | ForEach-Object { "Assets\$($_.Name)" } |
    Set-Content $resourceList -Encoding UTF8
$priSettings.resources.index.SetAttribute('startIndexAt', 'icon-assets.resfiles')
foreach ($indexer in @($priSettings.resources.index.'indexer-config')) {
    $null = $priSettings.resources.index.RemoveChild($indexer)
}
$resfilesIndexer = $priSettings.CreateElement('indexer-config')
$resfilesIndexer.SetAttribute('type', 'resfiles')
$resfilesIndexer.SetAttribute('qualifierDelimiter', '.')
$null = $priSettings.resources.index.AppendChild($resfilesIndexer)
$priSettings.Save($priConfig)
& $makepri new /pr $stage /cf $priConfig /of (Join-Path $stage 'resources.pri') /o
if ($LASTEXITCODE -ne 0) { throw 'MakePri resource indexing failed.' }
$priDump = Join-Path $work 'resources.dump.xml'
& $makepri dump /if (Join-Path $stage 'resources.pri') /of $priDump /o
if ($LASTEXITCODE -ne 0) { throw 'MakePri resource inspection failed.' }
[xml]$indexed = Get-Content $priDump -Raw
$appIcon = $indexed.SelectSingleNode("//NamedResource[@uri='ms-resource://$identityName/Files/Assets/Square44x44Logo.png']")
if (!$appIcon) { throw 'The manifest icon is missing from resources.pri.' }
foreach ($variant in @('UNPLATED', 'LIGHTUNPLATED')) {
    if (@($appIcon.Candidate | Where-Object { $_.qualifiers -match "AlternateForm-$variant(,|$)" }).Count -ne 14) {
        throw "resources.pri must hold all 14 $variant icon sizes."
    }
}
foreach ($logo in @('Square44x44Logo', 'Square150x150Logo', 'StoreLogo')) {
    $resource = $indexed.SelectSingleNode("//NamedResource[@uri='ms-resource://$identityName/Files/Assets/$logo.png']")
    if (!$resource -or @($resource.Candidate | Where-Object { $_.qualifiers -match 'Scale-' }).Count -ne 5) {
        throw "resources.pri must hold all five scales of $logo."
    }
}
Remove-Item -LiteralPath $resourceList

$packageName = "ZZMind_${Version}_x64.msix"
$package = Join-Path $output $packageName
& $makeappx pack /d $stage /p $package /h SHA256 /o
if ($LASTEXITCODE -ne 0) { throw 'MakeAppx validation or packaging failed.' }
if ($Store) {
    $hash = (Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash
    "$hash  $packageName" | Set-Content (Join-Path $output 'SHA256SUMS.txt') -Encoding UTF8
    Remove-Item -LiteralPath $work -Recurse -Force
    Write-Output "Store package (unsigned): $package"
    Write-Output "SHA256: $hash"
    return
}
& $signtool sign /fd SHA256 /sha1 $certificate.Thumbprint /s My $package
if ($LASTEXITCODE -ne 0) { throw 'SignTool signing failed.' }

$publicCertificate = Join-Path $output 'ZZMind-Test.cer'
Export-Certificate -Cert $certificate -FilePath $publicCertificate -Force | Out-Null
& (Join-Path $PSScriptRoot 'Test-Msix.ps1') -PackagePath $package -CertificatePath $publicCertificate
Copy-Item (Join-Path $PSScriptRoot 'INSTALL-ja.txt') $output
@($package, $publicCertificate) | ForEach-Object {
    "$((Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash)  $([IO.Path]::GetFileName($_))"
} | Set-Content (Join-Path $output 'SHA256SUMS.txt') -Encoding UTF8
@("Version: $Version", "Certificate thumbprint: $($certificate.Thumbprint)",
  "Certificate expires: $($certificate.NotAfter.ToString('yyyy-MM-dd'))", 'No timestamp (test distribution).') |
    Set-Content (Join-Path $output 'BUILD-INFO.txt') -Encoding UTF8
Remove-Item -LiteralPath $work -Recurse -Force
Write-Output "Package: $package"
