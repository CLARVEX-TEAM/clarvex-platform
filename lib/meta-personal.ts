type PerfilDeCuota = { hasSalesTarget?: boolean };

export function participaEnCuota(persona: PerfilDeCuota): boolean {
  return persona.hasSalesTarget !== false;
}

export function sinMetaPorId(personas: Array<PerfilDeCuota & { id: string }>): Set<string> {
  return new Set(personas.filter(persona => !participaEnCuota(persona)).map(persona => persona.id));
}
