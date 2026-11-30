# Gera a cópia estática de exercícios do wger usada pela biblioteca local.
# O catálogo é mantido offline no app; execute este script apenas para atualizá-lo.
$ErrorActionPreference = 'Stop'
$uri = 'https://wger.de/api/v2/exerciseinfo/?limit=100'
$all = @()
while ($uri) {
  $page = Invoke-RestMethod -Uri $uri -TimeoutSec 30
  $all += @($page.results)
  $uri = $page.next
}
$licenseResponse = Invoke-RestMethod -Uri 'https://wger.de/api/v2/license/?limit=100' -TimeoutSec 30
$licenses = @{}
foreach ($license in $licenseResponse.results) { $licenses[[string]$license.id] = $license.url }
$repairEncoding = {
  param([string]$text)
  if (!$text -or ($text.IndexOf([char]0x00C3) -lt 0 -and $text.IndexOf([char]0x00C2) -lt 0 -and $text.IndexOf([char]0x00E2) -lt 0)) { return $text }
  try { return [Text.Encoding]::UTF8.GetString([Text.Encoding]::GetEncoding(28591).GetBytes($text)) } catch { return $text }
}

$equipmentMap = @{
  'Dumbbell' = 'halteres'; 'Cable machine' = 'polia'; 'Barbell' = 'barra-livre'; 'SZ-Bar' = 'barra-livre'
  'Bench' = 'banco'; 'Incline bench' = 'banco-inclinado'; 'Gym mat' = 'colchonete'; 'Pull-up bar' = 'barra'
  'Kettlebell' = 'kettlebell'; 'Resistance band' = 'faixa-elastica-longa'; 'Swiss Ball' = 'bola-suica'
}
$rows = @()
foreach ($exercise in $all) {
  # Portuguese translation (wger language 7) first; English (2) as explicit fallback.
  $translation = $exercise.translations | Where-Object { ($_.language -eq 7 -or $_.language -eq 2) -and $_.name -and $_.description } |
    Sort-Object @{ Expression = { if ($_.language -eq 7) { 0 } else { 1 } } } | Select-Object -First 1
  if (!$translation) { continue }

  $description = [string]$translation.description
  $description = $description -replace '(?i)<br\s*/?>', "`n" -replace '(?i)</p\s*>', "`n" -replace '<[^>]+>', ' '
  $description = & $repairEncoding ([Net.WebUtility]::HtmlDecode($description))
  $description = $description -replace '[\t\r ]+', ' ' -replace ' *\n *', "`n" -replace '\n{3,}', "`n`n"

  $equipment = @()
  foreach ($item in $exercise.equipment) {
    if ($equipmentMap.ContainsKey($item.name)) { $equipment += $equipmentMap[$item.name] }
  }
  $muscleText = ($exercise.muscles | ForEach-Object { $_.name_en }) -join ' '
  $category = if ($exercise.category.name -eq 'Cardio') { 'cardio' }
    elseif ($muscleText -match '(?i)abdominal|oblique') { 'core' }
    elseif ($muscleText -match '(?i)quadriceps|quads|glute|hamstring|calf|calves') { 'pernas' }
    elseif ($muscleText -match '(?i)chest|pector|shoulder|triceps') { 'empurrar' }
    elseif ($muscleText -match '(?i)back|lat|biceps|forearm') { 'puxar' }
    elseif ($exercise.category.name -eq 'Abs') { 'core' }
    elseif ($exercise.category.name -eq 'Back') { 'puxar' }
    elseif ($exercise.category.name -in 'Calves', 'Legs') { 'pernas' }
    elseif ($exercise.category.name -eq 'Shoulders' -or $translation.name -match '(?i)triceps|tríceps') { 'empurrar' }
    elseif ($exercise.category.name -eq 'Arms') { 'puxar' }
    else { 'outros' }
  $video = $null; $videoUrl = $null; $videoAuthor = $null; $videoLicense = $null
  foreach ($item in $exercise.videos) {
    $videoSource = [string]$item.video
    $match = [regex]::Match($videoSource, '(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/))([\w-]{11})')
    if ($match.Success) { $video = $match.Groups[1].Value; break }
    if ($videoSource -match '^https://wger\.de/media/exercise-video/[\w/-]+\.mp4$') { $videoUrl = $videoSource; $videoAuthor = & $repairEncoding ([string]$item.license_author); $videoLicense = $licenses[[string]$item.license]; break }
  }
  $rows += @{
    id = "wger-$($exercise.id)"; name = (& $repairEncoding ([string]$translation.name)); cat = $category; level = 2
    how = $description.Trim(); q = (& $repairEncoding ([string]$translation.name)); equip = @($equipment | Select-Object -Unique)
    video = $video; videoUrl = $videoUrl; videoAuthor = $videoAuthor; videoLicense = $videoLicense
    source = "https://wger.de/api/v2/exerciseinfo/$($exercise.id)/"
    author = (& $repairEncoding ([string]$translation.license_author)); lang = if ($translation.language -eq 7) { 'pt' } else { 'en' }
    license = $licenses[[string]$translation.license]
  }
}
$json = ConvertTo-Json -InputObject @($rows) -Depth 8 -Compress
$output = "/* wger exercise data. Each item retains its source, author, language, and license. */`r`nwindow.WGER_SOURCE = $json;`r`n"
$path = Join-Path (Split-Path $PSScriptRoot -Parent) 'js/data/wger-exercises.js'
[IO.File]::WriteAllText($path, $output, [Text.UTF8Encoding]::new($false))
Write-Output "wger records: $($all.Count); usable translations: $($rows.Count); bytes: $([Text.Encoding]::UTF8.GetByteCount($output))"
