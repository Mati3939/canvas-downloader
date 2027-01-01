# Supabase: sincronizacion en la nube y transcripcion

Desde la etapa 2 el trabajador del PC (`worker/`) ya no hace falta: las edge
functions hacen su trabajo en la nube, programadas con `pg_cron`.

| Funcion | Que hace | Cuando corre |
|---|---|---|
| `sincronizar` | Lee Canvas (ramos activos, anuncios, tareas, modulos, archivos) y el horario desde la direccion iCal de Google Calendar, y los publica en las mismas tablas que usaba el PC. | Cada hora, y con "Sincronizar" en Ajustes. |
| `transcribir` | Transcribe con Gemini las partes de 10 minutos de cada clase (con tiempos y quien habla), las junta, y arma el resumen, los temas y las fechas que se dijeron. Borra el audio a los 21 dias, salvo que se marque "Guardar siempre el audio" (las clases grabadas antes de la migracion 0006 quedan marcadas). | Al subir cada parte, y cada 2 minutos si queda algo pendiente. |
| `avisos` | Avisos al celular (Web Push): clase que empieza, anuncios nuevos, entregas sin hacer o pruebas a menos de 24 horas, fechas que se dijeron en clase y guias nuevas. Crea su propio par de claves VAPID la primera vez. | Cada 5 minutos, solo si alguien activo los avisos. |
| `material` | Pide a Canvas la direccion temporal de un archivo del ramo, para que el conector de Claude lea su texto. El token de Canvas no sale de la funcion. | Cuando Claude lee un archivo. |

El token de Canvas y la direccion del calendario los pega el usuario en
**Ajustes** de la app. Se guardan en `sync_secrets`, una tabla que el
navegador puede escribir (por `guardar_config_sync`) pero nunca leer.

## Puesta en marcha (una vez)

1. **Reactivar el proyecto** si esta pausado (dashboard de Supabase, "Restore").
2. **Migraciones**: aplicar `0003_nube_y_grabaciones.sql`. La `0004` va despues
   del paso 4.
3. **Secretos de las edge functions** (Dashboard > Edge Functions > Secrets, o
   `supabase secrets set`):
   - `GEMINI_API_KEY`: clave de la API gratuita de Gemini (Google AI Studio > Get API key).
   - Los modelos estan escritos en `_shared/gemini.ts`, con respaldo: Google los
     cambia seguido y asi basta con editar ese archivo.
4. **Secretos en Vault** para que el cron pueda llamar a las funciones (SQL Editor):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'cron_secret');
   ```
   y aplicar `0004_tareas_programadas.sql`, despues `0005_avisos.sql` y despues
   `0006_clases_buscables_y_claude.sql`. Las funciones comparan el header
   del cron con ese secreto de Vault, asi que no hay que copiarlo a ningun lado.
5. **Desplegar las funciones** desde `app/`:
   ```bash
   npx supabase functions deploy sincronizar transcribir avisos material --project-ref <ref>
   ```
6. En la app, **Ajustes**: pegar la direccion de Canvas, un token nuevo con su
   fecha de vencimiento y la direccion secreta iCal del calendario del horario.
7. Cuando la primera sincronizacion salga bien, **apagar la tarea programada
   de Windows** del trabajador (`Programador de tareas` > Better Canvas).

## Conector de Claude (una vez)

La pantalla para dar permiso es `/oauth/consent`, en la app. En el dashboard de
Supabase, **Authentication > OAuth Server**:

1. Activar el servidor OAuth 2.1.
2. "Authorization path": `/oauth/consent` (usa la "Site URL" del proyecto, que
   tiene que ser la direccion publica de la app).
3. Activar el registro dinamico de clientes (Dynamic Client Registration): asi
   se registra Claude solo.

**La migracion `0006` va antes que esto**: un token de una app conectada trae
los mismos permisos que la sesion del usuario, y los candados que lo limitan
estan ahi. Despues, en Claude, agregar un conector personalizado con
`https://<la app>/api/mcp`.

## Actualizar desde la etapa 2

En este orden, para que la app publicada no pida columnas que no existen:
`0006`, desplegar las cuatro funciones, publicar la app y activar el servidor
OAuth.

## Pruebas

Las funciones son Deno:

```bash
cd app/supabase/functions
npx deno test --allow-env --allow-read --allow-net _shared/
npx deno check */index.ts
```

Las migraciones se prueban completas en un Postgres local de descarte, con los
permisos de cada rol (la persona, otra persona, Claude conectado y sin sesion):

```bash
sudo -u postgres bash app/supabase/tests/probar.sh
```

## Notas

- El calendario se lee desde la direccion iCal (no vence y no necesita
  iniciar sesion). Si en Google se "restablece" esa direccion, hay que pegar
  la nueva en Ajustes; la app avisa.
- Canvas avisa en la app una semana antes de la fecha de vencimiento que se
  ingreso, y apenas Canvas rechaza el token.
- Las clases se graban en partes independientes de 10 minutos (cada una es un
  archivo completo) porque Gemini tiende a cortar o resumir cuando se le pide
  transcribir una hora de una vez. Cada parte se transcribe por separado y se
  reintenta sola hasta 3 veces.
- `gemini-transcribe-1` no acepta vocabulario propio y quien habla en el mismo
  pedido: cada parte se transcribe dos veces y se combinan (`_shared/tramos.ts`).
  Si ese modelo falla se usa uno general.
- Cada punto del resumen trae una cita. Las citas que no aparecen en la
  transcripcion se descartan con su punto (`_shared/analisis.ts`).
- El plan gratis de Supabase guarda 1 GB: a 32 kbps son unas 70 horas de audio.
- El plan gratuito de Gemini puede usar lo que recibe para mejorar los
  productos de Google.
