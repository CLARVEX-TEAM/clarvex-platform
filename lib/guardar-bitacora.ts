import { writeAppData } from "./app-data";
import type { LogEntry } from "./types";

export type ProgresoRegistro = { clave: string; registro?: LogEntry; comentarioGuardado?: boolean };
type Borrador = { category: string; description: string; comment: string; evidence: File | null; evidenceNote: string };

/** Cada paso conserva su clave si se pierde la respuesta. Una foto fallida
 * no vuelve a crear ni el registro ni el comentario ya confirmados. */
export async function guardarRegistro(
  { category, description, comment, evidence, evidenceNote }: Borrador,
  anterior: ProgresoRegistro | null,
  avanzar: (progreso: ProgresoRegistro) => void
) {
  let progreso = anterior ?? { clave: crypto.randomUUID() };
  const headers = (paso: string) => ({
    "Idempotency-Key": `${progreso.clave}:${paso}`, "Content-Type": "application/json"
  });
  avanzar(progreso);
  let fallo = "No se confirmó el registro. Reintenta para comprobarlo.";
  try {
    let registro = progreso.registro;
    if (!registro) {
      const response = await writeAppData("logs", "/api/logs", {
        method: "POST", headers: headers("registro"), body: JSON.stringify({ category, description })
      });
      const payload = await response.json() as { logEntry?: LogEntry; error?: string };
      if (!response.ok || !payload.logEntry) {
        fallo = payload.error ?? fallo;
        throw new Error(fallo);
      }
      registro = payload.logEntry;
      progreso = { ...progreso, registro };
      avanzar(progreso);
    }
    if (comment.trim() && !progreso.comentarioGuardado) {
      fallo = "Registro guardado. Falta confirmar el comentario.";
      const response = await fetch("/api/comments", {
        method: "POST", headers: headers("comentario"), body: JSON.stringify({ logEntryId: registro.id, body: comment })
      });
      if (!response.ok) throw new Error(fallo);
      progreso = { ...progreso, comentarioGuardado: true };
      avanzar(progreso);
    }
    if (evidence) {
      fallo = "Registro guardado. Falta confirmar la foto. Reintenta o elige otra imagen.";
      const form = new FormData();
      form.set("files", evidence);
      form.set("note", evidenceNote);
      form.set("logEntryId", registro.id);
      const response = await fetch("/api/evidences/upload", {
        method: "POST", headers: { "Idempotency-Key": `${progreso.clave}:foto` }, body: form
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.error) fallo = `Registro guardado. ${body.error}`;
        throw new Error(fallo);
      }
    }
    return registro;
  } catch {
    throw new Error(fallo);
  }
}
