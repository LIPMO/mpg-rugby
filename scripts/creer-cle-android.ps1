# Crée ta clé d'importation Android (« upload key ») pour publier Mon Brémus sur le Google Play Store.
# Dans PowerShell, à la racine du projet :   powershell -ExecutionPolicy Bypass -File scripts\creer-cle-android.ps1
# Besoin de Java (keytool). Le plus simple :   winget install EclipseAdoptium.Temurin.17.JDK
# ⚠️ GARDE PRÉCIEUSEMENT le fichier .keystore et son mot de passe. Ne le mets JAMAIS dans Git.
$ErrorActionPreference = 'Stop'
$OutDir = 'cle-android'
$Alias = 'upload'
$Keystore = Join-Path $OutDir 'mon-bremus-upload.keystore'

$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytool) {
  $candidates = @(
    "$env:ProgramFiles\Android\Android Studio\jbr\bin\keytool.exe",
    (Get-ChildItem "$env:ProgramFiles\Eclipse Adoptium\*\bin\keytool.exe" -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
  ) | Where-Object { $_ -and (Test-Path $_) }
  if (-not $candidates) { Write-Host "❌ keytool introuvable. Installe Java : winget install EclipseAdoptium.Temurin.17.JDK" -ForegroundColor Red; exit 1 }
  $keytool = $candidates[0]
} else { $keytool = $keytool.Source }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
if (Test-Path $Keystore) { Write-Host "❌ $Keystore existe déjà : ne recrée pas ta clé !" -ForegroundColor Red; exit 1 }

$p1 = Read-Host 'Mot de passe de la clé (8 caractères min., note-le bien !)' -AsSecureString
$p2 = Read-Host 'Confirme' -AsSecureString
$pass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))
$pass2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p2))
if ($pass -ne $pass2) { Write-Host '❌ Les mots de passe ne correspondent pas.' -ForegroundColor Red; exit 1 }
if ($pass.Length -lt 8) { Write-Host '❌ 8 caractères minimum.' -ForegroundColor Red; exit 1 }

& $keytool -genkeypair -v -storetype PKCS12 -keyalg RSA -keysize 4096 -validity 10000 `
  -alias $Alias -dname 'CN=Mon Bremus, O=Mon Bremus, C=FR' -keystore $Keystore -storepass $pass -keypass $pass
if ($LASTEXITCODE -ne 0) { exit 1 }

$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path $Keystore)))
Set-Content -Path "$Keystore.base64.txt" -Value $b64 -NoNewline
Set-Clipboard -Value $b64

Write-Host "`n✅ Clé créée : $Keystore" -ForegroundColor Green
Write-Host @"

Le contenu base64 est déjà copié dans ton presse-papiers. Ajoute ces 4 secrets sur GitHub :
  Dépôt → Settings → Secrets and variables → Actions → « New repository secret »

  ANDROID_KEYSTORE_BASE64   = Ctrl+V (ou le contenu de $Keystore.base64.txt)
  ANDROID_KEYSTORE_PASSWORD = ton mot de passe
  ANDROID_KEY_ALIAS         = $Alias
  ANDROID_KEY_PASSWORD      = ton mot de passe (le même)

Puis relance le workflow « APK Android » : la Release contiendra aussi mon-bremus-<version>.aab.
"@
