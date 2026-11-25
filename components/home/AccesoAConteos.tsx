import Link from "next/link";
import { Boxes, ChevronRight } from "lucide-react";

export function AccesoAConteos() {
  return (
    <Link href="/conteos" className="flex min-h-20 items-center gap-4 rounded-2xl bg-ink p-5 text-card">
      <Boxes size={24} aria-hidden />
      <span className="flex-1">
        <span className="block text-lg font-semibold">Entrar a conteos</span>
        <span className="text-sm opacity-80">Inventario y marbetes</span>
      </span>
      <ChevronRight size={18} aria-hidden />
    </Link>
  );
}
