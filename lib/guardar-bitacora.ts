import { writeAppData } from "./app-data";
import type { LogEntry } from "./types";

type Borrador = { category: string; description: string; comment: string; evidence: File | null; evidenceNote: string };
export type ProgresoRegistro = {
  clave: string;
  registro?: LogEntry;
  comentarioGuardado?: boolean;
  registroPendiente?: Pick<Borrador, "category" | "description">;
  comentarioPendiente?: string;
  fotoPendiente?: { evidence: File; evidenceNote: string };
};

export function camposBitacora(progreso: ProgresoRegistro | null, enviando: boolean) {
  return {
    registroBloqueado: enviando || Boolean(progreso?.registro || progreso?.registroPendiente),
    comentarioBloqueado: enviando || Boolean(progreso?.comentarioGuardado || progreso?.comentarioPendiente),
    fotoBloqueada: enviando || Boolean(progreso?.fotoPendiente),
    reintentar: Boolean(progreso?.registroPendiente || progreso?.comentarioPendiente || progreso?.fotoPendiente)
  };
}

// Estos rechazos ocurren antes de reservar la clave. Una desconexión, un
// conflicto en curso o un error del servidor no garantizan que no se escribió.
function rechazoDeValidacion(response: Response) {
  return [400, 413, 415, 422].includes(response.status);
}

/** Cada reintento conserva la clave Y el contenido del paso sin confirmar.
 * Los pasos todavía no enviados se pueden editar de forma independiente. */
export async function guardarRegistro(
  { category, description, comment, evidence, evidenceNote }: Borrador,
  anterior: ProgresoRegistro | null,
  avanzar: (progreso: ProgresoRegistro) => void
) {
  let progreso: ProgresoRegistro = anterior ?? { clave: crypto.randomUUID() };
  const headers = (paso: string) => ({
    "Idempotency-Key": `${progreso.clave}:${paso}`, "Content-Type": "application/json"
  });
  let fallo = "No se confirmó el registro. Reintenta con el texto original.";
  try {
    let registro = progreso.registro;
    if (!registro) {
      const datos = progreso.registroPendiente ?? { category, description };
      progreso = { ...progreso, registroPendiente: datos };
      const response = await writeAppData("logs", "/api/logs", {
        method: "POST", headers: headers("registro"), body: JSON.stringify(datos)
      });
      if (rechazoDeValidacion(response)) {
        progreso = { ...progreso, registroPendiente: undefined };
        fallo = "Revisa la categoría y la descripción del registro.";
      }
      const payload = await response.json() as { logEntry?: LogEntry; error?: string };
      if (!response.ok || !payload.logEntry?.id) {
        fallo = payload.error ?? fallo;
        throw new Error(fallo);
      }
      registro = payload.logEntry;
      progreso = { ...progreso, registro, registroPendiente: undefined };
      avanzar(progreso);
    }

    const texto = progreso.comentarioPendiente ?? comment;
    if (texto.trim() && !progreso.comentarioGuardado) {
      fallo = "Registro guardado. Reintenta para confirmar el comentario original.";
      progreso = { ...progreso, comentarioPendiente: texto };
      const response = await fetch("/api/comments", {
        method: "POST", headers: headers("comentario"), body: JSON.stringify({ logEntryId: registro.id, body: texto })
      });
      if (!response.ok) {
        if (rechazoDeValidacion(response)) {
          progreso = { ...progreso, comentarioPendiente: undefined };
          const body = await response.json().catch(() => null);
          fallo = `Registro guardado. ${body?.error ?? "Revisa el comentario."}`;
        }
        throw new Error(fallo);
      }
      progreso = { ...progreso, comentarioGuardado: true, comentarioPendiente: undefined };
      avanzar(progreso);
    }

    const foto = progreso.fotoPendiente ?? (evidence && { evidence, evidenceNote });
    if (foto) {
      fallo = "Registro guardado. Reintenta para confirmar la foto original.";
      const form = new FormData();
      form.set("files", foto.evidence);
      form.set("note", foto.evidenceNote);
      form.set("logEntryId", registro.id);
      progreso = { ...progreso, fotoPendiente: foto };
      const response = await fetch("/api/evidences/upload", {
        method: "POST", headers: { "Idempotency-Key": `${progreso.clave}:foto` }, body: form
      });
      if (!response.ok) {
        if (rechazoDeValidacion(response)) {
          progreso = { ...progreso, fotoPendiente: undefined };
          fallo = "Registro guardado. Revisa la imagen y su nota.";
        }
        const body = await response.json().catch(() => null);
        if (body?.error) fallo = `Registro guardado. ${body.error}`;
        throw new Error(fallo);
      }
    }
    return registro;
  } catch {
    avanzar(progreso);
    throw new Error(fallo);
  }
}
