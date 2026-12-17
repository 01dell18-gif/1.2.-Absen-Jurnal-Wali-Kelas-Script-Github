@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================================================
echo   SIGURU - Script Push Otomatis ke Google Apps Script ^& GitHub Pages
echo ============================================================================
echo.

where git >nul 2>nul || (echo [ERROR] Git belum terpasang di PATH Windows.& pause & exit /b 1)
where node >nul 2>nul || (echo [ERROR] Node.js belum terpasang di PATH Windows.& pause & exit /b 1)
where npx >nul 2>nul || (echo [ERROR] Node/npx belum terpasang di PATH Windows.& pause & exit /b 1)

REM ---- Baca konfigurasi aktif saat ini ----
for /f "usebackq delims=" %%A in (`node -e "const fs=require('fs');try{const j=JSON.parse(fs.readFileSync('backend/.clasp.json','utf8'));console.log(j.scriptId||'');}catch(e){}"`) do set "CUR_SCRIPT_ID=%%A"
for /f "usebackq delims=" %%A in (`node -e "const fs=require('fs');try{const c=fs.readFileSync('assets/config.js','utf8');const m=c.match(/DEFAULT_WEB_APP_URL:\s*'([^']*)'/);console.log(m?m[1]:'');}catch(e){}"`) do set "CUR_EXEC_URL=%%A"
for /f "usebackq delims=" %%A in (`git remote get-url origin 2^>nul`) do set "CUR_GIT_URL=%%A"
for /f "usebackq delims=" %%A in (`git rev-parse --abbrev-ref HEAD 2^>nul`) do set "CUR_BRANCH=%%A"
if "%CUR_BRANCH%"=="" set "CUR_BRANCH=main"

set "CUR_DEPLOY_ID="
if not "%CUR_EXEC_URL%"=="" (
  for /f "usebackq delims=" %%A in (`node -e "const m=process.argv[1].match(/\/macros\/s\/([^\/]+)/);console.log(m?m[1]:'');" "%CUR_EXEC_URL%"`) do set "CUR_DEPLOY_ID=%%A"
)

echo Konfigurasi Saat Ini:
echo   - Script ID Apps Script : %CUR_SCRIPT_ID%
echo   - Web App URL (/exec)   : %CUR_EXEC_URL%
echo   - Repositori GitHub     : %CUR_GIT_URL% ^(branch: %CUR_BRANCH%^)
echo.

REM ---- 1. Link / ID Apps Script ----
set "INPUT_GAS="
set /p "INPUT_GAS=1) Masukkan URL Proyek Apps Script / Script ID [Enter = pakai saat ini]: "
if not "!INPUT_GAS!"=="" (
  for /f "usebackq tokens=1,2 delims=|" %%A in (`node -e "
    const raw = process.argv[1].trim();
    let sid = '', did = '';
    const pm = raw.match(/\/projects\/([A-Za-z0-9_-]+)/);
    const em = raw.match(/\/macros\/s\/([A-Za-z0-9_-]+)/);
    if (pm) sid = pm[1];
    else if (em) did = em[1];
    else if (/^[A-Za-z0-9_-]{20,}$/.test(raw)) sid = raw;
    console.log(sid + '|' + did);
  " "!INPUT_GAS!"`) do (
    set "PARSED_SID=%%A"
    set "PARSED_DID=%%B"
  )
  if not "!PARSED_SID!"=="" (
    set "CUR_SCRIPT_ID=!PARSED_SID!"
    node -e "const fs=require('fs');const p='backend/.clasp.json';let j={rootDir:'.'};try{j=JSON.parse(fs.readFileSync(p,'utf8'));}catch(e){}j.scriptId=process.argv[1];if(!j.rootDir)j.rootDir='.';fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');" "!CUR_SCRIPT_ID!"
    echo    [OK] backend/.clasp.json diperbarui dengan Script ID: !CUR_SCRIPT_ID!
  ) else if not "!PARSED_DID!"=="" (
    set "CUR_DEPLOY_ID=!PARSED_DID!"
    set "CUR_EXEC_URL=!INPUT_GAS!"
    node -e "const fs=require('fs');const q=String.fromCharCode(39);let c=fs.readFileSync('assets/config.js','utf8');c=c.replace(/DEFAULT_WEB_APP_URL:\s*'[^']*'/,'DEFAULT_WEB_APP_URL: '+q+process.argv[1]+q);fs.writeFileSync('assets/config.js',c);" "!CUR_EXEC_URL!"
    echo    [OK] Deployment ID /exec diperbarui: !CUR_DEPLOY_ID!
  ) else (
    echo    [PERINGATAN] Format URL/ID Apps Script tidak dikenali, tetap memakai nilai sebelumnya.
  )
)

REM ---- 2. Deployment ID / /exec ----
set "INPUT_DEPLOY="
set /p "INPUT_DEPLOY=2) URL /exec atau Deployment ID untuk re-deploy [Enter = %CUR_DEPLOY_ID%, ketik new untuk deploy baru, - untuk skip]: "
if /I "!INPUT_DEPLOY!"=="-" (
  set "DO_DEPLOY=0"
) else if /I "!INPUT_DEPLOY!"=="skip" (
  set "DO_DEPLOY=0"
) else if /I "!INPUT_DEPLOY!"=="new" (
  set "DO_DEPLOY=1"
  set "CUR_DEPLOY_ID="
) else (
  set "DO_DEPLOY=1"
  if not "!INPUT_DEPLOY!"=="" (
    for /f "usebackq delims=" %%A in (`node -e "const r=process.argv[1].trim();const m=r.match(/\/macros\/s\/([A-Za-z0-9_-]+)/);console.log(m?m[1]:r);" "!INPUT_DEPLOY!"`) do set "CUR_DEPLOY_ID=%%A"
    node -e "const fs=require('fs');const q=String.fromCharCode(39);const r=process.argv[1].trim();if(r.startsWith('http')){let c=fs.readFileSync('assets/config.js','utf8');c=c.replace(/DEFAULT_WEB_APP_URL:\s*'[^']*'/,'DEFAULT_WEB_APP_URL: '+q+r+q);fs.writeFileSync('assets/config.js',c);}" "!INPUT_DEPLOY!"
  )
)

REM ---- 3. URL Repositori GitHub ----
set "INPUT_GIT="
set /p "INPUT_GIT=3) Masukkan URL Repositori GitHub (.git) [Enter = pakai remote saat ini]: "
if not "!INPUT_GIT!"=="" (
  git remote get-url origin >nul 2>nul
  if errorlevel 1 (
    git remote add origin "!INPUT_GIT!"
  ) else (
    git remote set-url origin "!INPUT_GIT!"
  )
  set "CUR_GIT_URL=!INPUT_GIT!"
  echo    [OK] GitHub remote 'origin' diatur ke: !CUR_GIT_URL!
)

REM ---- 4. Pesan Commit ----
set "COMMIT_MSG="
set /p "COMMIT_MSG=4) Pesan commit GitHub [Enter = Update otomatis SIGURU via push-otomatis.cmd]: "
if "!COMMIT_MSG!"=="" set "COMMIT_MSG=Update otomatis SIGURU via push-otomatis.cmd"

echo.
echo ----------------------------------------------------------------------------
echo [TAHAP 1/3] Push kode backend ke Google Apps Script...
echo ----------------------------------------------------------------------------
pushd backend
call npx.cmd --yes @google/clasp push --force
if errorlevel 1 (
  popd
  echo.
  echo [GAGAL] Push ke Apps Script gagal. Pastikan sudah login dengan: npx @google/clasp login
  pause
  exit /b 1
)

if "!DO_DEPLOY!"=="1" (
  echo.
  echo ----------------------------------------------------------------------------
  echo [TAHAP 2/3] Membuat / memperbarui Deployment Web App Apps Script...
  echo ----------------------------------------------------------------------------
  if "!CUR_DEPLOY_ID!"=="" (
    call npx.cmd --yes @google/clasp deploy -d "!COMMIT_MSG!"
  ) else (
    call npx.cmd --yes @google/clasp deploy -i "!CUR_DEPLOY_ID!" -d "!COMMIT_MSG!"
  )
  if errorlevel 1 (
    echo [PERINGATAN] Deploy versi baru gagal, namun kode HEAD di Apps Script sudah ter-push.
  )
) else (
  echo.
  echo [INFO] Tahap deploy Web App dilewati.
)
popd

echo.
echo ----------------------------------------------------------------------------
echo [TAHAP 3/3] Commit ^& Push perubahan ke GitHub ^(!CUR_BRANCH!^)...
echo ----------------------------------------------------------------------------
if exist .git (
  git add -A
  git diff --cached --quiet
  if errorlevel 1 (
    git commit -m "!COMMIT_MSG!"
  ) else (
    echo [INFO] Tidak ada perubahan baru untuk di-commit.
  )
  git remote get-url origin >nul 2>nul
  if not errorlevel 1 (
    git push -u origin "!CUR_BRANCH!"
  ) else (
    echo [INFO] Remote GitHub 'origin' belum diatur; git push dilewati.
  )
) else (
  echo [INFO] Repositori Git belum diinisialisasi di folder ini; tahap GitHub dilewati.
)

echo.
echo ============================================================================
echo   SELESAI!
echo ============================================================================
pause
exit /b 0
