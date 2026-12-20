# Windows packaging for Ideas. Use a fresh output file and the unsigned Electron runtime.
param([Parameter(Mandatory)][string]$OutputExe, [string]$VersionSource)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dest = [IO.Path]::GetFullPath($OutputExe, $PWD.Path)
if ([IO.File]::Exists($dest)) { throw "Use a fresh output path: $dest" }
Add-Type -AssemblyName System.Drawing
if (-not ('IdeasIconResource' -as [type])) {
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IdeasIconResource {
  [DllImport("version.dll", CharSet=CharSet.Unicode)]
  public static extern uint GetFileVersionInfoSize(string path, out uint ignored);
  [DllImport("version.dll", CharSet=CharSet.Unicode)]
  public static extern bool GetFileVersionInfo(string path,uint ignored,uint size,byte[] buffer);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool UpdateResource(IntPtr handle, IntPtr type, IntPtr id, ushort language, byte[] data, uint length);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool EndUpdateResource(IntPtr handle, bool discard);
}
"@
}
function Write-IconResource([int]$type, [int]$id, [byte[]]$bytes) {
  if (![IdeasIconResource]::UpdateResource($handle,$type,$id,1033,$bytes,$bytes.Length)) {
    throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error())
  }
}
$sizes = 16,20,24,32,40,48,64,96,128,256
$logo = [Drawing.Image]::FromFile((Join-Path $root 'renderer\icon.png'))
$ico = [IO.BinaryWriter]::new([IO.MemoryStream]::new())
$group = [IO.BinaryWriter]::new([IO.MemoryStream]::new())
$frames = [Collections.Generic.List[byte[]]]::new()
$offset = 6 + 16 * $sizes.Length
try {
  foreach ($writer in $ico,$group) {
    $writer.Write([byte[]]@(0,0,1,0,$sizes.Length,0))
  }
  foreach ($n in $sizes) {
    $frame = [Drawing.Bitmap]::new($n,$n)
    $g = [Drawing.Graphics]::FromImage($frame)
    $stream = [IO.MemoryStream]::new()
    try {
      $g.InterpolationMode = 'HighQualityBicubic'
      $g.PixelOffsetMode = 'Half'
      $g.DrawImage($logo, 0, 0, $n, $n)
      $frame.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
      $data = $stream.ToArray()
    } finally { $g.Dispose(); $frame.Dispose(); $stream.Dispose() }
    $frames.Add($data)
    # ICO offsets become RT_ICON ids in a Windows RT_GROUP_ICON directory.
    foreach ($writer in $ico,$group) {
      $writer.Write([byte[]]@(($n % 256),($n % 256),0,0,1,0,32,0))
      $writer.Write([uint32]$data.Length)
    }
    $ico.Write([uint32]$offset)
    $offset += $data.Length
    $group.Write([uint16]$frames.Count)
  }
  foreach ($data in $frames) { $ico.Write($data) }
  [IO.File]::WriteAllBytes((Join-Path $root 'renderer\icon.ico'),$ico.BaseStream.ToArray())
  [IO.File]::Copy((Join-Path $root 'node_modules\electron\dist\electron.exe'), $dest)
  $handle = [IdeasIconResource]::BeginUpdateResource($dest,$false)
  if ($handle -eq 0) { throw 'Cannot open runtime resources' }
  $discard = $true
  try {
    for ($i=0; $i -lt $frames.Count; $i++) { Write-IconResource 3 ($i+1) $frames[$i] }
    Write-IconResource 14 1 $group.BaseStream.ToArray()
    if ($VersionSource) {
      [uint32]$ignored=0
      $len=[IdeasIconResource]::GetFileVersionInfoSize($VersionSource,[ref]$ignored)
      $bytes=[byte[]]::new($len)
      if (!$len -or ![IdeasIconResource]::GetFileVersionInfo($VersionSource,0,$len,$bytes)) { throw 'Version resource missing' }
      $size=[BitConverter]::ToUInt16($bytes,0)
      Write-IconResource 16 1 $bytes[0..($size-1)]
    }
    $discard = $false
  } finally {
    if (![IdeasIconResource]::EndUpdateResource($handle,$discard)) { throw 'Could not finish icon resources' }
  }
} finally { $logo.Dispose(); $ico.Dispose(); $group.Dispose() }
