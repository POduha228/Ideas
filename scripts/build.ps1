# Windows x64, PowerShell 7 and the .NET Framework compiler bundled with Windows.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$release=Join-Path (Split-Path -Parent $root) 'release'
$build=Join-Path $root ('userdata\build-'+[guid]::NewGuid().ToString('N'))
$stage=Join-Path $build 'Ideas'
$runtime=Join-Path $root 'node_modules\electron\dist'
$appDir=Join-Path $stage 'resources\app'
$version=(Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json).version
$numeric=($version -split '-')[0]+'.0'
$compiler=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
foreach($folder in $release,$stage,$appDir) { [void][IO.Directory]::CreateDirectory($folder) }
function Invoke-IdeasCompiler([string[]]$Arguments) {
  & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 @Arguments
  if ($LASTEXITCODE) {throw 'Failed to build Ideas executables'}
}
$stamp=Join-Path $build 'Version.cs'
$stampExe=Join-Path $build 'Ideas.exe'
[IO.File]::WriteAllText($stamp,@"
using System.Reflection;
[assembly:AssemblyTitle("Ideas")]
[assembly:AssemblyProduct("Ideas")]
[assembly:AssemblyCompany("Ideas")]
[assembly:AssemblyVersion("$numeric")]
[assembly:AssemblyFileVersion("$numeric")]
[assembly:AssemblyInformationalVersion("$version")]
#if RUNTIME
class Stamp { static void Main() {} }
#endif
"@)
Invoke-IdeasCompiler @('/define:RUNTIME',"/out:$stampExe",$stamp)
$exe=Join-Path $stage 'Ideas.exe'
& (Join-Path $PSScriptRoot 'windows-icon.ps1') -OutputExe $exe -VersionSource $stampExe
$meta=(Get-Item -LiteralPath $exe).VersionInfo
if($meta.ProductName -ne 'Ideas' -or $meta.ProductVersion -ne $version){ throw "Wrong file metadata $meta" }
Get-ChildItem -LiteralPath $runtime -File | Where-Object { $_.Name -notin 'electron.exe','debug.log','version' } | Copy-Item -Destination $stage
Copy-Item -LiteralPath (Join-Path $runtime 'locales') -Recurse -Destination $stage
foreach($name in 'renderer','main.js','vault.js','mcp.js','preload.js') {
  Copy-Item -LiteralPath (Join-Path $root $name) -Destination $appDir -Recurse
}
$pkg=Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json
$pkg | Select-Object name,productName,version,description,main | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $appDir 'package.json')
$common=@('/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:Microsoft.CSharp.dll',"/win32icon:$root\renderer\icon.ico")
$sources=@($stamp,(Join-Path $PSScriptRoot 'Setup.cs'))
$portable=Join-Path $release "Ideas-Portable-$version-win-x64.zip"
$zip=Join-Path $build 'Ideas.zip'
$setup=Join-Path $build "Ideas-Setup-$version-win-x64.exe"
Copy-Item -LiteralPath (Join-Path $root 'GUIDE.md') -Destination $stage
Copy-Item -LiteralPath (Join-Path $root 'GUIDE.md') -Destination $release -Force
Write-Output "Staged runtime $stage"
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
Copy-Item -LiteralPath $zip -Destination $portable -Force
$uninstall=Join-Path $build 'Uninstall.exe'
Invoke-IdeasCompiler ($common+@('/define:UNINSTALL',"/out:$uninstall")+$sources)
$archive=[IO.Compression.ZipFile]::Open($zip,'Update')
try { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$uninstall,'Uninstall.exe') } finally { $archive.Dispose() }
Invoke-IdeasCompiler ($common+@("/resource:$zip,Ideas.zip","/out:$setup")+$sources)
Copy-Item -LiteralPath $setup -Destination $release -Force
$files = (Join-Path $release 'GUIDE.md'), $portable, (Join-Path $release (Split-Path -Leaf $setup))
$files | ForEach-Object {
  $hash = (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $(Split-Path -Leaf $_)"
} | Set-Content -Encoding ascii -LiteralPath (Join-Path $release 'SHA256SUMS.txt')
Write-Output "Release $release"
