"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { fetchAppData, type AppData } from "@/lib/app-data";

export function PendingHistory({ cursor, setData }: {
  cursor?: string | null;
  setData: Dispatch<SetStateAction<AppData | null>>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  if (!cursor) return null;
  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(false);
    try {
      const page = await fetchAppData({ scope: "pendings", before: cursor });
      setData(prev => {
        if (!prev || prev.nextPendingCursor !== cursor) return prev;
        const ids = new Set(prev.pendings.map(p => p.id));
        return { ...prev, nextPendingCursor: page.nextPendingCursor,
          pendings: [...prev.pendings, ...page.pendings.filter(p => !ids.has(p.id))] };
      });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <button type="button" disabled={loading} onClick={() => void more()} className="w-full py-3 text-sm font-semibold text-volt">
      {loading ? "Cargando historial…" : error ? "No se cargó el historial. Reintentar" : "Ver más pendientes completados"}
    </button>
  );
}
