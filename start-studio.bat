@echo off
chcp 65001 >nul
title Kun AI Studio v3 Launcher
echo Starting Kun AI Studio v3...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0infra\scripts\start-studio.ps1" %*
pause
