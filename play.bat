@echo off
rem Starts Emberwild on this computer only, then opens it in the browser. Runs Node directly, limited to the game files.
cd /d "%~dp0"
where node >nul 2>nul || (echo Emberwild needs Node.js 22.13 or newer: https://nodejs.org & pause & exit /b 1)
netstat -ano | findstr /r /c:":5177 .*LISTENING" >nul && (echo Port 5177 is already in use. If Emberwild is running, open http://localhost:5177 & pause & exit /b 1)
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:5177"
rem Node 25 and newer also block networking under --permission, so allow it there. Older versions do not know the flag.
set "NET="
node --permission --allow-net -e 0 >nul 2>nul && set "NET=--allow-net"
node --permission %NET% --allow-fs-read=./game --allow-fs-read=./serve.mjs --allow-fs-read=./package.json serve.mjs
pause
