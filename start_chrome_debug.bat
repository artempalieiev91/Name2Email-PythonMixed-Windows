@echo off
REM Той самий профіль, що й у name2email.py (chrome_debug_profile).
REM Зазвичай скрипт сам запускає Chrome; цей файл — лише для ручного запуску.

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
    echo Chrome не знайдено у стандартних шляхах.
    pause
    exit /b 1
)

set "PROFILE=%~dp0chrome_debug_profile"
echo Профіль: %PROFILE%
start "" "%CHROME%" --remote-debugging-port=9222 --user-data-dir="%PROFILE%" --no-first-run --no-default-browser-check
exit /b 0
