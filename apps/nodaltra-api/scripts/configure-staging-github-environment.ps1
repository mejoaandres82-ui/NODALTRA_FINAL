[CmdletBinding()]
param(
    [string]$Repository = "mejoaandres82-ui/NODALTRA_FINAL",
    [string]$EnvironmentName = "staging"
)

$ErrorActionPreference = "Stop"
$ProjectRef = "xsiwxnjrfnnlujgfctsn"
$CloudflareAccountId = "3c070791c83beccd83e0a5cdaa05902e"
function Assert-Command {
    param([Parameter(Mandatory)][string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Falta '$Name'. Instálalo y vuelve a ejecutar el script."
    }
}

function ConvertFrom-SecurePrompt {
    param([Parameter(Mandatory)][System.Security.SecureString]$Value)
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

function Set-GitHubSecretFromMemory {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Value
    )

    # Pass secret material through STDIN, never through process arguments.
    $ghPath = (Get-Command gh -ErrorAction Stop).Source
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $ghPath
    $startInfo.Arguments = "secret set $Name --app actions --env $EnvironmentName --repo $Repository"
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardInput = $true
    $startInfo.RedirectStandardError = $true

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo
    try {
        if (-not $process.Start()) {
            throw "No se pudo iniciar GitHub CLI."
        }

        $process.StandardInput.Write($Value)
        $process.StandardInput.Close()
        $stderr = $process.StandardError.ReadToEnd()
        $process.WaitForExit()

        if ($process.ExitCode -ne 0) {
            throw "GitHub no pudo guardar el secreto '$Name'. Comprueba permisos Admin del entorno. $stderr"
        }
    }
    finally {
        $process.Dispose()
    }
}

function Set-GitHubEnvironmentVariable {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Value
    )

    & gh variable set $Name --env $EnvironmentName --repo $Repository --body $Value
    if ($LASTEXITCODE -ne 0) {
        throw "GitHub no pudo guardar la variable '$Name'."
    }
}

function Get-AgeRecipient {
    Assert-Command -Name "age-keygen"

    if (-not $env:LOCALAPPDATA) {
        throw "No se encontró LOCALAPPDATA. Ejecuta este script desde Windows."
    }

    $identityDirectory = Join-Path $env:LOCALAPPDATA "NODALTRA\age"
    $identityPath = Join-Path $identityDirectory "nodaltra-staging-identity.txt"
    New-Item -ItemType Directory -Path $identityDirectory -Force | Out-Null

    if (-not (Test-Path -LiteralPath $identityPath)) {
        & age-keygen -o $identityPath | Out-Null
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $identityPath)) {
            throw "No se pudo generar la identidad age local."
        }
    }

    $publicLine = Get-Content -LiteralPath $identityPath |
        Where-Object { $_ -match '^# public key: age1[0-9a-z]+$' } |
        Select-Object -First 1

    $publicMatch = [regex]::Match([string]$publicLine, '^# public key: (age1[0-9a-z]+)$')
    if (-not $publicMatch.Success) {
        throw "La identidad age existente no contiene un recipient válido. No se sobrescribió."
    }

    $recipient = $publicMatch.Groups[1].Value

    # Restrict the identity directory and private key to the current Windows user.
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $directoryAcl = "*" + $sid + ":(OI)(CI)F"
    $fileAcl = "*" + $sid + ":F"

    & icacls.exe $identityDirectory /inheritance:r /grant:r $directoryAcl | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo restringir el acceso a la carpeta de la identidad age."
    }

    & icacls.exe $identityPath /inheritance:r /grant:r $fileAcl | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo restringir el acceso a la identidad age."
    }

    return [PSCustomObject]@{
        Recipient = $recipient
        IdentityPath = $identityPath
    }
}

Assert-Command -Name "gh"
Assert-Command -Name "age-keygen"

Write-Host "Validando GitHub CLI y repositorio..."
& gh auth status
if ($LASTEXITCODE -ne 0) {
    throw "Autentícate con GitHub CLI: gh auth login"
}

$resolvedRepository = & gh repo view $Repository --json nameWithOwner --jq ".nameWithOwner"
if ($LASTEXITCODE -ne 0 -or $resolvedRepository.Trim() -ne $Repository) {
    throw "GitHub CLI no puede acceder al repositorio $Repository."
}

# Create the environment only if it does not exist; preserve existing protection rules.
$environmentPath = "repos/$Repository/environments/$EnvironmentName"
$null = & gh api $environmentPath --jq ".name" 2>$null
if ($LASTEXITCODE -ne 0) {
    "{}" | & gh api --method PUT $environmentPath --input - | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo crear el entorno GitHub '$EnvironmentName'. Necesitas permisos Admin del repositorio."
    }
}

$age = Get-AgeRecipient
Write-Host "Identidad privada age: $($age.IdentityPath)"
Write-Host "Recipient público age: $($age.Recipient)"
Write-Warning "Respalda la identidad privada age en un lugar seguro. No la subas al repositorio ni a GitHub."

Write-Host ""
Write-Host "El token Cloudflare debe limitarse a la cuenta staging verificada y tener:"
Write-Host "  - Workers Scripts Write"
Write-Host "  - Hyperdrive Write"
Write-Host "No uses Global API Key."

$cloudflareSecure = Read-Host "Cloudflare API Token (entrada oculta)" -AsSecureString
$supabaseKeySecure = Read-Host "Supabase Publishable Key sb_publishable_ (entrada oculta)" -AsSecureString
$databaseSecure = Read-Host "URI PostgreSQL Session Pooler para nodaltra-staging (entrada oculta)" -AsSecureString
$cloudflareToken = ConvertFrom-SecurePrompt -Value $cloudflareSecure
$supabasePublishableKey = ConvertFrom-SecurePrompt -Value $supabaseKeySecure
$databaseUri = ConvertFrom-SecurePrompt -Value $databaseSecure

try {
    if ([string]::IsNullOrWhiteSpace($cloudflareToken)) {
        throw "El Cloudflare API Token no puede estar vacío."
    }
    if ($supabasePublishableKey -notlike "sb_publishable_*") {
        throw "La clave de Supabase debe ser una Publishable Key con prefijo sb_publishable_."
    }

    try {
        $parsed = [Uri]$databaseUri
    }
    catch {
        throw "La URI de PostgreSQL no es válida. No se guardó ningún secreto."
    }

    $userinfo = $parsed.UserInfo -split ":", 2
    $dbUser = if ($userinfo.Count -gt 0) { [Uri]::UnescapeDataString($userinfo[0]) } else { "" }
    $dbPassword = if ($userinfo.Count -gt 1) { $userinfo[1] } else { "" }

    $sslmodeMatch = [regex]::Match(
        $parsed.Query,
        "(?:^|[?&])sslmode=([^&]+)",
        [Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $sslmode = if ($sslmodeMatch.Success) {
        [Uri]::UnescapeDataString($sslmodeMatch.Groups[1].Value).ToLowerInvariant()
    }
    else {
        ""
    }

    if ($parsed.Scheme -notin @("postgres", "postgresql") -or
        -not $parsed.DnsSafeHost.ToLowerInvariant().EndsWith(".pooler.supabase.com") -or
        $dbUser -ne "postgres.$ProjectRef" -or
        [string]::IsNullOrEmpty($dbPassword) -or
        $parsed.Port -ne 5432 -or
        $parsed.AbsolutePath -ne "/postgres" -or
        $sslmode -notin @("require", "verify-ca", "verify-full")) {
        throw "La URI debe usar el Session Pooler de nodaltra-staging, usuario postgres.$ProjectRef, puerto 5432, base postgres y TLS. No se guardó ningún secreto."
    }

    Write-Host "Guardando secretos del entorno staging..."
    Set-GitHubSecretFromMemory -Name "CLOUDFLARE_API_TOKEN" -Value $cloudflareToken
    Set-GitHubSecretFromMemory -Name "SUPABASE_PUBLISHABLE_KEY" -Value $supabasePublishableKey
    Set-GitHubSecretFromMemory -Name "SUPABASE_STAGING_MIGRATION_DATABASE_URL" -Value $databaseUri

    Write-Host "Guardando variables no sensibles..."
    Set-GitHubEnvironmentVariable -Name "CLOUDFLARE_ACCOUNT_ID" -Value $CloudflareAccountId
    Set-GitHubEnvironmentVariable -Name "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT" -Value $age.Recipient

    $secretNames = @(
        & gh secret list --app actions --env $EnvironmentName --repo $Repository --json name --jq ".[].name"
    )
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo verificar el inventario de secretos."
    }

    $variableNames = @(
        & gh variable list --env $EnvironmentName --repo $Repository --json name --jq ".[].name"
    )
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo verificar el inventario de variables."
    }

    $requiredSecrets = @(
        "CLOUDFLARE_API_TOKEN",
        "SUPABASE_PUBLISHABLE_KEY",
        "SUPABASE_STAGING_MIGRATION_DATABASE_URL"
    )
    $requiredVariables = @(
        "CLOUDFLARE_ACCOUNT_ID",
        "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT"
    )

    $missingSecrets = @($requiredSecrets | Where-Object { $_ -notin $secretNames })
    $missingVariables = @($requiredVariables | Where-Object { $_ -notin $variableNames })

    if ($missingSecrets.Count -or $missingVariables.Count) {
        throw "La verificación final detectó nombres faltantes. Revisa permisos del entorno staging."
    }

    Write-Host ""
    Write-Host "Configuración GitHub Environment '$EnvironmentName': COMPLETA" -ForegroundColor Green
    Write-Host "Secretos verificados por nombre: $($requiredSecrets -join ', ')"
    Write-Host "Variables verificadas por nombre: $($requiredVariables -join ', ')"
    Write-Host "No se inició despliegue ni se ejecutaron migraciones."
    Write-Host "El deploy requiere después un commit deliberado con [deploy-staging] en una ruta monitorizada."
}
finally {
    $cloudflareToken = $null
    $supabasePublishableKey = $null
    $databaseUri = $null
    $cloudflareSecure = $null
    $databaseSecure = $null
    $supabaseKeySecure = $null
    [GC]::Collect()
}
