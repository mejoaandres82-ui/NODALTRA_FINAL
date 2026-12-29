[CmdletBinding()]
param(
    [string]$Repository = "mejoaandres82-ui/NODALTRA_FINAL",
    [string]$EnvironmentName = "staging"
)

$ErrorActionPreference = "Stop"
$ProjectRef = "xsiwxnjrfnnlujgfctsn"
$CloudflareAccountId = "3c070791c83beccd83e0a5cdaa05902e"
$SupabasePublishableKey = "sb_publishable_Q0j1qLQfRafI3qQQ1obNhw_oSS1YnR3"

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
    # Send the exact secret bytes through STDIN; never place values in process arguments.
    $ghPath = (Get-Command gh -ErrorAction Stop).Source
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $ghPath
    $startInfo.Arguments = "secret set $Name --app actions --env $EnvironmentName --repo $Repository"
    $startInfo.UseShellExecute = $false
    $startInfo.RedirectStandardInput = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo
    try {
        if (-not $process.Start()) {
            throw "No se pudo iniciar GitHub CLI."
        }
        $process.StandardInput.Write($Value)
        $process.StandardInput.Close()
        $stdout = $process.StandardOutput.ReadToEnd()
        $stderr = $process.StandardError.ReadToEnd()
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) {
            throw "GitHub no pudo guardar el secreto '$Name'. Comprueba que tienes permisos Admin sobre el entorno. $stderr"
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
        Where-Object { $_ -match '^# public key: (age1[0-9a-z]+)$' } |
        Select-Object -First 1

    $publicMatch = [regex]::Match([string]$publicLine, '^# public key: (age1[0-9a-z]+)

    # Keep the private identity outside the repository and restrict its Windows ACL.
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $directoryAcl = "*" + $sid + ":(OI)(CI)F"
    $fileAcl = "*" + $sid + ":F"
    & icacls.exe $identityDirectory /inheritance:r /grant:r $directoryAcl | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudo restringir el acceso a la carpeta de la identidad age." }
    & icacls.exe $identityPath /inheritance:r /grant:r $fileAcl | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudo restringir el acceso a la identidad age." }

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

# Create the environment only when it does not exist; preserve existing protection rules.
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
Write-Warning "Conserva una copia segura de la identidad privada age. No la subas al repositorio ni a GitHub."

Write-Host ""
Write-Host "Crea un token Cloudflare limitado a esta cuenta con permisos:"
Write-Host "  - Workers Scripts Write"
Write-Host "  - Hyperdrive Write"
Write-Host "No uses Global API Key ni el token de producción de otra cuenta."

$cloudflareSecure = Read-Host "Cloudflare API Token (entrada oculta)" -AsSecureString
$databaseSecure = Read-Host "URI PostgreSQL de Supabase Session Pooler para nodaltra-staging (entrada oculta)" -AsSecureString
$cloudflareToken = ConvertFrom-SecurePrompt -Value $cloudflareSecure
$databaseUri = ConvertFrom-SecurePrompt -Value $databaseSecure

try {
    if ([string]::IsNullOrWhiteSpace($cloudflareToken)) {
        throw "El Cloudflare API Token no puede estar vacío."
    }

    try { $parsed = [Uri]$databaseUri }
    catch { throw "La URI de PostgreSQL no es válida. No se guardó ningún secreto." }

    $userinfo = $parsed.UserInfo -split ":", 2
    $dbUser = if ($userinfo.Count -gt 0) { [Uri]::UnescapeDataString($userinfo[0]) } else { "" }
    $dbPassword = if ($userinfo.Count -gt 1) { $userinfo[1] } else { "" }
    $sslmodeMatch = [regex]::Match($parsed.Query, "(?:^|[?&])sslmode=([^&]+)", [Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $sslmode = if ($sslmodeMatch.Success) { [Uri]::UnescapeDataString($sslmodeMatch.Groups[1].Value).ToLowerInvariant() } else { "" }

    if ($parsed.Scheme -notin @("postgres", "postgresql") -or
        -not $parsed.DnsSafeHost.ToLowerInvariant().EndsWith(".pooler.supabase.com") -or
        $dbUser -ne "postgres.$ProjectRef" -or
        [string]::IsNullOrEmpty($dbPassword) -or
        $parsed.Port -ne 5432 -or
        $parsed.AbsolutePath -ne "/postgres" -or
        $sslmode -notin @("require", "verify-ca", "verify-full")) {
        throw "La URI debe ser el Session Pooler del proyecto staging, usuario postgres.$ProjectRef, puerto 5432, base postgres y sslmode=require/verify-ca/verify-full. No se guardó ningún secreto."
    }

    Write-Host "Guardando secretos de entorno staging..."
    Set-GitHubSecretFromMemory -Name "CLOUDFLARE_API_TOKEN" -Value $cloudflareToken
    Set-GitHubSecretFromMemory -Name "SUPABASE_PUBLISHABLE_KEY" -Value $SupabasePublishableKey
    Set-GitHubSecretFromMemory -Name "SUPABASE_STAGING_MIGRATION_DATABASE_URL" -Value $databaseUri

    Write-Host "Guardando variables no sensibles..."
    Set-GitHubEnvironmentVariable -Name "CLOUDFLARE_ACCOUNT_ID" -Value $CloudflareAccountId
    Set-GitHubEnvironmentVariable -Name "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT" -Value $age.Recipient

    $secretNames = @(& gh secret list --app actions --env $EnvironmentName --repo $Repository --json name --jq ".[].name")
    if ($LASTEXITCODE -ne 0) { throw "No se pudo verificar el inventario de secretos." }
    $variableNames = @(& gh variable list --env $EnvironmentName --repo $Repository --json name --jq ".[].name")
    if ($LASTEXITCODE -ne 0) { throw "No se pudo verificar el inventario de variables." }

    $requiredSecrets = @("CLOUDFLARE_API_TOKEN", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_STAGING_MIGRATION_DATABASE_URL")
    $requiredVariables = @("CLOUDFLARE_ACCOUNT_ID", "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT")
    $missingSecrets = @($requiredSecrets | Where-Object { $_ -notin $secretNames })
    $missingVariables = @($requiredVariables | Where-Object { $_ -notin $variableNames })
    if ($missingSecrets.Count -or $missingVariables.Count) {
        throw "La verificación final detectó nombres faltantes. Revisa permisos del entorno staging."
    }

    Write-Host ""
    Write-Host "Configuración GitHub Environment '$EnvironmentName': COMPLETA" -ForegroundColor Green
    Write-Host "Secretos verificados por nombre: $($requiredSecrets -join ', ')"
    Write-Host "Variables verificadas por nombre: $($requiredVariables -join ', ')"
    Write-Host "No se inició el despliegue ni se ejecutaron migraciones."
    Write-Host "El deploy requiere posteriormente un commit deliberado con [deploy-staging] en una ruta monitorizada."
}
finally {
    $cloudflareToken = $null
    $databaseUri = $null
    $cloudflareSecure = $null
    $databaseSecure = $null
    [GC]::Collect()
}
)
    if (-not $publicMatch.Success) {
        throw "La identidad age existente no contiene un recipient válido. No se sobrescribió."
    }

    $recipient = $publicMatch.Groups[1].Value

    # Keep the private identity outside the repository and restrict its Windows ACL.
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $directoryAcl = "*" + $sid + ":(OI)(CI)F"
    $fileAcl = "*" + $sid + ":F"
    & icacls.exe $identityDirectory /inheritance:r /grant:r $directoryAcl | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudo restringir el acceso a la carpeta de la identidad age." }
    & icacls.exe $identityPath /inheritance:r /grant:r $fileAcl | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudo restringir el acceso a la identidad age." }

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

# Create the environment only when it does not exist; preserve existing protection rules.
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
Write-Warning "Conserva una copia segura de la identidad privada age. No la subas al repositorio ni a GitHub."

Write-Host ""
Write-Host "Crea un token Cloudflare limitado a esta cuenta con permisos:"
Write-Host "  - Workers Scripts Write"
Write-Host "  - Hyperdrive Write"
Write-Host "No uses Global API Key ni el token de producción de otra cuenta."

$cloudflareSecure = Read-Host "Cloudflare API Token (entrada oculta)" -AsSecureString
$databaseSecure = Read-Host "URI PostgreSQL de Supabase Session Pooler para nodaltra-staging (entrada oculta)" -AsSecureString
$cloudflareToken = ConvertFrom-SecurePrompt -Value $cloudflareSecure
$databaseUri = ConvertFrom-SecurePrompt -Value $databaseSecure

try {
    if ([string]::IsNullOrWhiteSpace($cloudflareToken)) {
        throw "El Cloudflare API Token no puede estar vacío."
    }

    try { $parsed = [Uri]$databaseUri }
    catch { throw "La URI de PostgreSQL no es válida. No se guardó ningún secreto." }

    $userinfo = $parsed.UserInfo -split ":", 2
    $dbUser = if ($userinfo.Count -gt 0) { [Uri]::UnescapeDataString($userinfo[0]) } else { "" }
    $dbPassword = if ($userinfo.Count -gt 1) { $userinfo[1] } else { "" }
    $sslmodeMatch = [regex]::Match($parsed.Query, "(?:^|[?&])sslmode=([^&]+)", [Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $sslmode = if ($sslmodeMatch.Success) { [Uri]::UnescapeDataString($sslmodeMatch.Groups[1].Value).ToLowerInvariant() } else { "" }

    if ($parsed.Scheme -notin @("postgres", "postgresql") -or
        -not $parsed.DnsSafeHost.ToLowerInvariant().EndsWith(".pooler.supabase.com") -or
        $dbUser -ne "postgres.$ProjectRef" -or
        [string]::IsNullOrEmpty($dbPassword) -or
        $parsed.Port -ne 5432 -or
        $parsed.AbsolutePath -ne "/postgres" -or
        $sslmode -notin @("require", "verify-ca", "verify-full")) {
        throw "La URI debe ser el Session Pooler del proyecto staging, usuario postgres.$ProjectRef, puerto 5432, base postgres y sslmode=require/verify-ca/verify-full. No se guardó ningún secreto."
    }

    Write-Host "Guardando secretos de entorno staging..."
    Set-GitHubSecretFromMemory -Name "CLOUDFLARE_API_TOKEN" -Value $cloudflareToken
    Set-GitHubSecretFromMemory -Name "SUPABASE_PUBLISHABLE_KEY" -Value $SupabasePublishableKey
    Set-GitHubSecretFromMemory -Name "SUPABASE_STAGING_MIGRATION_DATABASE_URL" -Value $databaseUri

    Write-Host "Guardando variables no sensibles..."
    Set-GitHubEnvironmentVariable -Name "CLOUDFLARE_ACCOUNT_ID" -Value $CloudflareAccountId
    Set-GitHubEnvironmentVariable -Name "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT" -Value $age.Recipient

    $secretNames = @(& gh secret list --app actions --env $EnvironmentName --repo $Repository --json name --jq ".[].name")
    if ($LASTEXITCODE -ne 0) { throw "No se pudo verificar el inventario de secretos." }
    $variableNames = @(& gh variable list --env $EnvironmentName --repo $Repository --json name --jq ".[].name")
    if ($LASTEXITCODE -ne 0) { throw "No se pudo verificar el inventario de variables." }

    $requiredSecrets = @("CLOUDFLARE_API_TOKEN", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_STAGING_MIGRATION_DATABASE_URL")
    $requiredVariables = @("CLOUDFLARE_ACCOUNT_ID", "NODALTRA_STAGING_BACKUP_AGE_RECIPIENT")
    $missingSecrets = @($requiredSecrets | Where-Object { $_ -notin $secretNames })
    $missingVariables = @($requiredVariables | Where-Object { $_ -notin $variableNames })
    if ($missingSecrets.Count -or $missingVariables.Count) {
        throw "La verificación final detectó nombres faltantes. Revisa permisos del entorno staging."
    }

    Write-Host ""
    Write-Host "Configuración GitHub Environment '$EnvironmentName': COMPLETA" -ForegroundColor Green
    Write-Host "Secretos verificados por nombre: $($requiredSecrets -join ', ')"
    Write-Host "Variables verificadas por nombre: $($requiredVariables -join ', ')"
    Write-Host "No se inició el despliegue ni se ejecutaron migraciones."
    Write-Host "El deploy requiere posteriormente un commit deliberado con [deploy-staging] en una ruta monitorizada."
}
finally {
    $cloudflareToken = $null
    $databaseUri = $null
    $cloudflareSecure = $null
    $databaseSecure = $null
    [GC]::Collect()
}
