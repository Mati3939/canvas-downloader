# Better Canvas (app)

PWA en Next.js (App Router) para el iPhone y el iPad: lo que viene en tus
ramos, grabar las clases y estudiar con ellas. Requiere las variables de
entorno listadas en `.env.example`.

```bash
npm install
npm run dev
```

- `npm run build`: build de produccion.
- `npm test`: tests con vitest.
- `npm run lint`: eslint.

La sincronizacion con Canvas y el calendario, y la transcripcion de clases
grabadas, corren en Supabase: ver [supabase/README.md](supabase/README.md).

## Que hace

- **Inicio y Horario**: clases del dia, entregas (lo ya entregado en Canvas no
  aparece como pendiente), pruebas, y las fechas que se dijeron en clase y no
  estan en Canvas.
- **Clases**: graba, transcribe con quien habla, resume y marca lo importante.
  Cada punto lleva la frase que lo respalda y el minuto; al tocarlo suena el
  audio desde ahi, con velocidad y controles en la pantalla bloqueada.
- **Buscar**: en todo lo dicho en clase, anuncios, tareas, archivos y guias.
- **Sin conexion**: si no hay senal, la app abre igual en la grabadora,
  reconoce la clase por el horario guardado y sube el audio cuando vuelve.
- **Guias**: las escribe Claude con el conector (ver abajo) y se leen aqui, con
  formulas.

## Conector para Claude (sin API key)

La app es un servidor MCP en `/api/mcp`. Se agrega una vez en Claude
(Personalizar > Conectores > agregar uno personalizado) con la direccion que
muestra **Ajustes**, y Claude puede leer los ramos, las transcripciones y el
texto del material (PDF, PowerPoint, Word), y guardar guias en la app. Sirve
tambien en tareas programadas de Claude.

Que puede y que no:

| Puede | No puede |
|---|---|
| Leer ramos, anuncios, tareas, horario, transcripciones y material | Ver el token de Canvas, la direccion del calendario ni los dispositivos |
| Guardar y corregir guias y el perfil de cada ramo | Escuchar el audio |
| | Borrar, entregar tareas ni cambiar los ajustes |

Los limites no dependen de lo que haga el conector: estan en la base (policies
restrictivas para todo token que trae `client_id`, migracion `0006`) y en las
edge functions. El permiso solo se entrega a `claude.ai` y `claude.com`
(`lib/conexiones.ts`), y se quita en Ajustes.

## Vista de ejemplo

`/demo` abre la app completa con datos inventados y sin cuenta, para mostrarla
en una vista previa de Vercel o en el computador; `/demo?salir` vuelve al
login. En produccion no existe: `next.config.ts` la apaga al compilar cuando
`VERCEL_ENV` es `production`, y su codigo no queda en el sitio.

## Tecnologias que se evaluaron (diciembre de 2026)

Quedaron por lo que aportan al usarla:

| Tecnologia | Que resuelve |
|---|---|
| Gemini Transcribe 1 (gratis) | Reconoce quien habla y da el tiempo de cada frase; con el vocabulario del ramo acierta mas en los nombres tecnicos |
| MCP + servidor OAuth 2.1 de Supabase | Claude ve los ramos y guarda guias sin API key ni costo extra |
| Busqueda de texto de Postgres en espanol | Encuentra lo que se dijo y lleva al minuto |
| Web Push declarativo | En iPhone (18.4 o mas nuevo) el sistema muestra el aviso sin depender del service worker |
| Service worker con la grabadora guardada | Grabar en salas sin senal |
| MathML | Formulas dibujadas por el telefono, sin bajar fuentes |

Se descartaron:

| Tecnologia | Por que no |
|---|---|
| Whisper en el telefono (WebGPU) | Mucha memoria y bateria para 80 minutos en un iPhone, y no distingue quien habla |
| IA integrada en Chrome | No existe en Safari de iPhone ni iPad |
| Embeddings (pgvector) | Gastan cuota gratis y la busqueda de texto ya encuentra; Claude reformula solo si hace falta |
| Subtitulos en vivo (Gemini Live) | La cuota gratis no alcanza para una clase |
| Supabase Realtime y Queues | La app ya se actualiza sola y el cron basta para una persona |
| Actividades en vivo y widgets de iOS | No estan disponibles para apps web |
