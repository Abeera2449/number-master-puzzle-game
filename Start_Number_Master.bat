@echo off
title Number Master 50 Levels V2
cd /d "%~dp0"
start "Number Master 50 V2 Server" cmd /k "py -m http.server 5050 --bind 127.0.0.1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5050/index.html?v=50v2"
