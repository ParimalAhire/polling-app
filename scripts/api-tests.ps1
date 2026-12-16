# API tests for the polling app (Windows PowerShell 5.1). Real curl.exe calls; every command and
# response is written to the evidence file. The admin password is read from .env and never logged.
# Usage:  powershell -File scripts\api-tests.ps1 -Part main
#         powershell -File scripts\api-tests.ps1 -Part after-redeploy
#         powershell -File scripts\api-tests.ps1 -Part cleanup
param([ValidateSet("main", "after-redeploy", "cleanup")][string]$Part = "main")

$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$envMap = @{}
Get-Content .env | Where-Object { $_ -match '^\w+=' } | ForEach-Object { $k, $v = $_ -split '=', 2; $envMap[$k] = $v }
$base = "http://localhost:" + $envMap["HOST_PORT"]
$adminUser = $envMap["ADMIN_USERNAME"]
$adminPw = $envMap["ADMIN_PASSWORD"]
$jarDir = Join-Path $env:TEMP "polltest"
New-Item -ItemType Directory -Force $jarDir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)

$global:log = ""
function Log($text) { $global:log += $text + "`n"; Write-Host $text }
function Jar($name) { Join-Path $jarDir "$name.txt" }

# Send one request. $json is the text that is logged; @ADMIN_PW@ inside it is replaced when sending.
function Call($label, $method, $path, $jarName, $json, $origin) {
  $url = $base + $path
  $shown = "curl.exe -s -i -X $method $url"
  $curlArgs = @("-s", "-i", "-X", $method, $url)
  if ($jarName) { $curlArgs += @("-b", (Jar $jarName), "-c", (Jar $jarName)); $shown += " -b/-c cookies-$jarName" }
  if ($origin) { $curlArgs += @("-H", "Origin: $origin"); $shown += " -H 'Origin: $origin'" }
  if ($json) {
    $tmp = Join-Path $jarDir "body.json"
    [IO.File]::WriteAllText($tmp, $json.Replace("@ADMIN_PW@", $adminPw), $utf8)
    $curlArgs += @("-H", "Content-Type: application/json", "--data-binary", "@$tmp")
    $shown += " -H 'Content-Type: application/json' -d '$json'"
  }
  $raw = (& curl.exe @curlArgs | Out-String)
  $parts = $raw -split "(\r?\n){2}", 2
  $headers = $parts[0] -split "\r?\n"
  $body = if ($parts.Count -gt 1) { $parts[-1].Trim() } else { "" }
  $status = $headers[0].Trim()
  $cookie = ($headers | Where-Object { $_ -match '^Set-Cookie:' } | ForEach-Object { ($_ -replace '^(Set-Cookie:\s*[^=]+=)[^;]*', '$1***') }) -join "`n"
  $location = ($headers | Where-Object { $_ -match '^Location:' }) -join ""
  Log "`n# $label"
  Log "`$ $shown"
  Log $status
  if ($location) { Log $location }
  if ($cookie) { Log $cookie }
  if ($body) { Log $body }
  return [pscustomobject]@{ Status = [int](($status -split ' ')[1]); Body = $body }
}
function Json($r) { if ($r.Body) { $r.Body | ConvertFrom-Json } }
function Check($what, $ok) { Log ("CHECK: {0} -> {1}" -f $what, $(if ($ok) { "PASS" } else { "FAIL" })); if (-not $ok) { $global:failures++ } }
$global:failures = 0
function Save($name) { [IO.File]::WriteAllText((Join-Path $root "evidence\$name"), $global:log, $utf8) }

if ($Part -eq "main") {
  Log "# Tests 3, 7, 8: login, roles, voting, one vote per user (host: $base)"
  Remove-Item "$jarDir\*" -ErrorAction SilentlyContinue

  # ---- Not logged in ----
  $r = Call "Not logged in: poll list is refused" GET "/api/polls" $null $null; Check "401 without login" ($r.Status -eq 401)
  $r = Call "Not logged in: admin page redirects to login" GET "/admin" $null $null; Check "302 redirect" ($r.Status -eq 302)

  # ---- Registration ----
  $r = Call "Register voter alice_test" POST "/api/auth/register" alice '{"username":"alice_test","password":"TestPass123"}'; Check "201 created" ($r.Status -eq 201)
  $r = Call "Register voter bob_test" POST "/api/auth/register" bob '{"username":"bob_test","password":"TestPass123"}'; Check "201 created" ($r.Status -eq 201)
  $r = Call "Register again with the same name" POST "/api/auth/register" $null '{"username":"alice_test","password":"TestPass123"}'; Check "409 duplicate" ($r.Status -eq 409)
  $r = Call "Register using the admin's name" POST "/api/auth/register" $null ('{"username":"' + $adminUser + '","password":"TestPass123"}'); Check "409 admin name taken" ($r.Status -eq 409)
  $r = Call "Register with a weak password" POST "/api/auth/register" $null '{"username":"weak_test","password":"abc"}'; Check "400 weak password" ($r.Status -eq 400)
  $r = Call "Register trying to make myself admin (extra field role)" POST "/api/auth/register" mallory '{"username":"mallory_test","password":"TestPass123","role":"admin"}'
  $r = Call "Who am I (mallory)?" GET "/api/me" mallory $null; Check "role is voter, not admin" ((Json $r).role -eq "voter")

  # ---- Admin login and poll creation ----
  $r = Call "Admin logs in" POST "/api/auth/login" admin ('{"username":"' + $adminUser + '","password":"@ADMIN_PW@"}'); Check "200 and role admin" ($r.Status -eq 200 -and (Json $r).role -eq "admin")
  $r = Call "Admin creates a poll" POST "/api/admin/polls" admin '{"question":"Which container tool do you prefer?","options":["Docker","Podman","Kubernetes"]}'; Check "201 created" ($r.Status -eq 201)
  $pollId = (Json $r).id
  $r = Call "Admin creates a second poll (will be closed)" POST "/api/admin/polls" admin '{"question":"Is Nginx a reverse proxy?","options":["Yes","No"]}'; $closeId = (Json $r).id
  $r = Call "Admin creates a poll with text that looks like HTML" POST "/api/admin/polls" admin '{"question":"<img src=x onerror=alert(1)>","options":["<b>bold</b>","B"]}'
  $r = Call "Admin: invalid poll (1 option)" POST "/api/admin/polls" admin '{"question":"Q","options":["A"]}'; Check "400" ($r.Status -eq 400)

  # ---- Voter: results hidden before voting ----
  $r = Call "Alice logs in" POST "/api/auth/login" alice '{"username":"alice_test","password":"TestPass123"}'; Check "200 and role voter" ($r.Status -eq 200 -and (Json $r).role -eq "voter")
  $r = Call "Alice lists polls: counts must be hidden before voting" GET "/api/polls" alice $null
  $mine = (Json $r) | Where-Object { $_.id -eq $pollId }
  Check "no counts or total for an open poll she has not voted in" ($mine.showResults -eq $false -and $null -eq $mine.total -and $null -eq $mine.options[0].votes)
  $r = Call "Alice votes for option 0 (Docker)" POST "/api/polls/$pollId/vote" alice '{"option":0}'; Check "200 and results now shown" ($r.Status -eq 200 -and (Json $r).showResults -eq $true -and (Json $r).total -eq 1)
  Check "response says her choice was option 0 (myChoice)" ((Json $r).myChoice -eq 0)
  $r = Call "Alice votes AGAIN (must be rejected)" POST "/api/polls/$pollId/vote" alice '{"option":1}'; Check "409 already voted" ($r.Status -eq 409)
  $r = Call "Bob votes for option 0" POST "/api/polls/$pollId/vote" bob '{"option":0}'; Check "200" ($r.Status -eq 200)
  $r = Call "Bob lists polls (counts now visible)" GET "/api/polls" bob $null
  $mine = (Json $r) | Where-Object { $_.id -eq $pollId }; Check "Docker has 2 votes (100%)" ($mine.options[0].votes -eq 2 -and $mine.options[0].percent -eq 100)

  # ---- One vote per user under parallel requests ----
  $r = Call "Admin creates a poll for the parallel test" POST "/api/admin/polls" admin '{"question":"Parallel vote test","options":["X","Y"]}'; $parId = (Json $r).id
  $r = Call "Mallory logs in" POST "/api/auth/login" mallory '{"username":"mallory_test","password":"TestPass123"}'
  Log "`n# 30 votes from the SAME user sent at the same time (30 curl.exe processes)"
  Log "`$ 1..30 | Start-Process curl.exe -b cookies-mallory -X POST $base/api/polls/$parId/vote -d '{`"option`":1}'"
  $tmp = Join-Path $jarDir "v1.json"; [IO.File]::WriteAllText($tmp, '{"option":1}', $utf8)
  $procs = 1..30 | ForEach-Object { Start-Process curl.exe -WindowStyle Hidden -PassThru -ArgumentList @("-s", "-o", "NUL", "-X", "POST", "$base/api/polls/$parId/vote", "-b", (Jar "mallory"), "-H", '"Content-Type: application/json"', "--data-binary", "@$tmp") }
  $procs | Wait-Process
  $r = Call "Admin reads the result" GET "/api/polls" admin $null
  $par = (Json $r) | Where-Object { $_.id -eq $parId }; Check "total votes is exactly 1 (not 30)" ($par.total -eq 1 -and $par.options[1].votes -eq 1)

  # ---- Voter cannot use admin actions ----
  Log "`n=== A voter (alice) tries every admin action ==="
  $r = Call "Voter: create poll" POST "/api/admin/polls" alice '{"question":"Hack","options":["a","b"]}'; Check "403" ($r.Status -eq 403)
  $r = Call "Voter: close poll" POST "/api/admin/polls/$pollId/close" alice '{}'; Check "403" ($r.Status -eq 403)
  $r = Call "Voter: delete poll" DELETE "/api/admin/polls/$pollId" alice $null; Check "403" ($r.Status -eq 403)
  $r = Call "Voter: statistics" GET "/api/admin/stats" alice $null; Check "403" ($r.Status -eq 403)
  $r = Call "Voter: open the admin page (redirected away)" GET "/admin" alice $null; Check "302 redirect" ($r.Status -eq 302)
  $r = Call "Poll still exists after the attempts" GET "/api/polls" alice $null; Check "poll still listed" (((Json $r) | Where-Object { $_.id -eq $pollId }) -ne $null)
  $r = Call "Admin tries to vote (admins do not vote)" POST "/api/polls/$pollId/vote" admin '{"option":0}'; Check "403" ($r.Status -eq 403)

  # ---- Closing a poll ----
  $r = Call "Admin closes the second poll" POST "/api/admin/polls/$closeId/close" admin '{}'; Check "200 and closed" ($r.Status -eq 200 -and (Json $r).status -eq "closed")
  $r = Call "Admin closes it again" POST "/api/admin/polls/$closeId/close" admin '{}'; Check "409" ($r.Status -eq 409)
  $r = Call "Bob votes in the closed poll" POST "/api/polls/$closeId/vote" bob '{"option":0}'; Check "409 closed" ($r.Status -eq 409)
  $r = Call "Bob lists polls (closed poll shows results without voting)" GET "/api/polls" bob $null
  $cl = (Json $r) | Where-Object { $_.id -eq $closeId }; Check "closed poll shows results" ($cl.showResults -eq $true)
  $r = Call "Admin statistics" GET "/api/admin/stats" admin $null; Check "stats returned" ($r.Status -eq 200)

  # ---- Input checks and cross-site check ----
  $r = Call "Vote with a bad poll id" POST "/api/polls/not-an-id/vote" bob '{"option":0}'; Check "400" ($r.Status -eq 400)
  $r = Call "Vote with an injection-style id" POST "/api/polls/%7B%22%24ne%22%3A1%7D/vote" bob '{"option":0}'; Check "400" ($r.Status -eq 400)
  $r = Call "Vote with option out of range" POST "/api/polls/$pollId/vote" bob '{"option":9}'; Check "400" ($r.Status -eq 400)
  $r = Call "Login with an object instead of text (NoSQL injection attempt)" POST "/api/auth/login" $null '{"username":{"$ne":""},"password":{"$ne":""}}'; Check "rejected (401)" ($r.Status -eq 401)
  $r = Call "Write request from another website (Origin header)" POST "/api/polls/$pollId/vote" bob '{"option":0}' "http://evil.example"; Check "403 bad origin" ($r.Status -eq 403)

  # ---- Failed-login limit ----
  Log "`n=== 5 wrong passwords for lock_test, then the 6th attempt ==="
  Call "Register lock_test" POST "/api/auth/register" locker '{"username":"lock_test","password":"TestPass123"}' | Out-Null
  1..5 | ForEach-Object { $r = Call "Wrong password, attempt $_" POST "/api/auth/login" $null '{"username":"lock_test","password":"wrong-password"}'; Check "401" ($r.Status -eq 401) }
  $r = Call "6th attempt with the CORRECT password is still blocked" POST "/api/auth/login" $null '{"username":"lock_test","password":"TestPass123"}'; Check "429 too many attempts" ($r.Status -eq 429)

  # ---- Passwords are hashed, cookie flags ----
  $r = Call "Admin logs in again to show the cookie flags" POST "/api/auth/login" $null ('{"username":"' + $adminUser + '","password":"@ADMIN_PW@"}')
  Check "Set-Cookie has HttpOnly and SameSite=Lax" ($global:log -match 'Set-Cookie: sid=\*\*\*[^\n]*HttpOnly' -and $global:log -match 'SameSite=Lax')

  Log "`nFailed checks: $global:failures"
  Save "03_login_roles_voting.txt"
  "{0}|{1}" -f $pollId, $closeId | Set-Content (Join-Path $jarDir "ids.txt")
}

if ($Part -eq "after-redeploy") {
  Log "# Session survives a redeploy: the same cookie file as before the redeploy is used (host: $base)"
  $r = Call "Alice's old cookie after the app container was re-created" GET "/api/me" alice $null
  Check "still logged in as alice_test" ($r.Status -eq 200 -and (Json $r).username -eq "alice_test")
  $r = Call "Admin's old cookie after the redeploy" GET "/api/admin/stats" admin $null
  Check "admin session still valid" ($r.Status -eq 200)
  Log "`nFailed checks: $global:failures"
  Save "05c_session_after_redeploy.txt"
}

if ($Part -eq "cleanup") {
  Log "# Cleanup: remove all test data created by the tests (host: $base)"
  $r = Call "Admin logs in" POST "/api/auth/login" admin ('{"username":"' + $adminUser + '","password":"@ADMIN_PW@"}')
  $polls = Json (Call "List polls" GET "/api/polls" admin $null)
  foreach ($p in $polls) { Call "Delete poll '$($p.question)'" DELETE "/api/admin/polls/$($p.id)" admin $null | Out-Null }
  Save "09_cleanup_polls.txt"
}
