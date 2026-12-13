#requires -Version 7.3
param(
    [Parameter(Mandatory)][string] $ProfileName,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]{12}$')][string] $ProjectId
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$env:AWS_PROFILE = $ProfileName
$env:AWS_REGION = 'us-east-2'
$env:AWS_PAGER = ''
Set-Location (Split-Path $PSScriptRoot)
$identity = aws sts get-caller-identity --profile $ProfileName --output json | ConvertFrom-Json
if ($identity.Account -ne $ProjectId -or $ProfileName -eq 'workshop') {
    throw 'La sesión no pertenece al proyecto personal indicado.'
}

node --check app/public/game.js
node --test app/test/game.test.js
$build = Join-Path $PWD '.build'
New-Item -Path $build -ItemType Directory -Force | Out-Null
$zip = Join-Path $build 'corre-piura.zip'
# Solo el servidor, los recursos públicos y las dependencias de producción.
tar.exe -a -cf $zip -C app server.js leaderboard.js package.json public node_modules
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
$key = "releases/$hash.zip"
foreach ($template in @('artifacts','game')) {
    aws cloudformation validate-template --template-body "file://infra/$template.yml" --output json | Out-Null
}
aws cloudformation deploy --stack-name corre-piura-artifacts --template-file infra/artifacts.yml --no-fail-on-empty-changeset --tags App=CorrePiura
$bucket = aws cloudformation describe-stacks --stack-name corre-piura-artifacts --query 'Stacks[0].Outputs[0].OutputValue' --output text
if ($bucket -notmatch '^corre-piura-artifacts-artifacts-[a-z0-9]+$') { throw 'Destino de despliegue inesperado.' }
aws s3api put-object --bucket $bucket --key $key --body $zip --expected-bucket-owner $ProjectId --server-side-encryption AES256 --query ETag --output text
aws cloudformation deploy --stack-name corre-piura --template-file infra/game.yml --capabilities CAPABILITY_IAM --parameter-overrides "Bucket=$bucket" "ObjectKey=$key" --no-fail-on-empty-changeset --tags App=CorrePiura
aws cloudformation describe-stacks --stack-name corre-piura --query 'Stacks[0].Outputs' --output json
