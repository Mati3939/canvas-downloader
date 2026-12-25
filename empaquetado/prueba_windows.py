"""Pruebas rápidas que solo tienen sentido en Windows (las corre GitHub Actions
antes de armar el exe): token cifrado con DPAPI y rutas de más de 260 caracteres."""
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

tmp = Path(tempfile.mkdtemp())
os.environ["APPDATA"] = str(tmp / "appdata")
import canvas_descargar as cd  # noqa: E402  (después de fijar APPDATA)

assert os.name == "nt", "esta prueba es para Windows"

# 1. DPAPI: ida y vuelta, y el archivo guardado no tiene el token en claro
assert cd.descifrar_token(cd.cifrar_token("token-de-prueba")) == "token-de-prueba"
cd.guardar_config_usuario("canvas.ejemplo.cl/courses/1", "token-de-prueba")
texto = cd.USER_CONFIG_FILE.read_text(encoding="utf-8")
assert "token-de-prueba" not in texto and "token_dpapi" in texto, texto
assert cd._leer_config_usuario() == ("https://canvas.ejemplo.cl", "token-de-prueba")
cd.borrar_config_usuario()
assert cd._leer_config_usuario() == (None, None)

# 2. Rutas largas: más de 260 caracteres en total
profundo = tmp / "Canvas"
for i in range(4):
    profundo = profundo / cd.limpiar(f"Módulo {i} " + "x" * 150)
destino = profundo / "Página de bienvenida.html"
assert len(str(destino)) > 300, len(str(destino))
cd.guardar_html(destino, "Título <con> & raros", "<p>hola</p>", log=lambda *_: None)
contenido = cd._ruta_os(destino).read_text(encoding="utf-8")
assert "&lt;con&gt; &amp; raros" in contenido

# 3. Nombres que Windows no acepta
assert cd.limpiar("Tarea 1. ") == "Tarea 1"
assert cd.limpiar('a:b*c?"d') == "a_b_c__d"

print("OK: DPAPI, rutas largas y nombres")
