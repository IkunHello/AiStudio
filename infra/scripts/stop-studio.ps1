<#
.SYNOPSIS
    Kun AI Studio v3 — Windows 一键停止与显存清理脚本
#>

[CmdletBinding()]
param(
    [int]$Port = 8420,
    [switch]$StopDocker,
    [switch]$DisableTailscaleServe
)

$ErrorActionPreference = "SilentlyContinue"
$RepoRoot  = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$DockerDir = Join-Path $RepoRoot "infra\docker"

Write-Host "[Kun AI Studio] 正在执行安全停止..." -ForegroundColor Cyan

# Try calling Emergency Stop before killing server so Ollama/ComfyUI release VRAM
try {
    Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$Port/api/v1/emergency-stop" -TimeoutSec 3 | Out-Null
    Write-Host "  [OK] 已触发 Emergency Stop 清空本地显存驻留" -ForegroundColor Green
} catch {
    Write-Host "  [INFO] BFF 未运行或已停止" -ForegroundColor DarkGray
}

# Stop uvicorn bound to Port
$conns = Get-NetTCPConnection -LocalPort $Port -State Listen
foreach ($c in $conns) {
    if ($c.OwningProcess -gt 0) {
        Stop-Process -Id $c.OwningProcess -Force
        Write-Host "  [OK] 已结束端口 $Port 进程 (PID $($c.OwningProcess))" -ForegroundColor Green
    }
}

if ($StopDocker -and (Get-Command docker -ErrorAction SilentlyContinue)) {
    Push-Location $DockerDir
    try {
        docker compose down
        Write-Host "  [OK] 已停止 LiteLLM Docker 容器" -ForegroundColor Green
    } finally {
        Pop-Location
    }
}

if ($DisableTailscaleServe -and (Get-Command tailscale -ErrorAction SilentlyContinue)) {
    tailscale serve --https=443 off
    Write-Host "  [OK] 已关闭 Tailscale Serve HTTPS 映射" -ForegroundColor Green
}

Write-Host "[Kun AI Studio] 停止完成。" -ForegroundColor Cyan
