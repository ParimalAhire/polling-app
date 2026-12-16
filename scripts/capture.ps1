# Terminal screenshots helper (Windows PowerShell 5.1).
# For each step: clears the screen, prints the file name, shows the command, runs it for real,
# then waits for Enter so you can press Win+Shift+S, drag over the window and save the image
# in the screenshots folder under the file name shown.
#
# Run from any folder:   powershell -ExecutionPolicy Bypass -File scripts\capture.ps1
# Resume at a step:      powershell -ExecutionPolicy Bypass -File scripts\capture.ps1 -Start 9
#
# It never prints .env or any password. It never runs "down -v" or removes volumes.
param([int]$Start = 1)

$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$port = ((Get-Content .env | Where-Object { $_ -match '^HOST_PORT=' }) -split '=', 2)[1]
# Demo voter password comes from a local file and is only passed through an environment variable.
$env:DEMO_PW = ((Get-Content scripts\demo-credentials.local.txt)[1] -split 'password:')[1].Trim()

$steps = @(
  @{ File = '01_project_structure.png'; Q = 'Q1, Q2'; Proves = 'One folder and Dockerfile per service, plus the Compose file';
     Cmd = @('Get-ChildItem -Recurse -File app,nginx,mongo,scripts | Where-Object { $_.FullName -notmatch ''node_modules|local\.txt'' } | ForEach-Object { $_.FullName.Substring((Get-Location).Path.Length + 1) }',
             'Get-ChildItem -File -Force | Where-Object { $_.Name -ne ''.env'' } | Select-Object -ExpandProperty Name') },
  @{ File = '02_build_success.png'; Q = 'Q1'; Proves = 'All three images build from their own Dockerfiles';
     Cmd = @('docker compose build') },
  @{ File = '03_image_sizes.png'; Q = 'Q1'; Proves = 'Size of the three images we built, and the official base images they start from';
     Cmd = @('docker images --filter "reference=polling-*" --format "table {{.Repository}}:{{.Tag}}\t{{.Size}}"',
             'docker images --filter "reference=node" --filter "reference=mongo" --filter "reference=nginx" --format "table {{.Repository}}:{{.Tag}}\t{{.Size}}"') },
  @{ File = '04_compose_ps_healthy.png'; Q = 'Q2'; Proves = 'All three services are healthy; only Nginx publishes a port';
     Cmd = @('docker compose ps') },
  @{ File = '05_nonroot_and_mongo_version.png'; Q = 'Q1'; Proves = 'App runs as non-root user; MongoDB is 8.0.30 or newer';
     Cmd = @('docker compose exec app id', 'docker compose exec app node --version', 'docker compose exec mongo mongod --version | Select-Object -First 1') },
  @{ File = '06_networks.png'; Q = 'Q2'; Proves = 'frontend has nginx+app; backend has app+mongo and is internal';
     Cmd = @('docker network inspect polling-app_frontend polling-app_backend --format "{{.Name}}  internal={{.Internal}}  members: {{range .Containers}}{{.Name}} {{end}}"') },
  @{ File = '07_mongo_not_exposed.png'; Q = 'Q2'; Proves = 'MongoDB publishes no port and Nginx cannot find the name mongo';
     Cmd = @('docker ps --filter "label=com.docker.compose.project=polling-app" --format "table {{.Names}}\t{{.Ports}}"',
             'docker compose exec nginx sh -c "getent hosts mongo && echo mongo: RESOLVED || echo mongo: NOT RESOLVED"',
             'docker compose exec nginx sh -c "getent hosts app && echo app: RESOLVED || echo app: NOT RESOLVED"',
             'Test-NetConnection localhost -Port 27017 -InformationLevel Quiet') },
  @{ File = '20_second_vote_and_admin_blocked.png'; Q = 'Q1 (app security)'; Proves = 'A second vote is rejected (409) and a voter cannot use admin actions (403)';
     Cmd = @('powershell -NoProfile -ExecutionPolicy Bypass -File scripts\demo-security.ps1 -Username priya -Password $env:DEMO_PW') },
  @{ File = '21_password_hash.png'; Q = 'Q1 (app security)'; Proves = 'Passwords are stored as bcrypt hashes (only the first characters are shown)';
     Cmd = @('Get-Content scripts\show-users.js | docker compose exec -T mongo sh -c ''mongosh --quiet -u "$APP_DB_USER" -p "$APP_DB_PASSWORD" --authenticationDatabase "$APP_DB_NAME" "$APP_DB_NAME" --file /dev/stdin''') },
  @{ File = '22_unit_tests.png'; Q = 'Q1 (quality)'; Proves = 'Automated unit tests pass';
     Cmd = @('npm test --prefix app') },
  @{ File = '23_before_redeploy.png'; Q = 'Q3'; Proves = 'BEFORE: version v1.0; note the MongoDB container ID and start time';
     Cmd = @('curl.exe -s http://localhost:__PORT__/api/version',
             'docker inspect polling-app-mongo-1 polling-app-app-1 polling-app-nginx-1 --format "{{.Name}}  id={{.Id}}  started={{.State.StartedAt}}"') },
  @{ File = '24_redeploy_command.png'; Q = 'Q3'; Proves = 'Only the app container is rebuilt and re-created; MongoDB is not touched';
     Cmd = @('(Get-Content app\version.js) -replace ''"v1.0"'',''"v2.0"'' | Set-Content app\version.js',
             'Get-Content app\version.js | Select-Object -Last 1',
             'docker compose up -d --build --no-deps app') },
  @{ File = '25_after_redeploy.png'; Q = 'Q3'; Proves = 'AFTER: app ID changed and version is v2.0; MongoDB ID and start time are the same';
     Cmd = @('curl.exe -s http://localhost:__PORT__/api/version',
             'docker inspect polling-app-mongo-1 polling-app-app-1 polling-app-nginx-1 --format "{{.Name}}  id={{.Id}}  started={{.State.StartedAt}}"',
             'docker compose ps') },
  @{ File = '27_down_and_up.png'; Q = 'Q4'; Proves = 'Containers are removed by down, the volume stays, and up -d --wait brings everything back healthy';
     Cmd = @('docker compose down', 'docker volume ls --filter name=polling-app', 'docker compose up -d --wait', 'docker compose ps') },
  @{ File = '29_volume_mount.png'; Q = 'Q4'; Proves = 'The named volume polling-app_mongo_data is mounted on /data/db';
     Cmd = @('docker inspect polling-app-mongo-1 --format "{{range .Mounts}}{{.Name}} -> {{.Destination}}{{println}}{{end}}"') }
)

$total = $steps.Count
for ($i = $Start - 1; $i -lt $total; $i++) {
  $s = $steps[$i]
  Clear-Host
  Write-Host ("[Step {0} of {1}]  Save as:  screenshots\{2}" -f ($i + 1), $total, $s.File) -ForegroundColor Yellow
  Write-Host ("Answers: {0}   |   Proves: {1}" -f $s.Q, $s.Proves) -ForegroundColor Cyan
  Write-Host ("-" * 100)
  foreach ($c in $s.Cmd) {
    $line = $c.Replace('__PORT__', $port)
    Write-Host "PS> $line" -ForegroundColor Green
    Invoke-Expression $line
  }
  Write-Host ("-" * 100)
  Read-Host "Now press Win+Shift+S, capture this window, save it as shown above. Then press Enter for the next step" | Out-Null
}
Clear-Host
Write-Host "All terminal steps done. Tell Claude so the remaining browser screenshots (26 and 28) can be taken." -ForegroundColor Yellow
