@echo off
setlocal
cd /d "%~dp0"

where git >nul 2>&1 || (echo Git is not installed. Install it from https://git-scm.com/download/win & goto fail)
if not exist index.html (echo index.html not found. Keep push.bat inside the project folder. & goto fail)

if not exist .git git init || goto fail
git symbolic-ref HEAD refs/heads/main || goto fail

git remote get-url origin >nul 2>&1
if not errorlevel 1 goto have_remote
set "REPO="
set /p "REPO=Paste your GitHub repo URL: "
if not defined REPO (echo No URL entered. & goto fail)
git remote add origin "%REPO%" || goto fail
:have_remote

git config user.name >nul 2>&1
if not errorlevel 1 goto have_name
set /p "GNAME=Your name for commits: "
git config user.name "%GNAME%" || goto fail
:have_name

git config user.email >nul 2>&1
if not errorlevel 1 goto have_email
set /p "GMAIL=Your GitHub email: "
git config user.email "%GMAIL%" || goto fail
:have_email

echo Checking GitHub...
git fetch origin || goto fail
git rev-parse --verify -q origin/main >nul 2>&1
if not errorlevel 1 git reset -q --mixed origin/main || goto fail

rem Adds new and changed files only. Files missing locally are not deleted on GitHub.
git add --ignore-removal . || goto fail
git diff --cached --quiet
if not errorlevel 1 (echo Nothing new to push. & goto end)

git status --short --untracked-files=no
set "OK="
set /p "OK=Push these changes? (y/n): "
if /i not "%OK%"=="y" (echo Cancelled. & goto end)

git commit -m "Update %date% %time%" || goto fail
git push -u origin main || goto fail
echo.
echo Done. Vercel will redeploy automatically if the repo is connected.
goto end

:fail
echo.
echo Push failed. Take a screenshot of this window.
:end
pause
