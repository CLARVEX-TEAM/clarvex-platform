import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as attendance from "../lib/attendance";
import * as entrada from "../lib/attendance-capture-entry";
import * as vista from "../lib/attendance-view";
import * as empleados from "../lib/employee-match";
import * as banco from "../lib/hours-balance";
import * as quincena from "../lib/quincena";
import * as cierres from "../lib/report-deadlines";

type Fila = { userId: string; date: Date; status: string; minutesLate: number; entryText: string | null; arrivedAt?: string | null; minutesBalance?: number };
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const retardo = (d: string): Fila => ({ userId: "u1", date: dia(d), status: "LATE", minutesLate: 20, entryText: null });

// Ejecuta los módulos reales; solo se sustituye la base.
function tienda(filas: Fila[]) {
  const prisma = {
    user: { findMany: async () => [{ id: "u1", employeeNumber: "100", employeeNumberAliases: [] }] },
    schedule: { findMany: async () => [] },
    shiftRequest: { findMany: async () => [] },
    attendance: {
      findMany: async ({ where }: { where: { date: { in?: Date[]; gte?: Date; lt?: Date }; status?: { in: string[] } } }) =>
        filas.filter((f) => where.date.in
          ? where.date.in.some((d) => +d === +f.date)
          : f.date >= where.date.gte! && f.date < where.date.lt! && where.status!.in.includes(f.status))
          .sort((a, b) => +a.date - +b.date),
      upsert: async ({ create }: { create: Fila }) => {
        const i = filas.findIndex((f) => +f.date === +create.date);
        if (i >= 0) filas[i] = create; else filas.push(create);
      }
    }
  };
  const deps: Record<string, unknown> = {
    "@/lib/prisma": { prisma }, "@/lib/attendance": attendance, "@/lib/attendance-capture-entry": entrada,
    "@/lib/attendance-sync": { expectedEntry: attendance.expectedEntry }, "@/lib/employee-match": empleados,
    "@/lib/hours-balance": banco, "@/lib/quincena": quincena, "@/lib/report-deadlines": cierres
  };
  const cargar = (archivo: string) => {
    const exports: Record<string, unknown> = {};
    const code = ts.transpileModule(readFileSync(archivo, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(code, { exports, Date, require: (id: string) => { assert.ok(id in deps, id); return deps[id]; } });
    return exports;
  };
  deps["@/lib/retardos-del-mes"] = cargar("lib/retardos-del-mes.ts");
  const { captureAttendance } = cargar("lib/attendance-capture.ts") as typeof import("../lib/attendance-capture");
  return {
    filas,
    // Se copia a este contexto: los objetos del módulo aislado no comparan igual.
    guardar: async (extra: Partial<entrada.AttendanceCaptureEntry> = {}) =>
      JSON.parse(JSON.stringify(await captureAttendance("s1", [{ employeeNumber: "100", date: "2026-12-16", arrivedAt: "10:50", ...extra }]))) as { ok: boolean; errors?: string[] },
    hoy: () => filas.find((f) => +f.date === +dia("2026-12-16"))
  };
}

test("al tercer retardo del mes se puede registrar la falta, y conserva la hora de llegada", async () => {
  const t = tienda([retardo("2026-12-08"), retardo("2026-12-10")]);
  assert.equal((await t.guardar({ sentHome: true })).ok, true);
  const { status, arrivedAt, entryText, minutesBalance } = t.hoy()!;
  assert.deepEqual({ status, arrivedAt, entryText, minutesBalance }, { status: "ABSENT", arrivedAt: "10:50", entryText: attendance.TEXTO_REGRESO, minutesBalance: 0 });
});

test("⚠️ el servidor rechaza la falta si no es su tercer retardo, y no guarda nada", async () => {
  const t = tienda([retardo("2026-12-08")]);
  const r = await t.guardar({ sentHome: true });
  assert.equal(r.ok, false);
  assert.match(r.errors![0], /lleva 1 retardo en el mes/);
  assert.equal(t.hoy(), undefined);
});

test("los retardos de otro mes retail o de días posteriores no cuentan", async () => {
  const t = tienda([retardo("2026-11-10"), retardo("2026-11-12"), retardo("2026-12-17"), retardo("2026-12-18")]);
  assert.match((await t.guardar({ sentHome: true })).errors![0], /lleva 0 retardos/);
});

test("no se puede poner a quien llegó a tiempo", async () => {
  const t = tienda([retardo("2026-12-08"), retardo("2026-12-10")]);
  assert.match((await t.guardar({ sentHome: true, arrivedAt: "10:40" })).errors![0], /llegó a tiempo/);
});

test("los juntó ayer y se le regresa hoy: falta sin hora de llegada", async () => {
  const t = tienda([retardo("2026-12-09"), retardo("2026-12-11"), retardo("2026-12-15")]);
  assert.equal((await t.guardar({ sentHome: true, arrivedAt: null })).ok, true);
  const { status, arrivedAt, entryText } = t.hoy()!;
  assert.deepEqual({ status, arrivedAt, entryText }, { status: "ABSENT", arrivedAt: null, entryText: attendance.TEXTO_REGRESO });
  // Volver a guardar la fila tal cual no la pierde; «no fue» sí la quita.
  await t.guardar({ arrivedAt: null, entryText: attendance.TEXTO_REGRESO });
  assert.equal(t.hoy()!.entryText, attendance.TEXTO_REGRESO);
  await t.guardar({ arrivedAt: null, sentHome: false });
  assert.equal(t.hoy()!.entryText, null);
});

test("sin hora hacen falta los 3 ya juntos, con 2 no alcanza", async () => {
  const t = tienda([retardo("2026-12-09"), retardo("2026-12-11")]);
  assert.match((await t.guardar({ sentHome: true, arrivedAt: null })).errors![0], /lleva 2 retardos/);
});

test("⚠️ los mismos 3 retardos no cuestan dos días", async () => {
  const regreso: Fila = { userId: "u1", date: dia("2026-12-12"), status: "ABSENT", minutesLate: 0, entryText: attendance.TEXTO_REGRESO };
  const t = tienda([retardo("2026-12-08"), retardo("2026-12-09"), retardo("2026-12-11"), regreso]);
  assert.match((await t.guardar({ sentHome: true, arrivedAt: null })).errors![0], /retardo nuevo/);
  t.filas.push(retardo("2026-12-15"));
  assert.equal((await t.guardar({ sentHome: true, arrivedAt: null })).ok, true);
});

test("con 3 retardos la falta NO sale sola: sin contestar sigue siendo retardo", async () => {
  const t = tienda([retardo("2026-12-08"), retardo("2026-12-10"), retardo("2026-12-11")]);
  await t.guardar();
  assert.equal(t.hoy()!.status, "LATE");
});

test("registrar la salida no borra la falta, y contestar «retardo» sí la quita", async () => {
  const t = tienda([retardo("2026-12-08"), retardo("2026-12-10")]);
  await t.guardar({ sentHome: true });
  await t.guardar({ leftAt: "11:05" });
  assert.equal(t.hoy()!.status, "ABSENT");
  assert.equal(t.hoy()!.entryText, attendance.TEXTO_REGRESO);
  await t.guardar({ latePermission: false });
  assert.equal(t.hoy()!.status, "LATE");
  assert.equal(t.hoy()!.entryText, null);
});

test("el reporte la cuenta como una falta, no como retardo, y dice por qué", () => {
  const registro = { id: "1", userId: "u1", date: "2026-12-16", expectedAt: "10:30", expectedLeaveAt: "21:00", arrivedAt: "10:50", leftAt: null, minutesLate: 20, minutesBalance: 0, status: "ABSENT" as const, entryText: attendance.TEXTO_REGRESO, source: "MANUAL", note: null };
  const { absences, lates } = vista.totalsFor([registro]);
  assert.deepEqual({ absences, lates }, { absences: 1, lates: 0 });
  assert.match(vista.incidentsFor([registro])[0].detail, /Se regresó por 3 retardos, llegó 10:50/);
});

test("falta por retardos y permiso a la vez se contradicen", () => {
  assert.equal(entrada.normalizeAttendanceEntry({ employeeNumber: "1", date: "2026-12-16", arrivedAt: "10:50", sentHome: true, latePermission: true }).ok, false);
});
