# Demo for the report: a voter votes twice and tries admin actions. Windows PowerShell 5.1.
# Usage (use a throw-away demo voter account, because the password is typed on screen):
#   powershell -File scripts\demo-security.ps1 -Username voter1 -Password Demo12345
param([Parameter(Mandatory = $true)][string]$Username, [Parameter(Mandatory = $true)][string]$Password)

$root = Split-Path $PSScriptRoot -Parent
$port = ((Get-Content (Join-Path $root ".env") | Where-Object { $_ -match '^HOST_PORT=' }) -split '=', 2)[1]
$base = "http://localhost:$port"
$jar = Join-Path $env:TEMP "demo-voter-cookies.txt"
Remove-Item $jar -ErrorAction SilentlyContinue
$utf8 = New-Object System.Text.UTF8Encoding($false)
$body = Join-Path $env:TEMP "demo-body.json"

function Send($title, $method, $path, $json, $shown) {
  $curlArgs = @("-s", "-w", "`nHTTP status: %{http_code}", "-X", $method, "$base$path", "-b", $jar, "-c", $jar)
  if ($json) {
    [IO.File]::WriteAllText($body, $json, $utf8)
    $curlArgs += @("-H", "Content-Type: application/json", "--data-binary", "@$body")
  }
  Write-Host ""
  Write-Host "== $title" -ForegroundColor Cyan
  if (-not $shown) { $shown = $json }
  Write-Host "   $method $path  $shown"
  & curl.exe @curlArgs
  Write-Host ""
}

Send "1. Log in as the voter" POST "/api/auth/login" ('{"username":"' + $Username + '","password":"' + $Password + '"}') ('{"username":"' + $Username + '","password":"********"}')
$polls = (& curl.exe -s -b $jar "$base/api/polls") | ConvertFrom-Json
$open = @($polls | ForEach-Object { $_ } | Where-Object { $_.status -eq "open" })
if ($open.Count -eq 0) { Write-Host "No open poll. Ask the admin to create one first." -ForegroundColor Yellow; exit 1 }
$id = $open[0].id
Write-Host "Using poll: $($open[0].question)"

Send "2. Vote (first time: 200 OK, or 409 if this voter already voted)" POST "/api/polls/$id/vote" '{"option":0}'
Send "3. Vote AGAIN in the same poll (must be rejected: 409)" POST "/api/polls/$id/vote" '{"option":1}'
Send "4. Voter tries to CREATE a poll (must be rejected: 403)" POST "/api/admin/polls" '{"question":"Hack","options":["a","b"]}'
Send "5. Voter tries to CLOSE the poll (must be rejected: 403)" POST "/api/admin/polls/$id/close" '{}'
Send "6. Voter tries to DELETE the poll (must be rejected: 403)" DELETE "/api/admin/polls/$id" $null
Send "7. Voter asks for admin statistics (must be rejected: 403)" GET "/api/admin/stats" $null
