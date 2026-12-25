# Receta de PyInstaller para "Canvas Downloader.exe" (un solo archivo, sin consola).
# Se construye con:  pyinstaller --noconfirm --clean empaquetado/canvas_downloader.spec
# (desde la raíz del repo). En Windows lo hace construir_exe.bat o GitHub Actions.
import os

raiz = os.path.abspath(os.path.join(SPECPATH, ".."))

a = Analysis(
    [os.path.join(raiz, "iniciar.pyw")],
    pathex=[raiz],
    datas=[
        (os.path.join(raiz, "gui.html"), "."),
        (os.path.join(raiz, "canvas.ico"), "."),
    ],
    hiddenimports=["canvas_gui", "canvas_descargar", "tkinter", "tkinter.filedialog", "tkinter.messagebox"],
    excludes=["numpy", "pandas", "matplotlib", "PIL", "cv2"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="Canvas Downloader",
    icon=os.path.join(raiz, "canvas.ico"),
    console=False,
    upx=False,
    version=os.path.join(SPECPATH, "version_info.txt"),
)
