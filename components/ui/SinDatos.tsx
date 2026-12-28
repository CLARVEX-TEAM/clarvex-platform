import { WifiOff } from "lucide-react";

/**
 * «No se pudo cargar», que NO es lo mismo que «no hay nada».
 *
 * ⚠️ Una pantalla que falla y dice «Sin recibos» le está mintiendo a la persona:
 * cree que no tiene, no que faltó señal. Todo estado vacío que venga de una
 * consulta enseña esto cuando la consulta falló.
 */
export function SinDatos({ que, onReintentar }: { que: string; onReintentar?: () => void }) {
  return (
    <div role="status" className="py-2">
      <p className="flex items-center gap-2 font-semibold text-ink"><WifiOff size={16} aria-hidden className="shrink-0 text-muted" /> No se pudo cargar {que}</p>
      <p className="mt-1.5 text-sm text-muted">Revisa tu señal. Cuando cargue una vez, se guarda en tu teléfono para verlo sin conexión.</p>
      {onReintentar ? <button type="button" onClick={onReintentar} className="tappable mt-1 min-h-11 text-sm font-semibold text-volt">Reintentar</button> : null}
    </div>
  );
}
