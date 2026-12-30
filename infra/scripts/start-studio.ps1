<#
.SYNOPSIS
    Kun AI Studio v3 — Windows 11 一键启动脚本 (RTX 4070 Ti 12GB + 64GB RAM)
.DESCRIPTION
    自动完成：
      1. 校验 Python / Node 环境，初始化 apps/server/.env 与 Python .venv
      2. 自动检测 NVIDIA 显卡并按需安装 nvidia-ml-py + edge-tts 扩展
      3. 若 apps/web/dist 不存在（或指定 -RebuildWeb），自动构建前端 + PWA 产物
      4. （可选）启动 WSL2 Docker LiteLLM Proxy (-WithDocker)
      5. （可选）以 --lowvram --listen 127.0.0.1 拉起本机 ComfyUI (-ComfyUiDir)
      6. （可选）开启 Tailscale HTTPS Serve (-WithTailscale) 或 Cloudflare Quick Tunnel (-WithTunnel)
      7. 启动 FastAPI BFF (同源托管 Web + PWA + /ws/live + Resource Guard) 并打开浏览器
.EXAMPLE
    .\infra\scripts\start-studio.ps1
.EXAMPLE
    .\infra\scripts\start-studio.ps1 -WithDocker -WithTailscale -RebuildWeb
.EXAMPLE
    .\infra\scripts\start-studio.ps1 -ComfyUiDir "E:\ComfyUI_windows_portable" -WithTunnel
#>

[CmdletBinding()]
param(
    [int]$Port = 8420,
    [switch]$RebuildWeb,
    [switch]$InstallNvidiaExtras,
    [switch]$WithDocker,
    [switch]$WithTailscale,
    [switch]$WithTunnel,
    [string]$ComfyUiDir = "",
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoRoot   = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$WebDir     = Join-Path $RepoRoot "apps\web"
$WebDistDir = Join-Path $WebDir "dist"
$ServerDir  = Join-Path $RepoRoot "apps\server"
$DockerDir  = Join-Path $RepoRoot "infra\docker"
$VenvDir    = Join-Path $ServerDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$VenvPip    = Join-Path $VenvDir "Scripts\pip.exe"
$EnvFile    = Join-Path $ServerDir ".env"
$EnvExample = Join-Path $ServerDir ".env.example"

function Write-Step($msg) {
    Write-Host "`n[Kun AI Studio] $msg" -ForegroundColor Cyan
}

function Write-Ok($msg) {
    Write-Host "  [OK] $msg" -ForegroundColor Green
}

function Write-WarnMsg($msg) {
    Write-Host "  [WARN] $msg" -ForegroundColor Yellow
}

Write-Host "============================================================" -ForegroundColor DarkGray
Write-Host "  Kun AI Studio v3 — Personal AI Agent Workbench Launcher" -ForegroundColor White
Write-Host "  Host Target: Windows 11 + RTX 4070 Ti 12GB + 64GB RAM" -ForegroundColor Gray
Write-Host "============================================================" -ForegroundColor DarkGray

# 1. Check base runtimes
Write-Step "1/6 检查基础运行环境..."
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw "未找到 python，请先安装 Python 3.11+ 并添加到 PATH。"
}
Write-Ok ("Python: " + (python --version))

$hasGpu = $null -ne (Get-Command nvidia-smi -ErrorAction SilentlyContinue)
if ($hasGpu) {
    $gpuInfo = (nvidia-smi --query-gpu=name,memory.total --format=csv,noheader | Select-Object -First 1)
    Write-Ok "检测到 NVIDIA GPU: $gpuInfo"
} else {
    Write-WarnMsg "未检测到 nvidia-smi，将以兼容降级模式启动硬件采集。"
}

# 2. Initialize .env
Write-Step "2/6 检查 FastAPI BFF 配置 (.env)..."
if (-not (Test-Path $EnvFile)) {
    Copy-Item $EnvExample $EnvFile
    Write-Ok "已从 .env.example 生成 apps/server/.env（可稍后填入 KUN_DIFY_API_KEY 等配置）"
} else {
    Write-Ok "已检测到现有 apps/server/.env"
}

# 3. Setup Python venv & dependencies
Write-Step "3/6 准备 FastAPI BFF Python 虚拟环境..."
if (-not (Test-Path $VenvPython)) {
    Write-Host "  正在创建虚拟环境: $VenvDir"
    python -m venv $VenvDir
}
& $VenvPip install -q -r (Join-Path $ServerDir "requirements.txt")
Write-Ok "基础 Python 依赖已就绪"

if ($InstallNvidiaExtras -or $hasGpu) {
    Write-Host "  安装 Windows 显卡遥测与 CPU 语音扩展 (nvidia-ml-py, edge-tts)..."
    & $VenvPip install -q nvidia-ml-py edge-tts
    Write-Ok "已安装 nvidia-ml-py 与 edge-tts"
}

# 4. Build Web + PWA dist if missing or -RebuildWeb
Write-Step "4/6 检查 Web + PWA 前端构建产物..."
if ($RebuildWeb -or (-not (Test-Path (Join-Path $WebDistDir "index.html")))) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Write-WarnMsg "未找到 npm，跳过前端构建（FastAPI 仍将提供 API 与 /ws/live 服务）。"
    } else {
        Push-Location $WebDir
        try {
            if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
                Write-Host "  正在安装前端依赖 (npm install)..."
                npm install
            }
            Write-Host "  正在构建前端生产包 (npm run build)..."
            npm run build
            Write-Ok "Web + PWA 构建完成: apps/web/dist"
        } finally {
            Pop-Location
        }
    }
} else {
    Write-Ok "复用已有前端产物 apps/web/dist（如需重新编译请传 -RebuildWeb）"
}

# 5. Optional OSS stack & remote HTTPS access
Write-Step "5/6 启动可选开源底座与安全远程入口..."

if ($WithDocker) {
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        Push-Location $DockerDir
        try {
            docker compose up -d
            Write-Ok "LiteLLM Proxy 已启动 (127.0.0.1:4000)"
        } finally {
            Pop-Location
        }
    } else {
        Write-WarnMsg "未检测到 docker，跳过 LiteLLM Proxy 启动。"
    }
}

if (Get-Command ollama -ErrorAction SilentlyContinue) {
    $env:OLLAMA_KEEP_ALIVE = "3m"
    Write-Ok "已设置 OLLAMA_KEEP_ALIVE=3m（空闲 3 分钟自动释放 4070 Ti 显存）"
}

if ($ComfyUiDir -and (Test-Path $ComfyUiDir)) {
    $comfyMain = Join-Path $ComfyUiDir "ComfyUI\main.py"
    $comfyPy   = Join-Path $ComfyUiDir "python_embeded\python.exe"
    if ((Test-Path $comfyMain) -and (Test-Path $comfyPy)) {
        Start-Process -FilePath $comfyPy -ArgumentList "`"$comfyMain`" --lowvram --listen 127.0.0.1 --port 8188" -WorkingDirectory $ComfyUiDir
        Write-Ok "已在新窗口启动 ComfyUI (--lowvram, 仅监听 127.0.0.1:8188)"
    } else {
        Write-WarnMsg "在 $ComfyUiDir 未找到 portable ComfyUI 入口，请手动启动 ComfyUI。"
    }
}

if ($WithTailscale) {
    if (Get-Command tailscale -ErrorAction SilentlyContinue) {
        tailscale serve --bg --https=443 "http://127.0.0.1:$Port"
        Write-Ok "已开启 Tailscale Serve HTTPS (手机可直接安装 PWA 与使用语音录入)"
    } else {
        Write-WarnMsg "未检测到 tailscale CLI，跳过 Tailscale Serve。"
    }
}

if ($WithTunnel) {
    if (Get-Command cloudflared -ErrorAction SilentlyContinue) {
        Start-Process -FilePath "cloudflared" -ArgumentList "tunnel --url http://127.0.0.1:$Port"
        Write-Ok "已在新窗口启动 Cloudflare Quick Tunnel（请在弹出窗口查看公网 HTTPS 演示域名）"
    } else {
        Write-WarnMsg "未检测到 cloudflared CLI，跳过 Cloudflare Tunnel。"
    }
}

# 6. Launch FastAPI BFF (serves API + WS + built SPA)
Write-Step "6/6 启动 Kun AI Studio FastAPI BFF (http://127.0.0.1:$Port)..."
Write-Host "  本地控制台: http://127.0.0.1:$Port" -ForegroundColor White
Write-Host "  健康检查:   http://127.0.0.1:$Port/health" -ForegroundColor Gray
Write-Host "  实时遥测:   ws://127.0.0.1:$Port/ws/live" -ForegroundColor Gray
Write-Host "  按 Ctrl+C 停止服务。`n" -ForegroundColor DarkGray

if (-not $NoBrowser) {
    Start-Job -ScriptBlock {
        param($u)
        Start-Sleep -Seconds 2
        Start-Process $u
    } -ArgumentList "http://127.0.0.1:$Port" | Out-Null
}

Push-Location $ServerDir
try {
    & $VenvPython -m uvicorn main:app --host 0.0.0.0 --port $Port
} finally {
    Pop-Location
}
