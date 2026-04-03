@echo off
echo === CLOSING all Chrome processes...
taskkill /F /IM chrome.exe >nul 2>&1

echo === STARTING Chrome with Profile 9 inside clean user-data-dir...
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" ^
--remote-debugging-port=9222 ^
--remote-allow-origins=* ^
--user-data-dir="C:\TempChromeWithProfile9" ^
--profile-directory="Profile 9" ^
"https://mail.google.com"

echo.
echo ✅ Chrome is running with Profile 9 in isolated container!
echo.
pause
