@echo off
REM Construye "Canvas Downloader.exe" en la carpeta dist\ (necesita Python 3.9+ instalado).
cd /d "%~dp0\.."
python -m pip install --upgrade -r empaquetado\requirements-build.txt || goto :error
python -m PyInstaller --noconfirm --clean empaquetado\canvas_downloader.spec || goto :error
copy /y empaquetado\LEEME.txt dist\LEEME.txt >nul
echo.
echo Listo: dist\Canvas Downloader.exe
pause
exit /b 0
:error
echo Algo fallo. Revisa el mensaje de arriba.
pause
exit /b 1
