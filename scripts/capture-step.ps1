# Worker for capture.ps1 (Windows PowerShell 5.1). Not meant to be run by hand.
# Runs inside its own visible console window (conhost): runs the step's commands for real,
# shows "PS> command" and the real output in the window (split into pages if it is longer than
# the window), and photographs ONLY this window with Graphics.CopyFromScreen (real pixels,
# DPI-aware). Nothing is drawn or edited. If any command fails, no image is saved.
param([Parameter(Mandatory = $true)][string]$SpecPath)

$spec = Get-Content -LiteralPath $SpecPath -Raw | ConvertFrom-Json
$cols = [int]$spec.cols; $rows = [int]$spec.rows
$root = $spec.root

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class Win {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  // Photograph exactly this window. Returns the number of distinct colours seen (0 = failed, small = blank).
  public static int Shot(IntPtr h, string path) {
    RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) return 0;
    int w = r.Right - r.Left, ht = r.Bottom - r.Top;
    if (w < 200 || ht < 100) return 0;
    using (var bmp = new Bitmap(w, ht)) {
      using (var g = Graphics.FromImage(bmp)) { g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, ht)); }
      var seen = new System.Collections.Generic.HashSet<int>();
      int popup = 0;   // the Windows 11 notification dialog has a light-blue "Close" button (76,194,255)
      for (int y = 0; y < ht; y += 3) for (int x = 0; x < w; x += 3) {
        Color c = bmp.GetPixel(x, y); seen.Add(c.ToArgb());
        if (c.B > 235 && c.G > 175 && c.G < 215 && c.R > 60 && c.R < 110) popup++;
      }
      if (popup > 40) return -1;   // a system popup is covering the window: do not save this image
      bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png);
      return seen.Count;
    }
  }
}
'@
[void][Win]::SetProcessDPIAware()

function Save-Result($ok, $message, $images, $codes) {
  @{ ok = $ok; message = $message; images = @($images); exitCodes = @($codes) } | ConvertTo-Json -Compress | Set-Content -LiteralPath $spec.result -Encoding UTF8
}

try {
  # ---- window: fixed size, top-left, always on top while we work ----
  cmd /c "mode con: cols=$cols lines=$rows" | Out-Null
  $h = [Win]::GetConsoleWindow()
  [void][Win]::SetWindowPos($h, [IntPtr](-1), 30, 20, 0, 0, 0x0041)   # TOPMOST, no resize, show
  [void][Win]::SetForegroundWindow($h)
  [Console]::CursorVisible = $false
  $Host.UI.RawUI.WindowTitle = "Windows PowerShell"
  Set-Location -LiteralPath $root
  $prompt = "PS $root> "

  # ---- run every command for real, output goes to a temp file (no PowerShell error wrapping) ----
  $transcript = New-Object System.Collections.ArrayList   # items: @{t='cmd'|'out'|'note'; s=text}
  $codes = @()
  $n = 0
  foreach ($cmd in $spec.cmds) {
    $n++
    Clear-Host
    Write-Host "$prompt$cmd" -ForegroundColor Green
    Write-Host "(running...)" -ForegroundColor DarkGray
    $tmp = Join-Path $env:TEMP ("capture-out-{0}-{1}.txt" -f $PID, $n)
    $child = '$OutputEncoding=[Text.Encoding]::UTF8;[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ProgressPreference="SilentlyContinue";Set-Location -LiteralPath ''' + $root + ''';' +
             $cmd + ';$e = $LASTEXITCODE; if ($e) { exit $e } else { exit 0 }'
    $b64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
    cmd.exe /c "powershell.exe -NoProfile -ExecutionPolicy Bypass -OutputFormat Text -EncodedCommand $b64 > `"$tmp`" 2>&1"
    $code = $LASTEXITCODE
    $codes += $code
    $text = if (Test-Path $tmp) { [IO.File]::ReadAllText($tmp, [Text.Encoding]::UTF8) } else { "" }
    Remove-Item $tmp -ErrorAction SilentlyContinue
    $text = [regex]::Replace($text, "\x1b\[[0-9;?]*[A-Za-z]", "")
    $lines = @($text -split "\r?\n" | ForEach-Object { $_.TrimEnd() })
    while ($lines.Count -gt 0 -and $lines[-1] -eq "") { $lines = @($lines | Select-Object -SkipLast 1) }
    if ($code -ne 0) {
      Clear-Host
      Write-Host "$prompt$cmd" -ForegroundColor Green
      $lines | ForEach-Object { Write-Host $_ }
      Write-Host "COMMAND FAILED (exit code $code). No screenshot is saved for this step." -ForegroundColor Red
      Save-Result $false "command failed with exit code ${code}: $cmd" @() $codes
      Start-Sleep 4
      exit 1
    }
    [void]$transcript.Add(@{ t = 'cmd'; s = "$prompt$cmd" })
    foreach ($l in $lines) { [void]$transcript.Add(@{ t = 'out'; s = $l }) }
  }

  # ---- split into pages so nothing is cut off ----
  $capacity = $rows - 1
  $pages = New-Object System.Collections.ArrayList
  $cur = New-Object System.Collections.ArrayList; $used = 0
  function Vis($s) { [Math]::Max(1, [Math]::Ceiling($s.Length / [double]($cols - 1))) }
  foreach ($item in $transcript) {
    $v = Vis $item.s
    if ($used + $v + 1 -gt $capacity -and $cur.Count -gt 0) { [void]$pages.Add($cur); $cur = New-Object System.Collections.ArrayList; $used = 0
      [void]$cur.Add(@{ t = 'note'; s = '(continued from the previous image)' }); $used += 1 }
    [void]$cur.Add($item); $used += $v
  }
  if ($cur.Count -gt 0) { [void]$pages.Add($cur) }

  # ---- show each page and photograph the window ----
  $images = @()
  $p = 0
  foreach ($page in $pages) {
    $p++
    Clear-Host
    foreach ($item in $page) {
      switch ($item.t) {
        'cmd'  { Write-Host $item.s -ForegroundColor Green }
        'note' { Write-Host $item.s -ForegroundColor DarkGray }
        default { Write-Host $item.s }
      }
    }
    if ($p -lt $pages.Count) { Write-Host "(output continues on the next image)" -ForegroundColor DarkGray }
    Start-Sleep -Milliseconds 900
    $name = if ($pages.Count -eq 1) { $spec.file } else { [IO.Path]::GetFileNameWithoutExtension($spec.file) + "_p$p" + [IO.Path]::GetExtension($spec.file) }
    $path = Join-Path $spec.outDir $name
    $colours = [Win]::Shot($h, $path)
    $tries = 0
    while ($colours -eq -1 -and $tries -lt 4) {
      # A Windows popup (for example "battery is running low") is in front: close it with Enter, bring our window back, retake.
      $tries++
      Add-Type -AssemblyName System.Windows.Forms
      [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
      Start-Sleep -Milliseconds 1500
      [void][Win]::SetWindowPos($h, [IntPtr](-1), 30, 20, 0, 0, 0x0041)
      [void][Win]::SetForegroundWindow($h)
      Start-Sleep -Milliseconds 700
      $colours = [Win]::Shot($h, $path)
    }
    if ($colours -lt 6) {
      Remove-Item $path -ErrorAction SilentlyContinue
      Save-Result $false "capture looks blank or failed ($colours colours) - is the screen locked or the window hidden?" $images $codes
      exit 2
    }
    $images += $name
  }
  Save-Result $true "ok" $images $codes
  exit 0
}
catch {
  Save-Result $false ("worker error: " + $_.Exception.Message) @() @()
  exit 3
}
