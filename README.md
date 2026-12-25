# Canvas Downloader

Descargador de material de cursos de **Canvas LMS** (Instructure), con interfaz web local y línea de comandos. Pensado para armar un respaldo/banco de conocimiento en tu disco: baja archivos, módulos, tareas, anuncios y foros, preservando la estructura de carpetas y sin volver a bajar lo que ya existe.

![Python](https://img.shields.io/badge/python-3.8%2B-blue) ![deps](https://img.shields.io/badge/dependencias-requests-green)

## Qué descarga

| Fuente | Contenido |
|---|---|
| **Archivos** | La pestaña Archivos completa, con su árbol de carpetas (filtrable por carpeta) |
| **Módulos** | Archivos de cada módulo y archivos embebidos en sus páginas (filtrable por módulo) |
| **Tareas** | Adjuntos del enunciado + snapshot `enunciado.html` |
| **Mis entregas** | Los archivos que vos entregaste en cada tarea (con historial de intentos) |
| **Anuncios** | Avisos del curso con sus adjuntos + snapshot HTML |
| **Discusiones** | Foros del curso con sus adjuntos + snapshot HTML |

Funciona también con **cursos pasados/concluidos** (inscripciones anteriores), incluso cuando la pestaña Archivos está bloqueada y el material solo es accesible vía Módulos. El contenido escrito (páginas, enunciados, anuncios) se conserva como archivos `.html`.

## Versión portable para Windows (sin instalar Python)

`Canvas Downloader.exe` es un solo archivo: doble clic, se abre la interfaz en el navegador y la primera vez pide la dirección de Canvas y el token (se guardan en `%APPDATA%\Canvas Downloader`, solo en ese PC). Las descargas van por defecto a `Descargas\Canvas`.

Cómo se construye:

- **GitHub Actions**: cada push a la rama `portable` corre `.github/workflows/construir-exe.yml` en Windows y deja el artefacto `Canvas-Downloader-Windows` (un zip con el exe y `LEEME.txt`) en la pestaña *Actions*, dentro de la corrida, en *Artifacts*.
- **Release**: al publicar un release en GitHub con destino la rama `portable`, el mismo workflow le sube `Canvas-Downloader-Windows.zip` (y las notas de `empaquetado/NOTAS_VERSION.md` si iban vacías).
- **En tu PC**: `empaquetado\construir_exe.bat` (necesita Python). Deja el exe en `dist\`.

`empaquetado/LEEME.txt` son las instrucciones cortas para quien recibe el exe.

## Configuración (uso desde el código)

La forma más simple es abrir la interfaz (`python canvas_gui.py`) y conectar la cuenta ahí. También sirve lo de siempre:

1. Generá un token en Canvas: **Cuenta → Configuración → Tokens de acceso aprobados → "+ Nuevo token de acceso"**.
2. Creá un archivo `.env` junto a los scripts (no se commitea):

```
CANVAS_URL=https://tu-institucion.instructure.com
CANVAS_TOKEN=tu_token
```

También se aceptan variables de entorno o un `canvas_config.json` (`{"base_url": "...", "token": "..."}`). Prioridad: variables de entorno > json > `.env` > cuenta conectada desde la interfaz.

3. Instalá la única dependencia:

```
pip install requests
```

## Interfaz web

```
python canvas_gui.py
```

Abre el navegador en `http://127.0.0.1:8765/` con:

- **Tarjetas por curso** estilo Canvas, separadas en *Activos*, *Pasados* y *Ocultados*.
- Expandí una tarjeta ("Contenido") para elegir **carpetas y módulos específicos** con checkboxes en cascada.
- Elegí las **fuentes** a descargar (archivos, módulos, tareas, entregas, anuncios, discusiones).
- **Ocultar cursos** y **reordenar arrastrando** las tarjetas; la configuración se guarda por usuario de Canvas en `canvas_gui_prefs.json`.
- Carpeta destino configurable y opción de **organizar por término académico** (`destino/término/curso/…`).
- Log de progreso en vivo con resumen final (nuevos / ya existían / errores).
- Tema claro y oscuro.

## Línea de comandos

```
python canvas_descargar.py --listar                    # lista tus cursos
python canvas_descargar.py --listar --incluir-pasados  # incluye cursos concluidos
python canvas_descargar.py --curso 12345               # descarga un curso (archivos + módulos)
python canvas_descargar.py --todos --filtro fisica     # todos los cursos que contengan "fisica"
python canvas_descargar.py --curso 12345 --tareas --entregas --anuncios --discusiones
python canvas_descargar.py --todos --por-termino       # organiza destino/término/curso
python canvas_descargar.py --curso 12345 --solo-modulos
python canvas_descargar.py --curso 12345 --dest "D:\Universidad\Canvas"
```

Destino por defecto: `Descargas/Canvas` (o la variable `CANVAS_DEST`). Si existe `../Archivos oficiales/` junto al repo, se sigue usando `../Archivos oficiales/Canvas (descarga)/` como antes.

### Salida JSON y descarga selectiva

Pensados para automatizar (los usa la skill de Claude Code):

```
python canvas_descargar.py --listar --json --incluir-pasados   # cursos como JSON
python canvas_descargar.py --contenido 12345                   # índice del curso como JSON
python canvas_descargar.py --curso 12345 --archivos 987 654    # solo esos archivos, por id
python canvas_descargar.py --curso 12345 --solo-archivos --carpetas 111 222
python canvas_descargar.py --curso 12345 --solo-modulos --modulos 333
```

`--contenido` no descarga nada: devuelve carpetas, archivos (con id, tamaño y si están bloqueados), módulos con sus ítems, tareas y avisos. Sirve para elegir qué bajar. `--curso <id>` resuelve el id directo, así que también funciona con cursos concluidos sin pasar `--incluir-pasados`.

## Skill de Claude Code

`.claude/skills/canvas/` es una skill que le permite a Claude bajar material desde el chat: identifica el ramo por nombre, pregunta el destino, y descarga el curso completo o archivos puntuales. Para usarla desde cualquier proyecto, enlazala a tu carpeta de skills:

```
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills\canvas" `
         -Target "C:\Claude\canvas downloader\.claude\skills\canvas"
```

Después basta con pedir en el chat "bajame el material de Base de Datos" o "traeme las diapos de la semana 5 de Cálculo".

## Estructura de salida

```
Canvas (descarga)/
└── FÍSICA/
    ├── <carpetas de la pestaña Archivos>/
    ├── Módulos/<módulo>/archivos y páginas .html
    ├── Tareas/<tarea>/enunciado.html + adjuntos
    │   └── Mi entrega/
    ├── Anuncios/<anuncio>/
    └── Discusiones/<foro>/
```

## Notas

- Lo ya descargado se salta (mismo tamaño y no más viejo que en Canvas), así que se puede re-ejecutar para sincronizar; si un archivo se reemplaza en Canvas, se vuelve a bajar.
- Algunos archivos de cursos concluidos aparecen como `✗ archivo bloqueado o restringido`: Canvas ya no entrega URL de descarga para ellos; no es un error del script.
- El token da acceso a tu cuenta: no lo compartas ni lo subas al repo (el `.gitignore` ya excluye `.env` y `canvas_config.json`).
