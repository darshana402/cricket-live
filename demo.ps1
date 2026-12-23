# Signs up, makes the account an admin, bowls 6 balls and shows the score.
$ErrorActionPreference = 'Stop'
$api = 'http://localhost:4000/api'
$body = '{"email":"me@example.com","password":"secret123","name":"Me"}'

try { $null = Invoke-RestMethod "$api/health" }
catch { Write-Host 'The server is not running. Start it first: npm --prefix server run dev'; return }

try { $null = Invoke-RestMethod "$api/auth/signup" -Method Post -ContentType application/json -Body $body }
catch { if ($_.Exception.Response.StatusCode.value__ -ne 409) { throw } }  # 409 = already signed up

npm.cmd --prefix "$PSScriptRoot\server" run --silent make-admin -- me@example.com
$login = Invoke-RestMethod "$api/auth/login" -Method Post -ContentType application/json -Body $body
$h = @{ Authorization = "Bearer $($login.token)" }

$id = (Invoke-RestMethod "$api/matches" -Headers $h).matches[0].id
1..6 | ForEach-Object { (Invoke-RestMethod "$api/matches/$id/simulate" -Method Post -Headers $h).ball } |
  Format-Table seq, over, ball, batter, bowler, runsBat, extraType, wicket | Out-Host
(Invoke-RestMethod "$api/matches" -Headers $h).matches[0].score | Format-Table | Out-Host
