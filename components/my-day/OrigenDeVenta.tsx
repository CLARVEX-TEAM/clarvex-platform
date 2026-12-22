import { Clock3 } from "lucide-react";

/** «Power BI · datos: 8:05 p.m. · leído: 8:33 p.m.» Sin venta capturada no pinta nada. */
export function OrigenDeVenta({ texto, className = "" }: { texto?: string | null; className?: string }) {
  if (!texto) return null;
  return (
    <p className={`flex items-start gap-1.5 text-xs text-muted ${className}`}>
      <Clock3 size={13} aria-hidden="true" className="mt-px shrink-0" />
      <span>Última actualización: {texto}</span>
    </p>
  );
}
