import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacidad - Better Canvas",
};

export default function PrivacidadPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 bg-fondo px-6 py-12 text-sm leading-6 text-texto">
      <h1 className="text-2xl font-semibold text-texto">
        Política de privacidad
      </h1>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-texto">Qué datos usa</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Tu cuenta de Google (nombre, correo e identificador) para iniciar
            sesión.
          </li>
          <li>
            Contenido de tus cursos de Canvas (anuncios, tareas, módulos y
            nombres de archivos), que se obtiene con tu propio token de Canvas y
            solo en modo lectura.
          </li>
          <li>
            Metadatos de archivos de tu Google Drive (nombre, carpeta y enlace),
            solo para enlazar cada archivo del curso con su copia en Drive. No
            se lee ni se modifica el contenido de tus archivos.
          </li>
          <li>
            Tu horario de Google Calendar (clases y evaluaciones), leído desde
            la dirección secreta en formato iCal que tú mismo pegas en Ajustes.
          </li>
          <li>
            Las grabaciones de audio de clases que tú decides grabar, su
            transcripción y su resumen, y las guías que guardas.
          </li>
          <li>
            Tu horario de los próximos días queda además en tu teléfono, para
            poder grabar sin señal, hasta que cierras sesión.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-texto">Cómo se guardan</h2>
        <p>
          Los datos se guardan en una base de datos asociada a tu cuenta, y cada
          usuario solo puede leer sus propias filas. El token de Canvas y la
          dirección del calendario se guardan en el servidor y el navegador no
          puede volver a leerlos. Los audios se guardan en un almacenamiento
          privado al que solo tu cuenta tiene acceso, y se borran solos 21 días
          después de la clase, salvo los que pidas guardar y los que grabaste
          antes de que existiera este plazo.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-texto">Con quién se comparten</h2>
        <p>
          Los datos no se venden ni se usan para publicidad. Los audios de
          clases y sus transcripciones se envían a la API de Gemini de Google
          para transcribirlos y resumirlos; en su plan gratuito, Google puede
          usar lo que recibe para mejorar sus productos. Pide permiso antes de
          grabar una clase. El uso de datos recibidos de las APIs de Google
          cumple con la Google API Services User Data Policy, incluidos los
          requisitos de uso limitado.
        </p>
        <p>
          Si conectas Claude en Ajustes, Claude puede leer tus ramos, tu horario,
          tus transcripciones y el texto de tu material cuando se lo pides, y
          guardar guías. No recibe tus audios ni tu token de Canvas, y puedes
          desconectarlo cuando quieras.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-texto">Cómo borrarlos</h2>
        <p>
          Cada clase y cada guía se eliminan desde su propia página. También
          puedes revocar el acceso de la app en la configuración de seguridad de
          tu cuenta de Google y pedir el borrado de todos tus datos abriendo un
          issue en el{" "}
          <a
            href="https://github.com/Mati3939/canvas-downloader"
            className="text-acento underline"
          >
            repositorio del proyecto
          </a>
          .
        </p>
      </section>

      <Link href="/acerca" className="text-acento underline">
        Volver
      </Link>
    </main>
  );
}
