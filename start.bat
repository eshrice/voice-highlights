@echo off
cd /d "%~dp0"
npm start
echo.
echo Бот остановился (код %errorlevel%). Нажми любую клавишу, чтобы закрыть окно.
pause >nul
