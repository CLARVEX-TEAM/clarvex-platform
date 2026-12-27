import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { esJornadaLaboral, shiftSummary } from "@/lib/my-day";

export type DiaSiguiente = { fecha: string; turno: { status: string; start: string | null; end: string | null } | null };

const dia = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", timeZone: "UTC" });

/**
 * Los turnos que siguen a mañana, al pie de su tarjeta.
 *
 * ⚠️ Un día sin horario dice «Sin horario todavía», nunca «Descansas»: es la
 * misma regla que la tarjeta de mañana.
 */
export function DiasSiguientes({ dias, linea }: { dias?: DiaSiguiente[]; linea: string }) {
  if (!dias?.length) return null;
  return (
    <div className={`mt-5 border-t pt-2 ${linea}`}>
      <ul>
        {dias.map(({ fecha, turno }) => (
          <li key={fecha} className="flex min-h-10 items-center justify-between gap-3 text-sm">
            <span className="opacity-70 first-letter:uppercase">{dia.format(new Date(`${fecha}T00:00:00Z`)).replace(",", "")}</span>
            <span className="text-right font-semibold tabular-nums">{texto(turno)}</span>
          </li>
        ))}
      </ul>
      <Link href="/horarios" className="-mb-2 flex min-h-11 items-center gap-1 text-sm font-semibold">
        Ver mi horario <ChevronRight size={16} aria-hidden />
      </Link>
    </div>
  );
}

function texto(turno: DiaSiguiente["turno"]): string {
  if (!turno) return "Sin horario todavía";
  if (!esJornadaLaboral(turno.status)) return shiftSummary({ ...turno, zone: null });
  const horas = [turno.start, turno.end].filter(Boolean).join(" – ");
  if (turno.status === "INVENTORY") return horas ? `Conteo · ${horas}` : "Conteo";
  return horas || "Sin hora capturada";
}
