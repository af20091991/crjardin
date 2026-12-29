# Installe « PP - Compteur temps Claude » : envoi automatique au démarrage de Windows.
# Usage (PowerShell, dans ce dossier) : powershell -ExecutionPolicy Bypass -File .\installer-demarrage-windows.ps1
# Désinstallation : ajouter -Desinstaller

param([switch]$Desinstaller)

$nom = 'PP - Compteur temps Claude'
$dossierDemarrage = [Environment]::GetFolderPath('Startup')
$raccourci = Join-Path $dossierDemarrage "$nom.lnk"

if ($Desinstaller) {
    if (Test-Path $raccourci) { Remove-Item $raccourci; Write-Host "Supprimé : $nom" } else { Write-Host 'Rien à supprimer.' }
    exit 0
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Error 'Node.js introuvable. Installez Node.js (version LTS) puis relancez.'; exit 1 }

$script = Join-Path $PSScriptRoot 'pp-claude-time.mjs'
if (-not (Test-Path $script)) { Write-Error "Script introuvable : $script"; exit 1 }

$secret = Read-Host 'Clé DEV_TIME_SECRET (saisie masquée non affichée ici)' -AsSecureString
$clair = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret))
[Environment]::SetEnvironmentVariable('DEV_TIME_SECRET', $clair, 'User')

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($raccourci)
$sc.TargetPath = $node
$sc.Arguments = "`"$script`" --loop"
$sc.WorkingDirectory = $PSScriptRoot
$sc.WindowStyle = 7
$sc.Description = 'Envoie à Pilot Pro le temps Claude Code mesuré sur ce PC (De la graine au jardin)'
$sc.Save()

Write-Host "Installé : « $nom » apparaîtra dans le Gestionnaire des tâches > Démarrage."
Write-Host 'Premier envoi au prochain démarrage de Windows, ou lancez le raccourci maintenant.'
