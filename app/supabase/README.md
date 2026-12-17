# Supabase: sincronizacion en la nube y transcripcion

Desde la etapa 2 el trabajador del PC (`worker/`) ya no hace falta: dos edge
functions hacen su trabajo en la nube, programadas con `pg_cron`.

| Funcion | Que hace | Cuando corre |
|---|---|---|
| `sincronizar` | Lee Canvas (ramos activos, anuncios, tareas, modulos, archivos) y el horario desde la direccion iCal de Google Calendar, y los publica en las mismas tablas que usaba el PC. | Cada hora, y con "Sincronizar" en Ajustes. |
| `transcribir` | Transcribe con Gemini las partes de 10 minutos de cada clase grabada y junta la transcripcion completa. | Al subir cada parte, y cada 2 minutos si queda algo pendiente. |
| `avisos` | Avisos al celular (Web Push): clase que empieza, anuncios nuevos y entregas o pruebas a menos de 24 horas. Crea su propio par de claves VAPID la primera vez. | Cada 5 minutos, solo si alguien activo los avisos. |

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
   - Opcional `GEMINI_MODEL` (por defecto `gemini-2.5-flash`).
4. **Secretos en Vault** para que el cron pueda llamar a las funciones (SQL Editor):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'cron_secret');
   ```
   y aplicar `0004_tareas_programadas.sql` y despues `0005_avisos.sql`. Las funciones comparan el header
   del cron con ese secreto de Vault, asi que no hay que copiarlo a ningun lado.
5. **Desplegar las funciones** desde `app/`:
   ```bash
   npx supabase functions deploy sincronizar transcribir avisos --project-ref <ref>
   ```
6. En la app, **Ajustes**: pegar la direccion de Canvas, un token nuevo con su
   fecha de vencimiento y la direccion secreta iCal del calendario del horario.
7. Cuando la primera sincronizacion salga bien, **apagar la tarea programada
   de Windows** del trabajador (`Programador de tareas` > Better Canvas).

## Pruebas

Las funciones son Deno:

```bash
cd app/supabase/functions
npx deno test --allow-env --allow-read --allow-net _shared/
npx deno check sincronizar/index.ts transcribir/index.ts avisos/index.ts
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
- El plan gratuito de Gemini puede usar lo que recibe para mejorar los
  productos de Google.
