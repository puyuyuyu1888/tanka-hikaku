# 開発用コマンドの入口。キャッシュや一時ファイルの出力先をすべて tanka-app の中にしてから実行する。
# Node.js は新しくインストールせず、OpenAI Codex に入っているものを使う。
#   .\project.ps1 install          部品の導入
#   .\project.ps1 browser-install  テスト用ブラウザーの導入
#   .\project.ps1 test             単体テスト（Vitest）
#   .\project.ps1 build            dist/ を作る
#   .\project.ps1 e2e              ブラウザーテスト（Playwright。先に build で dist/ を作る）
#   .\project.ps1 preview          dist/ をこのパソコンで表示する（http://127.0.0.1:4174/）
#   .\project.ps1 icons            public/icon.svg から PNG アイコンを作る
#   .\project.ps1 git <引数>       tanka-app の中で Git を使う（-m などは '-m' のように引用符で囲む）
#   .\project.ps1 gh <引数>        GitHub CLI を使う
param(
  [Parameter(Position = 0)][ValidateSet('install', 'browser-install', 'test', 'build', 'e2e', 'preview', 'icons', 'git', 'gh')][string]$Task = 'build',
  [Parameter(Position = 1, ValueFromRemainingArguments = $true)][string[]]$Rest
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$projectRoot = (Get-Location).Path

New-Item -ItemType Directory -Force -Path '.cache/tmp', '.cache/config', '.cache/data', '.cache/state', '.cache/corepack', '.tools' | Out-Null
$env:TEMP = "$projectRoot\.cache\tmp"
$env:TMP = $env:TEMP
$env:XDG_CACHE_HOME = "$projectRoot\.cache"
$env:XDG_DATA_HOME = "$projectRoot\.cache\data"
$env:XDG_STATE_HOME = "$projectRoot\.cache\state"
$env:GH_NO_UPDATE_NOTIFIER = '1'
$env:GH_TELEMETRY = 'false'

# Git と GitHub CLI は、標準の場所にあるログイン情報を使う（XDG_CONFIG_HOME は変えない）。
Remove-Item Env:XDG_CONFIG_HOME -ErrorAction SilentlyContinue
if ($Task -eq 'git') { & "$env:ProgramFiles\Git\cmd\git.exe" -C $projectRoot @Rest; exit $LASTEXITCODE }
if ($Task -eq 'gh') { & "$env:ProgramFiles\GitHub CLI\gh.exe" @Rest; exit $LASTEXITCODE }

$env:XDG_CONFIG_HOME = "$projectRoot\.cache\config"
$env:PNPM_HOME = "$projectRoot\.tools"
$env:COREPACK_HOME = "$projectRoot\.cache\corepack"
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
$env:COREPACK_ENABLE_AUTO_PIN = '0'
$env:npm_config_cache = "$projectRoot\.cache\npm"
$env:npm_config_userconfig = "$projectRoot\.npmrc"
$env:npm_config_prefix = "$projectRoot\.tools"
$env:PLAYWRIGHT_BROWSERS_PATH = "$projectRoot\.cache\browsers"
$env:PLAYWRIGHT_SKIP_BROWSER_GC = '1'

$node = Get-ChildItem "$env:LOCALAPPDATA\OpenAI\Codex\runtimes\cua_node\*\bin\node.exe" -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName
if (-not $node) { throw 'Node.js が見つかりません。' }
$env:Path = (Split-Path $node -Parent) + ';' + $env:Path
$corepack = Join-Path (Split-Path $node -Parent) 'node_modules\corepack\dist\corepack.js'

switch ($Task) {
  'install' { & $node $corepack pnpm install }
  'browser-install' { & $node node_modules/@playwright/test/cli.js install chromium }
  'e2e' { & $node $corepack pnpm run test:e2e @Rest }
  default { & $node $corepack pnpm run $Task }
}
exit $LASTEXITCODE
