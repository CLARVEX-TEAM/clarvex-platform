"use client";

import { DeskConteos } from "@/components/desktop/DeskConteos";
import { ConteosListView } from "@/components/conteos/ConteosList";

export default function EscritorioConteosPage() {
  return <ConteosListView desktop DesktopList={DeskConteos} />;
}
