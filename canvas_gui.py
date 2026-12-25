#!/usr/bin/env python3
"""
Interfaz web local para el Descargador de Canvas LMS.

Levanta un servidor HTTP (solo librería estándar, sin dependencias nuevas) que
sirve una página (gui.html) desde la cual se pueden elegir cursos y carpetas,
lanzar la descarga y ver el progreso en vivo. Reutiliza toda la lógica de
canvas_descargar.py (config, cliente de la API y la descarga en sí).

USO:
  python canvas_gui.py

Abre automáticamente el navegador en http://127.0.0.1:8765/ (o el puerto que
haya quedado libre si ese estaba ocupado).
"""
import os
import sys
import json
import subprocess
import threading
import webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs

import canvas_descargar as cd
from canvas_descargar import cargar_config, Canvas, descargar_curso, limpiar, DEFAULT_DEST

# La consola de Windows (cp1252) no puede imprimir acentos ni símbolos:
# forzamos UTF-8 en la salida para evitar UnicodeEncodeError.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except Exception:
        pass

HERE = Path(__file__).resolve().parent
GUI_HTML = cd.RECURSOS / "gui.html"
# Preferencias (ocultos/orden) por usuario de Canvas. Desde el repo se mantienen
# junto al script; en la versión portable van a la carpeta del usuario.
PREFS_FILE = (cd.DATA_DIR if cd.CONGELADO else HERE) / "canvas_gui_prefs.json"
PUERTO_PREFERIDO = 8765

# ---------------------------------------------------------------------------
# Estado compartido entre requests (protegido por locks porque
# ThreadingHTTPServer atiende cada request en su propio hilo).
# ---------------------------------------------------------------------------
_state_lock = threading.RLock()
_canvas = None                 # instancia perezosa de Canvas
_cursos_cache = None           # {"activos": [...], "pasados": [...]} (crudo de la API)
_cursos_by_id = {}             # id -> dict de curso (crudo), para resolver durante la descarga
_carpetas_cache = {}           # cid -> lista de carpetas (crudo de carpetas_detalle)
_modulos_cache = {}            # cid -> lista de módulos (crudo de la API)

_descarga_lock = threading.Lock()
_descarga_activa = False
_log_lock = threading.Lock()
_log_lineas = []
_resumen = None
_dest_actual = ""              # se completa recién cuando arranca una descarga
_cancelar = threading.Event()  # pedido de cancelar la descarga en curso
_parcial = [0]                 # archivos nuevos del curso en curso (para el resumen si se cancela)
_httpd = None                  # servidor, para poder apagarlo desde la página
_selector_lock = threading.Lock()


def _try_cargar_config():
    """cargar_config() hace sys.exit si falta la config; lo atrapamos."""
    try:
        return cargar_config()
    except SystemExit:
        return None
    except BaseException:
        return None


def _reiniciar_sesion():
    """Olvida la conexión y los cachés (al cambiar de cuenta)."""
    global _canvas, _cursos_cache, _cursos_by_id, _user_id
    with _state_lock:
        _canvas = None
        _cursos_cache = None
        _cursos_by_id = {}
        _carpetas_cache.clear()
        _modulos_cache.clear()
        _user_id = None


def get_canvas():
    global _canvas
    with _state_lock:
        if _canvas is None:
            base, token = cargar_config()  # puede levantar SystemExit -> lo atrapa el caller
            _canvas = Canvas(base, token)
        return _canvas


def _resumen_curso(c):
    term = c.get("term") or {}
    return {
        "id": c["id"],
        "name": c.get("name", "(sin nombre)"),
        "term": term.get("name", "") if isinstance(term, dict) else "",
    }


def _obtener_cursos(recargar=False):
    global _cursos_cache, _cursos_by_id
    with _state_lock:
        if _cursos_cache is None or recargar:
            api = get_canvas()
            activos = api.cursos()
            pasados = api.cursos_pasados()
            _cursos_cache = {"activos": activos, "pasados": pasados}
            _cursos_by_id = {c["id"]: c for c in activos + pasados}
        return _cursos_cache


def _obtener_carpetas(cid):
    with _state_lock:
        if cid not in _carpetas_cache:
            api = get_canvas()
            _carpetas_cache[cid] = api.carpetas_detalle(cid)
        return _carpetas_cache[cid]


def _obtener_modulos(cid):
    import requests
    with _state_lock:
        if cid not in _modulos_cache:
            api = get_canvas()
            try:
                _modulos_cache[cid] = api.modulos(cid)
            except requests.HTTPError:
                _modulos_cache[cid] = []
        return _modulos_cache[cid]


Cancelado = cd.Cancelado
_avance = {"curso": 0, "cursos": 0, "nombre": "", "nuevos": 0, "existian": 0}


def _al_procesar(estado):
    with _log_lock:
        if estado == "nuevo":
            _avance["nuevos"] += 1
        elif estado == "existia":
            _avance["existian"] += 1


cd.debe_cancelar = lambda: _cancelar.is_set()
cd.al_procesar = _al_procesar


def _log(linea):
    with _log_lock:
        _log_lineas.append(str(linea))


def _log_descarga(linea):
    """Log que usa la descarga: cada línea es un punto donde se puede cancelar."""
    _log(linea)
    texto = str(linea)
    if texto.startswith("  ↓ [") and not texto.startswith("  ↓ [html]"):
        _parcial[0] += 1
    if _cancelar.is_set():
        raise Cancelado()


# ---------------------------------------------------------------------------
# Preferencias por usuario (cursos ocultos y orden de tarjetas)
# ---------------------------------------------------------------------------
_user_id = None
_prefs_lock = threading.Lock()


def _obtener_user_id():
    """Id del usuario de Canvas, para guardar preferencias por usuario."""
    global _user_id
    with _state_lock:
        if _user_id is None:
            try:
                api = get_canvas()
                r = api.s.get(f"{api.base}/api/v1/users/self", timeout=cd.TIMEOUT)
                r.raise_for_status()
                _user_id = str(r.json().get("id", "default"))
            except Exception:
                _user_id = "default"
        return _user_id


def _leer_prefs():
    uid = _obtener_user_id()
    with _prefs_lock:
        datos = {}
        if PREFS_FILE.exists():
            try:
                datos = json.loads(PREFS_FILE.read_text(encoding="utf-8"))
            except Exception:
                datos = {}
        return datos.get(uid) or {"ocultos": [], "orden": {}}


def _guardar_prefs(prefs):
    uid = _obtener_user_id()
    with _prefs_lock:
        datos = {}
        if PREFS_FILE.exists():
            try:
                datos = json.loads(PREFS_FILE.read_text(encoding="utf-8"))
            except Exception:
                datos = {}
        datos[uid] = {
            "ocultos": [int(x) for x in (prefs.get("ocultos") or []) if isinstance(x, (int, float, str)) and str(x).lstrip("-").isdigit()],
            "orden": prefs.get("orden") or {},
        }
        PREFS_FILE.parent.mkdir(parents=True, exist_ok=True)
        PREFS_FILE.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")


def _ejecutar_descarga(cursos_sel, fuentes, dest, por_termino=False):
    global _descarga_activa, _resumen
    total_n = total_s = errores = 0
    try:
        try:
            api = get_canvas()
        except SystemExit as e:
            _log(f"✗ configuración inválida: {e}")
            _resumen = {"nuevos": 0, "saltados": 0, "errores": len(cursos_sel) or 1}
            return

        with _state_lock:
            cache_ids = dict(_cursos_by_id)

        with _log_lock:
            _avance.update(curso=0, cursos=len(cursos_sel), nombre="", nuevos=0, existian=0)
        for i, sel in enumerate(cursos_sel, 1):
            try:
                cid = int(sel.get("id"))
            except (TypeError, ValueError):
                errores += 1
                _log(f"✗ selección inválida: {sel!r}")
                continue
            # None = "todo"; lista (aun vacía) = solo esos ids
            carpetas_ids = sel.get("carpetas")
            carpetas_ids_set = None if carpetas_ids is None else set(carpetas_ids)
            modulos_ids = sel.get("modulos")
            modulos_ids_set = None if modulos_ids is None else set(modulos_ids)
            curso = cache_ids.get(cid) or cd._resolver_curso(api, cid)
            with _log_lock:
                _avance.update(curso=i, nombre=curso.get("name", ""))
            if _cancelar.is_set():
                break
            _parcial[0] = 0
            try:
                n, s = descargar_curso(
                    api, curso, dest, fuentes,
                    carpetas_ids=carpetas_ids_set, log=_log_descarga, por_termino=por_termino,
                    modulos_ids=modulos_ids_set,
                )
                total_n += n
                total_s += s
            except Cancelado:
                total_n += _parcial[0]
                _log("  (cancelado)")
                break
            except Exception as e:
                errores += 1
                _log(f"✗ curso {curso.get('name', cid)}: {e}")
        if _cancelar.is_set():
            _log("■ Descarga cancelada. Lo que alcanzó a bajar quedó guardado.")
        _resumen = {"nuevos": total_n, "saltados": total_s, "errores": errores,
                    "cancelado": _cancelar.is_set()}
    finally:
        with _descarga_lock:
            _descarga_activa = False


class CanvasGUIHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    # ---- helpers de respuesta ----
    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_html(self, texto, status=200):
        body = texto.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body_json(self):
        largo = int(self.headers.get("Content-Length", 0) or 0)
        crudo = self.rfile.read(largo) if largo else b"{}"
        return json.loads(crudo.decode("utf-8") or "{}")

    def log_message(self, fmt, *args):
        if sys.stderr:
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # ---- seguridad ----
    # El servidor solo escucha en 127.0.0.1, pero una página web cualquiera
    # abierta en el mismo PC podría intentar hablarle. Se rechaza:
    #  - un Host que no sea 127.0.0.1/localhost (evita DNS rebinding);
    #  - un POST sin la cabecera X-Canvas-App (un sitio ajeno no puede
    #    agregarla sin un preflight CORS, que este servidor nunca aprueba);
    #  - un Origin distinto del propio.
    def _host_valido(self):
        host = (self.headers.get("Host") or "").lower()
        puerto = self.server.server_address[1]
        return host in (f"127.0.0.1:{puerto}", f"localhost:{puerto}")

    def _post_valido(self):
        if self.headers.get("X-Canvas-App") != "1":
            return False
        origen = self.headers.get("Origin")
        if origen:
            puerto = self.server.server_address[1]
            return origen.lower() in (f"http://127.0.0.1:{puerto}", f"http://localhost:{puerto}")
        return True

    # ---- ruteo ----
    def do_GET(self):
        if not self._host_valido():
            self.close_connection = True
            self._send_json({"error": "host no permitido"}, 403)
            return
        partes = urlsplit(self.path)
        ruta = partes.path
        qs = parse_qs(partes.query)
        try:
            if ruta == "/" or ruta == "/index.html":
                self._get_index()
            elif ruta == "/api/estado":
                self._get_estado()
            elif ruta == "/api/cursos":
                self._get_cursos(qs)
            elif ruta == "/api/carpetas":
                self._get_carpetas(qs)
            elif ruta == "/api/modulos":
                self._get_modulos(qs)
            elif ruta == "/api/prefs":
                self._send_json(_leer_prefs())
            elif ruta == "/canvas.ico" or ruta == "/favicon.ico":
                self._get_icono()
            elif ruta == "/api/progreso":
                self._get_progreso(qs)
            else:
                self._send_json({"error": "no encontrado"}, 404)
        except Exception as e:
            self._send_json({"error": str(e)}, 500)

    def do_POST(self):
        if not (self._host_valido() and self._post_valido()):
            # Sin leer el cuerpo, la conexión keep-alive quedaría desalineada.
            self.close_connection = True
            self._send_json({"error": "pedido no permitido"}, 403)
            return
        ruta = urlsplit(self.path).path
        try:
            if ruta == "/api/descargar":
                self._post_descargar()
            elif ruta == "/api/config":
                self._post_config()
            elif ruta == "/api/salir":
                self._post_salir()
            elif ruta == "/api/cancelar":
                _cancelar.set()
                self._send_json({"ok": True})
            elif ruta == "/api/abrir-carpeta":
                self._post_abrir_carpeta()
            elif ruta == "/api/elegir-carpeta":
                self._post_elegir_carpeta()
            elif ruta == "/api/apagar":
                self._send_json({"ok": True})
                threading.Thread(target=_httpd.shutdown, daemon=True).start()
            elif ruta == "/api/prefs":
                _guardar_prefs(self._body_json())
                self._send_json({"ok": True})
            else:
                self._send_json({"error": "no encontrado"}, 404)
        except Exception as e:
            self._send_json({"error": str(e)}, 500)

    # ---- handlers ----
    def _get_index(self):
        if not GUI_HTML.exists():
            self._send_html("<h1>Falta gui.html</h1>", 500)
            return
        self._send_html(GUI_HTML.read_text(encoding="utf-8"))

    def _get_icono(self):
        ico = cd.RECURSOS / "canvas.ico"
        if not ico.exists():
            self._send_json({"error": "no encontrado"}, 404)
            return
        body = ico.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "image/x-icon")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _get_estado(self):
        cfg = _try_cargar_config()
        guardada = cd.USER_CONFIG_FILE.exists()
        self._send_json({
            "config": cfg is not None,
            "canvas": cfg[0] if cfg else None,
            # Solo la config guardada desde la interfaz se puede cambiar desde acá
            # (.env y variables de entorno se editan a mano).
            "editable": cfg is None or (guardada and cfg == cd._leer_config_usuario_norm()),
            "dest_defecto": str(DEFAULT_DEST),
            "portable": bool(cd.CONGELADO),
        })

    def _post_config(self):
        data = self._body_json()
        base = cd.normalizar_url(data.get("base_url"))
        token = (data.get("token") or "").strip()
        try:
            nombre = cd.verificar_conexion(base, token)
        except ValueError as e:
            self._send_json({"ok": False, "error": str(e)}, 400)
            return
        cd.guardar_config_usuario(base, token)
        _reiniciar_sesion()
        self._send_json({"ok": True, "nombre": nombre, "canvas": base})

    def _post_salir(self):
        with _descarga_lock:
            if _descarga_activa:
                self._send_json({"error": "Esperá a que termine la descarga."}, 409)
                return
        cd.borrar_config_usuario()
        _reiniciar_sesion()
        self._send_json({"ok": True})

    def _post_elegir_carpeta(self):
        """Abre el selector de carpetas de Windows (tkinter) y devuelve la ruta."""
        data = self._body_json()
        inicial = (data.get("actual") or "").strip() or str(DEFAULT_DEST)
        if not _selector_lock.acquire(blocking=False):
            self._send_json({"error": "Ya hay un selector de carpetas abierto."}, 409)
            return
        try:
            import tkinter
            from tkinter import filedialog
            raiz = tkinter.Tk()
            raiz.withdraw()
            raiz.attributes("-topmost", True)
            inicio = inicial if Path(inicial).is_dir() else str(Path.home())
            elegida = filedialog.askdirectory(parent=raiz, initialdir=inicio,
                                              title="Elegí dónde guardar lo que bajes de Canvas")
            raiz.destroy()
        except Exception:
            self._send_json({"error": "No se pudo abrir el selector. Escribí la ruta a mano."}, 500)
            return
        finally:
            _selector_lock.release()
        self._send_json({"ok": True, "carpeta": str(Path(elegida)) if elegida else ""})

    def _post_abrir_carpeta(self):
        # Solo abre la carpeta de la última descarga o la de por defecto, nunca
        # una ruta que mande la página.
        carpeta = Path(_dest_actual) if _dest_actual else DEFAULT_DEST
        if not carpeta.is_dir():
            self._send_json({"error": "La carpeta todavía no existe."}, 404)
            return
        if os.name == "nt":
            os.startfile(str(carpeta))  # noqa: abre el Explorador
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(carpeta)])
        else:
            subprocess.Popen(["xdg-open", str(carpeta)])
        self._send_json({"ok": True})

    def _get_cursos(self, qs):
        recargar = qs.get("recargar", ["0"])[0] == "1"
        try:
            datos = _obtener_cursos(recargar=recargar)
        except SystemExit as e:
            self._send_json({"error": str(e)}, 400)
            return
        self._send_json({
            "activos": [_resumen_curso(c) for c in datos["activos"]],
            "pasados": [_resumen_curso(c) for c in datos["pasados"]],
        })

    def _get_carpetas(self, qs):
        valores = qs.get("curso")
        if not valores:
            self._send_json({"error": "falta parámetro 'curso'"}, 400)
            return
        try:
            cid = int(valores[0])
        except ValueError:
            self._send_json({"error": "'curso' debe ser numérico"}, 400)
            return
        try:
            carpetas = _obtener_carpetas(cid)
        except SystemExit as e:
            self._send_json({"error": str(e)}, 400)
            return
        self._send_json({
            "carpetas": [
                {
                    "id": f["id"],
                    "nombre": f.get("name", "carpeta"),
                    "parent_id": f.get("parent_folder_id"),
                }
                for f in carpetas
            ]
        })

    def _get_modulos(self, qs):
        valores = qs.get("curso")
        if not valores:
            self._send_json({"error": "falta parámetro 'curso'"}, 400)
            return
        try:
            cid = int(valores[0])
        except ValueError:
            self._send_json({"error": "'curso' debe ser numérico"}, 400)
            return
        try:
            modulos = _obtener_modulos(cid)
        except SystemExit as e:
            self._send_json({"error": str(e)}, 400)
            return
        self._send_json({
            "modulos": [
                {"id": m["id"], "nombre": m.get("name", "módulo")}
                for m in modulos if "id" in m
            ]
        })

    def _post_descargar(self):
        global _descarga_activa, _log_lineas, _resumen, _dest_actual
        with _descarga_lock:
            if _descarga_activa:
                self._send_json({"error": "descarga en curso"}, 409)
                return
            _descarga_activa = True

        try:
            data = self._body_json()
        except Exception as e:
            with _descarga_lock:
                _descarga_activa = False
            self._send_json({"error": f"JSON inválido: {e}"}, 400)
            return

        cursos_sel = data.get("cursos") or []
        fuentes = data.get("fuentes") or []
        dest_raw = (data.get("dest") or "").strip()
        dest = Path(dest_raw) if dest_raw else DEFAULT_DEST
        por_termino = bool(data.get("por_termino", False))

        with _log_lock:
            _log_lineas = []
        _resumen = None
        _cancelar.clear()
        _dest_actual = str(dest)

        hilo = threading.Thread(
            target=_ejecutar_descarga, args=(cursos_sel, fuentes, dest, por_termino), daemon=True
        )
        hilo.start()
        self._send_json({"ok": True})

    def _get_progreso(self, qs):
        try:
            desde = int(qs.get("desde", ["0"])[0])
        except ValueError:
            desde = 0
        with _log_lock:
            total = len(_log_lineas)
            lineas = _log_lineas[desde:] if 0 <= desde < total else []
        with _descarga_lock:
            activo = _descarga_activa
        with _log_lock:
            avance = dict(_avance)
        self._send_json({
            "activo": activo,
            "avance": avance,
            "lineas": lineas,
            "total": total,
            "resumen": _resumen,
            "dest": _dest_actual,
        })


def _elegir_servidor():
    try:
        return ThreadingHTTPServer(("127.0.0.1", PUERTO_PREFERIDO), CanvasGUIHandler)
    except OSError:
        return ThreadingHTTPServer(("127.0.0.1", 0), CanvasGUIHandler)


def main():
    global _httpd
    httpd = _httpd = _elegir_servidor()
    puerto = httpd.server_address[1]
    url = f"http://127.0.0.1:{puerto}/"
    print(f"Descargador de Canvas: servidor iniciado en {url}")
    print("Presioná Ctrl+C para cerrar.")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando servidor...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
