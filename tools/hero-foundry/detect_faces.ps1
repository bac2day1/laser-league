# Detects all real faces in all 22 photos using Windows.Media.FaceAnalysis.FaceDetector (EXIF-rotated!)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.ExifOrientationMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.ColorManagementMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.FaceAnalysis.FaceDetector, Windows.Media.FaceAnalysis, ContentType=WindowsRuntime]

$detector = Await ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector])

$desk = 'C:\Users\grtaylor\Desktop'
$raw = 'V:\repo\laser-league\assets\hero-foundry\private\friends-batch-1\raw'
$files = @(
  'DSCN2280.JPG','DSCN2351.JPG','IMG_5769.JPG','IMG_5822.JPG','DSCF2694.JPG','IMG_1188.JPG',
  'IMG_1946.JPG','IMG_1959.JPG','IMG_7514.JPG','IMG_8324.PNG',
  'McCarty Wedding 039.JPG','McCarty Wedding 112.JPG','McCarty Wedding 124.JPG',
  'IMG_2564.HEIC','IMG_2705.HEIC','IMG_2718.HEIC','IMG_2732.HEIC','IMG_2760.HEIC','IMG_2764.HEIC','IMG_2936.HEIC','IMG_1081.HEIC','IMG_1930.HEIC'
)

$results = @()
foreach ($fn in $files) {
  $p = if ($fn -match '\.HEIC$') { Join-Path $raw ($fn -replace '\.HEIC$','.jpg') } else { Join-Path $desk $fn }
  if (!(Test-Path $p)) { Write-Warning "Missing $p"; continue }
  $sf = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
  $stream = Await ($sf.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $ow = $dec.OrientedPixelWidth
  $oh = $dec.OrientedPixelHeight
  # Downscale huge photos slightly for fast/reliable Gray8 face detection while keeping exact proportions
  $scale = [Math]::Min(1.0, 1400.0 / [Math]::Max($ow, $oh))
  $tw = [uint32][Math]::Round($ow * $scale)
  $th = [uint32][Math]::Round($oh * $scale)
  $tr = New-Object Windows.Graphics.Imaging.BitmapTransform
  $tr.ScaledWidth = $tw; $tr.ScaledHeight = $th
  $bmp = Await ($dec.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $gray = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($bmp, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
  $faces = Await ($detector.DetectFacesAsync($gray)) ([System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]])
  $flist = @()
  foreach ($f in $faces) {
    $b = $f.FaceBox
    $flist += [pscustomobject]@{
      x = [Math]::Round($b.X / $tw, 4)
      y = [Math]::Round($b.Y / $th, 4)
      w = [Math]::Round($b.Width / $tw, 4)
      h = [Math]::Round($b.Height / $th, 4)
      cx = [Math]::Round(($b.X + $b.Width * 0.5) / $tw, 4)
      cy = [Math]::Round(($b.Y + $b.Height * 0.5) / $th, 4)
      pxW = $b.Width
    }
  }
  # Sort faces left-to-right
  $flist = @($flist | Sort-Object cx)
  $results += [pscustomobject]@{ file = $fn; src = $p; width = $ow; height = $oh; faces = $flist }
  Write-Output ("{0,-26} {1}x{2}  faces={3}" -f $fn, $ow, $oh, $flist.Count)
  $gray.Dispose(); $bmp.Dispose(); $stream.Dispose()
}
$results | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 'V:\repo\laser-league\assets\hero-foundry\private\friends-batch-1\detected_faces.json'
Write-Output "SAVED detected_faces.json"
