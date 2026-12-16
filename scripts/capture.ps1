# Fully automatic terminal screenshots (Windows PowerShell 5.1) - no keys to press.
# For every step it opens a real console window, runs the command(s) for real, waits until they
# finish, and photographs only that window (see capture-step.ps1). Long output is split into
# several images (name_p1.png, name_p2.png ...). If a command fails, it stops and saves nothing
# for that step. It never runs "down -v", never removes volumes, never prints .env or passwords.
#
#   powershell -ExecutionPolicy Bypass -File scripts\capture.ps1 -Part 1    # stack must be at v1.0
#   (browser screenshot 24 is taken between the parts)
#   powershell -ExecutionPolicy Bypass -File scripts\capture.ps1 -Part 2    # stack must be at v2.0
#   -Only 04   run just the step whose file name starts with 04
#   -OutDir X  save images in another folder (for tests)
#
# The screen must be on and unlocked; the capture windows appear for a few seconds each.
param([ValidateSet(1, 2)][int]$Part = 1, [string]$Only = "", [string]$OutDir = "", [int]$From = 1, [int]$To = 0, [int]$Cols = 150, [int]$Rows = 40)

$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
if (-not $OutDir) { $OutDir = Join-Path $root "screenshots" }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$port = ((Get-Content .env | Where-Object { $_ -match '^HOST_PORT=' }) -split '=', 2)[1]
# Demo voter password: read from a local file (ignored by Git), passed only through an environment variable.
$env:DEMO_PW = ((Get-Content scripts\demo-credentials.local.txt)[1] -split 'password:')[1].Trim()
$idsFile = Join-Path $root "evidence\12_container_ids.txt"
$inspect = 'docker inspect polling-app-mongo-1 polling-app-app-1 polling-app-nginx-1 --format "{{.Name}}  id={{.Id}}  started={{.State.StartedAt}}"'

$part1 = @(
  @{ File = '01_project_structure.png'; Rows = 46;
     Cmd = @('Get-ChildItem -Recurse -File app,nginx,mongo,scripts | Where-Object { $_.FullName -notmatch ''node_modules|local\.txt'' } | ForEach-Object { $_.FullName.Substring((Get-Location).Path.Length + 1) }',
             'Get-ChildItem -File -Force | Where-Object { $_.Name -ne ''.env'' } | Select-Object -ExpandProperty Name') },
  @{ File = '02_build_success.png'; Cmd = @('docker compose build 2>&1 | Select-String ''CACHED|Built|naming to''') },
  @{ File = '03_image_sizes.png';
     Cmd = @('docker images --filter "reference=polling-*" --format "table {{.Repository}}:{{.Tag}}\t{{.Size}}"',
             'docker images --filter "reference=node" --filter "reference=mongo" --filter "reference=nginx" --format "table {{.Repository}}:{{.Tag}}\t{{.Size}}"') },
  @{ File = '04_compose_ps_healthy.png'; Cmd = @('docker compose ps --format "table {{.Service}}\t{{.Status}}\t{{.Ports}}"') },
  @{ File = '05_nonroot_and_mongo_version.png';
     Cmd = @('docker compose exec -T app id', 'docker compose exec -T app node --version', 'docker compose exec -T mongo sh -c "mongod --version | head -1"') },
  @{ File = '06_networks.png';
     Cmd = @('docker network inspect polling-app_frontend polling-app_backend --format "{{.Name}}  internal={{.Internal}}  members: {{range .Containers}}{{.Name}} {{end}}"') },
  @{ File = '07_mongo_not_exposed.png';
     Cmd = @('docker ps --filter "label=com.docker.compose.project=polling-app" --format "table {{.Names}}\t{{.Ports}}"',
             'docker compose exec -T nginx sh -c "getent hosts mongo && echo mongo: RESOLVED || echo mongo: NOT RESOLVED"',
             'docker compose exec -T nginx sh -c "getent hosts app && echo app: RESOLVED || echo app: NOT RESOLVED"',
             'Test-NetConnection localhost -Port 27017 -InformationLevel Quiet -WarningAction SilentlyContinue') },
  @{ File = '18_second_vote_and_admin_blocked.png';
     Cmd = @('powershell -NoProfile -ExecutionPolicy Bypass -File scripts\demo-security.ps1 -Username priya -Password $env:DEMO_PW') },
  @{ File = '19_password_hash.png';
     Cmd = @('Get-Content scripts\show-users.js | docker compose exec -T mongo sh -c ''mongosh --quiet -u "$APP_DB_USER" -p "$APP_DB_PASSWORD" --authenticationDatabase "$APP_DB_NAME" "$APP_DB_NAME" --file /dev/stdin''') },
  @{ File = '20_unit_tests.png'; Cmd = @('npm test --prefix app -- --test-reporter=spec') },
  @{ File = '21_before_redeploy.png'; Log = 'BEFORE redeploy (v1.0)';
     Cmd = @('curl.exe -s http://localhost:__PORT__/api/version', $inspect) },
  @{ File = '22_redeploy_command.png'; WaitHealthy = $true;
     Cmd = @('(Get-Content app\version.js) -replace ''"v1.0"'',''"v2.0"'' | Set-Content app\version.js',
             'Get-Content app\version.js | Select-Object -Last 2',
             'docker compose up -d --build --no-deps app') },
  @{ File = '23_after_redeploy.png'; Log = 'AFTER redeploy (v2.0)';
     Cmd = @('curl.exe -s http://localhost:__PORT__/api/version', $inspect, 'docker compose ps --format "table {{.Service}}\t{{.Status}}\t{{.Ports}}"') }
)
$part2 = @(
  @{ File = '25_down_and_up.png';
     Cmd = @('docker compose down', 'docker volume ls --filter name=polling-app', 'docker compose up -d --wait', 'docker compose ps --format "table {{.Service}}\t{{.Status}}\t{{.Ports}}"') },
  @{ File = '27_volume_mount.png';
     Cmd = @('docker inspect polling-app-mongo-1 --format "{{range .Mounts}}{{.Name}} -> {{.Destination}}{{println}}{{end}}"') }
)

# ---- safety: the stack must be in the state this part expects ----
$label = (Select-String -Path app\version.js -Pattern 'module.exports\s*=\s*"(v[\d.]+)"').Matches[0].Groups[1].Value
$running = ((curl.exe -s "http://localhost:$port/api/version" | ConvertFrom-Json).version)
$want = if ($Part -eq 1) { 'v1.0' } else { 'v2.0' }
if (-not $Only -and ($label -ne $want -or $running -ne $want)) {
  Write-Host "STOP: part $Part expects version $want, but app\version.js says $label and the running app says $running." -ForegroundColor Red
  exit 1
}
$steps = if ($Part -eq 1) { $part1 } else { $part2 }
if ($Only) { $steps = @(($part1 + $part2) | Where-Object { $_.File -like "$Only*" }) }
if ($From -gt 1) { $steps = @($steps | Select-Object -Skip ($From - 1)) }
if ($To -gt 0) { $steps = @($steps | Select-Object -First ($To - $From + 1)) }
if (-not $steps) { Write-Host "No step matches '$Only'." -ForegroundColor Red; exit 1 }

$specDir = Join-Path $env:TEMP "capture-specs"; New-Item -ItemType Directory -Force $specDir | Out-Null
$worker = Join-Path $PSScriptRoot "capture-step.ps1"
$i = 0
foreach ($s in $steps) {
  $i++
  $specPath = Join-Path $specDir ("spec-{0}.json" -f $i); $resultPath = Join-Path $specDir ("result-{0}.json" -f $i)
  Remove-Item $resultPath -ErrorAction SilentlyContinue
  @{ file = $s.File; cmds = @($s.Cmd | ForEach-Object { $_.Replace('__PORT__', $port) }); cols = $Cols; rows = $(if ($s.Rows) { $s.Rows } else { $Rows }); root = $root; outDir = $OutDir; result = $resultPath } |
    ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $specPath -Encoding UTF8
  Write-Host ("[{0}/{1}] {2} ..." -f $i, $steps.Count, $s.File) -NoNewline
  $p = Start-Process conhost.exe -ArgumentList @("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$worker`"", "-SpecPath", "`"$specPath`"") -PassThru
  if (-not $p.WaitForExit(600000)) { $p.Kill(); Write-Host " TIMEOUT" -ForegroundColor Red; exit 1 }
  if (-not (Test-Path $resultPath)) { Write-Host " FAILED (no result written)" -ForegroundColor Red; exit 1 }
  $r = Get-Content $resultPath -Raw | ConvertFrom-Json
  if (-not $r.ok) { Write-Host " FAILED: $($r.message)" -ForegroundColor Red; exit 1 }
  Write-Host (" ok -> " + ($r.images -join ", ")) -ForegroundColor Green
  if ($s.WaitHealthy) {
    # make sure the re-created app is healthy before the next step is photographed
    $ok = $false
    for ($k = 0; $k -lt 45; $k++) {
      $hs = (docker inspect polling-app-app-1 --format "{{.State.Health.Status}}") 2>$null
      if ($hs -eq 'healthy' -and ((curl.exe -s -o NUL -w "%{http_code}" "http://localhost:$port/health") -eq '200')) { $ok = $true; break }
      Start-Sleep -Seconds 2
    }
    if (-not $ok) { Write-Host "STOP: the app did not become healthy within 90 s." -ForegroundColor Red; exit 1 }
  }
  if ($s.Log) {
    $out = (Invoke-Expression $inspect | Out-String).TrimEnd()
    Add-Content $idsFile ("`n=== {0}  ({1}) ===`n{2}" -f $s.Log, (Get-Date -Format 's'), $out) -Encoding utf8
  }
  Start-Sleep -Milliseconds 500
}
Write-Host "Part $Part finished: all steps captured." -ForegroundColor Green
