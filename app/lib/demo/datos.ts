import { claveDia } from "@/lib/horario";

// Un semestre inventado para el modo de ejemplo. Ningun ramo, clase ni
// archivo de aqui es de una persona real.

type Fila = Record<string, unknown>;
export type TablasDemo = Record<
  | "courses" | "announcements" | "assignments" | "modules" | "module_items" | "files" | "calendar_events"
  | "worker_runs" | "sync_config" | "avisos_preferencias" | "recordings" | "transcript_segments"
  | "class_moments" | "guides" | "course_profiles" | "recording_parts",
  Fila[]
>;

export const USUARIO_DEMO = "00000000-0000-4000-8000-000000000001";
const CLASE_CALCULO = "00000000-0000-4000-8000-0000000000a1";
const CLASE_BASES = "00000000-0000-4000-8000-0000000000a2";
const CLASE_EN_PROCESO = "00000000-0000-4000-8000-0000000000a3";
const GUIA = "00000000-0000-4000-8000-0000000000b1";
const CANVAS = "https://ejemplo.instructure.com";

const MIN = 60_000;
const DIA = 24 * 60 * MIN;

const TRAMOS: [number, string | null, string][] = [
  [0, "Profe", "Ya, buenos días. La clase pasada quedamos en derivadas parciales, así que hoy vamos a ver el gradiente, que es juntar esas derivadas en un solo vector."],
  [31, "Profe", "Piensen en un cerro. En cada punto uno puede preguntarse hacia dónde tengo que caminar para subir lo más rápido posible. Esa dirección es el gradiente."],
  [68, "Estudiante", "¿Y si estoy justo en la cumbre?"],
  [74, "Profe", "Buena pregunta. En la cumbre el gradiente es cero, porque no hay ninguna dirección que suba. Eso lo vamos a usar para encontrar máximos y mínimos."],
  [112, "Profe", "Entonces, si la función es x cuadrado más y cuadrado, el gradiente es dos x coma dos y. Se deriva una vez por cada variable y se deja la otra quieta."],
  [158, "Profe", "Ojo con esto, que siempre se equivocan: el gradiente es un vector, no un número. En la prueba, si me responden un número, está malo."],
  [199, "Profe", "Pasemos a la derivada direccional. Si no quiero subir por lo más empinado, sino en otra dirección, hago el producto punto entre el gradiente y esa dirección."],
  [243, "Profe", "Pero la dirección tiene que ser un vector unitario. Hay que dividirlo por su norma antes de multiplicar."],
  [281, "Estudiante", "¿Eso entra en el control?"],
  [286, "Profe", "Sí, el control del próximo jueves llega hasta derivada direccional. Traigan calculadora y una hoja con fórmulas."],
  [322, "Profe", "Último tema, curvas de nivel. El gradiente siempre es perpendicular a la curva de nivel que pasa por ese punto."],
  [360, "Profe", "Con eso se saca la recta tangente. Hagan los ejercicios cinco al nueve de la guía, que son muy parecidos a lo que voy a preguntar."],
];

const GUIA_MD = `## Lo que se marcó en clase

- El gradiente es un **vector**, no un número. Responder un número está malo *(2:38)*.
- La dirección tiene que ser **unitaria** antes de multiplicar *(4:03)*.
- Los ejercicios 5 al 9 de la guía son parecidos a los del control *(6:00)*.

## 1. El gradiente

Junta las derivadas parciales en un solo vector:

$$\\nabla f(x, y) = \\left( \\frac{\\partial f}{\\partial x}, \\frac{\\partial f}{\\partial y} \\right)$$

**En simple:** apunta hacia donde la función sube más rápido. En una cumbre vale cero, porque nada sube.

**Ejemplo.** Si $f(x,y) = x^2 + y^2$, entonces $\\nabla f = (2x, 2y)$. En el punto $(1, 2)$ queda $(2, 4)$.

## 2. Derivada direccional

Cuánto cambia la función si caminas en la dirección $\\vec{u}$:

$$D_{\\vec{u}} f = \\nabla f \\cdot \\frac{\\vec{u}}{\\lVert \\vec{u} \\rVert}$$

| Paso | Qué hacer |
|---|---|
| 1 | Calcular el gradiente en el punto |
| 2 | Dividir la dirección por su norma |
| 3 | Producto punto entre los dos |

## 3. Curvas de nivel

El gradiente es perpendicular a la curva de nivel que pasa por el punto.

## Preguntas del estilo del control

1. Calcula $\\nabla f$ en $(1, -1)$ si $f(x,y) = x^2 y$.
2. ¿Cuánto vale la derivada direccional de esa función en la dirección $(3, 4)$?

> **Respuestas.** 1) $(2xy, x^2) = (-2, 1)$. 2) $(-2, 1) \\cdot (0{,}6,\\ 0{,}8) = -0{,}4$.
`;

export function datosDemo(ahora: Date): TablasDemo {
  const en = (ms: number) => new Date(ahora.getTime() + ms).toISOString();
  const fila = (extra: Fila) => ({ user_id: USUARIO_DEMO, ...extra });
  const RAMOS: [number, string, string][] = [
    [101, "Cálculo Multivariable", "student"],
    [102, "Bases de Datos", "student"],
    [103, "Física II", "student"],
    [104, "Probabilidades", "student"],
    [105, "Programación", "ta"],
  ];
  const partes = (n: number, listas: number) =>
    Array.from({ length: n }, (_, idx) => ({
      idx,
      status: idx < listas ? "transcrita" : idx === listas ? "procesando" : "pendiente",
      duration_s: n === 1 ? 420 : 600,
      attempts: 1,
      last_error: null,
      storage_path: `demo/${idx}.m4a`,
    }));
  const grabacion = (extra: Fila) =>
    fila({
      calendar_google_id: null,
      status: "transcrita",
      analisis_estado: "listo",
      conservar_audio: false,
      audio_borrado_at: null,
      summary_md: null,
      transcript: null,
      ...extra,
    });

  // Un jueves de la proxima semana, como dice la clase.
  let jueves = new Date(ahora.getTime() + 2 * DIA);
  while (jueves.getUTCDay() !== 4) jueves = new Date(jueves.getTime() + DIA);

  return {
    courses: RAMOS.map(([canvas_id, name, role], position) =>
      fila({ canvas_id, name, role, position, canvas_url: `${CANVAS}/courses/${canvas_id}`, drive_url: null, visible: true, activo: true }),
    ),
    calendar_events: [
      ["ahora", "Bases de Datos", "Sala 204", -25 * MIN, 55 * MIN, "clase"],
      ["tarde", "Física II", "Laboratorio 1", 150 * MIN, 230 * MIN, "clase"],
      ["manana", "Cálculo Multivariable", "Sala 301", DIA, DIA + 80 * MIN, "clase"],
      ["certamen", "Certamen Probabilidades", "Auditorio", 5 * DIA, 5 * DIA + 90 * MIN, "evaluacion"],
    ].map(([google_id, title, location, a, b, kind]) =>
      fila({ google_id, title, location, start_at: en(a as number), end_at: en(b as number), all_day: false, kind, html_link: null, description: null }),
    ),
    announcements: [
      fila({ canvas_id: 1, course_id: 101, title: "Guía 3 disponible", message_html: "<p>Ya está la <b>guía 3</b> con ejercicios de gradiente y curvas de nivel.</p>", posted_at: en(-3 * 60 * MIN), canvas_url: CANVAS, attachment_ids: [301], inicial: false, first_seen_at: en(-3 * 60 * MIN) }),
      fila({ canvas_id: 2, course_id: 103, title: "Cambio de sala", message_html: "<p>Esta semana la clase es en el laboratorio 1.</p>", posted_at: en(-DIA), canvas_url: CANVAS, attachment_ids: [], inicial: false, first_seen_at: en(-DIA) }),
    ],
    assignments: [
      fila({ canvas_id: 11, course_id: 102, name: "Tarea 2: modelo entidad relación", description_html: "<p>Diseña el modelo de una biblioteca y explica cada relación.</p>", canvas_due_at: en(2 * DIA), canvas_url: CANVAS, inicial: false, first_seen_at: en(-2 * DIA), canvas_created_at: en(-2 * DIA), unlock_at: null, entregada: false }),
      fila({ canvas_id: 12, course_id: 103, name: "Informe de laboratorio 4", description_html: "<p>Informe en grupo.</p>", canvas_due_at: en(3 * DIA), canvas_url: CANVAS, inicial: true, first_seen_at: en(-9 * DIA), canvas_created_at: en(-9 * DIA), unlock_at: null, entregada: true }),
    ],
    modules: [
      fila({ canvas_id: 201, course_id: 101, name: "Unidad 2: derivadas parciales", position: 1, unlock_at: null }),
    ],
    module_items: [
      fila({ canvas_id: 211, course_id: 101, module_id: 201, position: 1, title: "Gradiente y curvas de nivel.pdf", type: "File", file_id: 302, external_url: null, canvas_url: CANVAS }),
      fila({ canvas_id: 212, course_id: 101, module_id: 201, position: 2, title: "Guía 3.pdf", type: "File", file_id: 301, external_url: null, canvas_url: CANVAS }),
    ],
    files: [
      fila({ canvas_id: 301, course_id: 101, name: "Guía 3.pdf", size: 240_000, modified_at: en(-3 * 60 * MIN), source: "modulos", source_label: "Unidad 2: derivadas parciales", drive_url: null, canvas_url: CANVAS, inicial: false, first_seen_at: en(-3 * 60 * MIN) }),
      fila({ canvas_id: 302, course_id: 101, name: "Gradiente y curvas de nivel.pdf", size: 1_800_000, modified_at: en(-4 * DIA), source: "modulos", source_label: "Unidad 2: derivadas parciales", drive_url: null, canvas_url: CANVAS, inicial: true, first_seen_at: en(-4 * DIA) }),
    ],
    worker_runs: [fila({ id: 1, started_at: en(-12 * MIN), finished_at: en(-11 * MIN), ok: true, summary: { origen: "nube" } })],
    sync_config: [
      fila({ canvas_url: CANVAS, canvas_configurado: true, canvas_token_expira: claveDia(en(90 * DIA)), calendario_configurado: true, horario_marca: "[Horario", canvas_estado: "ok", calendario_estado: "ok", ultimo_error: null }),
    ],
    avisos_preferencias: [fila({ clases: true, anuncios: true, entregas: true })],
    recordings: [
      grabacion({
        id: CLASE_EN_PROCESO, course_id: 103, title: "Física II", started_at: en(-2 * 60 * MIN), ended_at: en(-40 * MIN),
        status: "subida", analisis_estado: null, recording_parts: partes(8, 5),
      }),
      grabacion({
        id: CLASE_CALCULO, course_id: 101, title: "Cálculo Multivariable", started_at: en(-DIA), ended_at: en(-DIA + 7 * MIN),
        summary_md: "Se vio qué es el gradiente y cómo se calcula, cómo usarlo para saber cuánto cambia una función en cualquier dirección, y su relación con las curvas de nivel.",
        transcript: TRAMOS.map(([s, h, x]) => `[${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}] ${h}: ${x}`).join("\n\n"),
        recording_parts: partes(1, 1),
      }),
      grabacion({
        id: CLASE_BASES, course_id: 102, title: "Bases de Datos", started_at: en(-6 * DIA), ended_at: en(-6 * DIA + 80 * MIN),
        summary_md: "Se pasó del modelo entidad relación a tablas, y se vio para qué sirve cada forma normal.",
        recording_parts: partes(8, 8),
      }),
    ],
    transcript_segments: [
      ...TRAMOS.map(([inicio_s, hablante, texto], n) => fila({ recording_id: CLASE_CALCULO, n, inicio_s, hablante, texto })),
      fila({ recording_id: CLASE_BASES, n: 0, inicio_s: 0, hablante: "Profe", texto: "Hoy pasamos del modelo entidad relación a tablas, y después vemos las formas normales." }),
    ],
    class_moments: (
      [
        ["tema", "Qué es el gradiente", "hoy vamos a ver el gradiente", 0, null],
        ["importante", "El gradiente es un vector, no un número", "si me responden un número, está malo", 158, null],
        ["tema", "Derivada direccional", "Pasemos a la derivada direccional", 199, null],
        ["importante", "La dirección tiene que ser unitaria", "la dirección tiene que ser un vector unitario", 243, null],
        ["fecha", "Control hasta derivada direccional", "el control del próximo jueves llega hasta derivada direccional", 286, claveDia(jueves)],
        ["tema", "Curvas de nivel", "Último tema, curvas de nivel", 322, null],
        ["importante", "Los ejercicios 5 al 9 son como los del control", "que son muy parecidos a lo que voy a preguntar", 360, null],
      ] as const
    ).map(([tipo, titulo, cita, inicio_s, fecha], n) =>
      fila({ recording_id: CLASE_CALCULO, n, course_id: 101, tipo, titulo, cita, inicio_s, fecha }),
    ),
    guides: [
      fila({ id: GUIA, course_id: 101, title: "Gradiente y derivada direccional", content_md: GUIA_MD, created_at: en(-20 * 60 * MIN), updated_at: en(-20 * 60 * MIN) }),
    ],
    course_profiles: [
      fila({ course_id: 101, profile_md: "- Explica con ejemplos cotidianos y después pasa a la fórmula.\n- Pregunta ejercicios muy parecidos a los de la guía." }),
    ],
    recording_parts: [],
  };
}
