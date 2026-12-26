@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..\..") do set "REPO_ROOT=%%~fI"
set "OUT_DIR=%REPO_ROOT%\dist\windows"
set "APP_OUT=%OUT_DIR%\app"
set "EXE_OUT=%OUT_DIR%\IELTSVocabReader.exe"
set "CS_PATH=%SCRIPT_DIR%WindowsApp.cs"
set "ICO_PATH=%REPO_ROOT%\app\assets\AppIcon.ico"

set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
    echo [ERROR] .NET Framework 4.x compiler csc.exe not found.
    exit /b 1
)

if exist "%OUT_DIR%" rmdir /s /q "%OUT_DIR%"
mkdir "%APP_OUT%"

xcopy /e /i /y "%REPO_ROOT%\app" "%APP_OUT%" >nul
copy /y "%ICO_PATH%" "%APP_OUT%\AppIcon.ico" >nul

"%CSC%" /nologo /target:winexe /optimize+ /utf8output ^
  /out:"%EXE_OUT%" ^
  /win32icon:"%ICO_PATH%" ^
  /r:System.dll ^
  /r:System.Core.dll ^
  /r:System.Drawing.dll ^
  /r:System.Windows.Forms.dll ^
  /r:System.IO.Compression.dll ^
  /r:System.IO.Compression.FileSystem.dll ^
  "%CS_PATH%"

if errorlevel 1 (
    echo [ERROR] Windows build failed.
    exit /b 1
)

echo Built standalone Windows package: %OUT_DIR%
exit /b 0
