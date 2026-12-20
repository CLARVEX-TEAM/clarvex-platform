import assert from "node:assert/strict";
import test from "node:test";
import { decidirSobreCorte, numeroPowerBi, planPowerBi, type LecturaPowerBi } from "../lib/ventas-powerbi";

const people = [
  { id: "u1", name: "JAZMIN CASTRO ZUÑIGA", employeeNumber: "101" },
  { id: "u2", name: "WAIRA ZITLALI POPOCA", employeeNumber: "102" },
  { id: "u3", name: "ALONSO TREVIÑO", employeeNumber: "103" },
  { id: "u4", name: "ITZEL SAIDY REYES BAUTISTA", employeeNumber: "104" },
  { id: "u5", name: "JESUS ADRIAN HERNANDEZ LUNA", employeeNumber: "105" }
];

// El informe del 19 de diciembre de 2026, tal como lo pinta Power BI.
const lectura19: LecturaPowerBi = {
  storeId: "tienda",
  date: "2026-12-19",
  traffic: "1.130",
  rows: [
    { employee: "ITZEL SAIDY REYES", quantity: "17", sales: "$17.674", transaction: "7" },
    { employee: "WAIRA ZITLALI POPOCA", quantity: "46", sales: "$47.552", transaction: "19" },
    { employee: "EMPLOYEE DEFAULT", quantity: "-2", sales: "($2.171)", transaction: "-1" },
    { employee: "JAZMIN CASTRO ZUÑIGA", quantity: "54", sales: "$50.538", transaction: "30" },
    { employee: "JESUS ADRIAN HERNANDEZ", quantity: "19", sales: "$20.937", transaction: "12" },
    { employee: "EDUARDO ALONSO TREVIÑO", quantity: "39", sales: "$46.948", transaction: "26" },
    { employee: "Total", quantity: "173", sales: "$181.479", transaction: "93" }
  ]
};

test("lee los números como los pinta Power BI en español", () => {
  assert.equal(numeroPowerBi("$1.165.983"), 1165983);
  assert.equal(numeroPowerBi("($2.171)"), -2171);
  assert.equal(numeroPowerBi("1.130"), 1130);
  assert.equal(numeroPowerBi("$1.049,01"), 1049.01);
  assert.equal(numeroPowerBi("-20"), -20);
  assert.equal(numeroPowerBi("(En blanco)"), null);
  assert.equal(numeroPowerBi(""), null);
});

// El 20 de diciembre de 2026 el navegador de OpenBot enseñó el informe en
// inglés y «$9,860» se guardó como $9.86.
test("lee también el formato en inglés", () => {
  assert.equal(numeroPowerBi("$9,860"), 9860);
  assert.equal(numeroPowerBi("$1,165,983"), 1165983);
  assert.equal(numeroPowerBi("($2,171)"), -2171);
  assert.equal(numeroPowerBi("1,130"), 1130);
  assert.equal(numeroPowerBi("$1,049.01"), 1049.01);
  assert.equal(numeroPowerBi("2.42"), 2.42);
  assert.equal(numeroPowerBi("9,86"), 9.86);
  assert.equal(numeroPowerBi("68"), 68);
  assert.equal(numeroPowerBi("1,2,3"), null);
});

test("empareja a cada quien aunque Power BI escriba el nombre distinto", () => {
  const plan = planPowerBi(lectura19, people, new Map());
  const porNumero = new Map(plan.entries.map((e) => [e.employeeNumber, e]));
  assert.equal(plan.entries.length, 5);
  assert.equal(porNumero.get("103")?.dailySales, 46948);
  assert.equal(porNumero.get("104")?.transactions, 7);
  assert.equal(porNumero.get("105")?.pieces, 19);
  assert.deepEqual(plan.avisos, []);
});

test("ignora EMPLOYEE DEFAULT y la fila de total", () => {
  const plan = planPowerBi(lectura19, people, new Map());
  const venta = plan.entries.reduce((s, e) => s + Number(e.dailySales), 0);
  assert.equal(venta, 183649);
});

test("conserva la meta del día: sin ella la captura la dejaría en cero", () => {
  const plan = planPowerBi(lectura19, people, new Map([["101", 41000.5]]));
  assert.equal(plan.entries.find((e) => e.employeeNumber === "101")?.dailyGoal, 41000.5);
  assert.equal(plan.entries.find((e) => e.employeeNumber === "102")?.dailyGoal, 0);
});

test("manda el tráfico de la tienda", () => {
  const plan = planPowerBi(lectura19, people, new Map());
  assert.deepEqual(plan.traffic, [{ date: "2026-12-19", value: 1130 }]);
});

test("quien no está en la plantilla se avisa y no se guarda", () => {
  const plan = planPowerBi({
    ...lectura19,
    rows: [{ employee: "CESAR ALEJANDRO SANTOYO", quantity: "-1", sales: "($344)", transaction: "-1" }]
  }, people, new Map());
  assert.equal(plan.entries.length, 0);
  assert.match(plan.avisos[0], /SANTOYO/);
});

test("cifras ilegibles no se guardan", () => {
  const plan = planPowerBi({
    ...lectura19,
    rows: [{ employee: "JAZMIN CASTRO ZUÑIGA", quantity: "(En blanco)", sales: "(En blanco)", transaction: "(En blanco)" }]
  }, people, new Map());
  assert.equal(plan.entries.length, 0);
  assert.match(plan.avisos[0], /ilegibles/);
});

test("sin tráfico no se toca el tráfico", () => {
  const plan = planPowerBi({ ...lectura19, traffic: "(En blanco)" }, people, new Map());
  assert.deepEqual(plan.traffic, []);
});

// Lo que pasó el 20 de diciembre de 2026: corte a media jornada de $102,139 y
// Power BI siguió sumando venta que nunca llegó a Clarvex.
const filaVenta = (employeeNumber: string, dailySales: number) =>
  ({ employeeNumber, date: "2026-12-20", dailySales, transactions: 1, pieces: 1, dailyGoal: 0 });

test("con corte, Power BI escribe si su venta lo supera", () => {
  const actuales = new Map([["101", 16528], ["102", 31867], ["103", 39764]]);
  const decision = decidirSobreCorte(
    [filaVenta("101", 30000), filaVenta("102", 45000), filaVenta("103", 50000)],
    102138.92,
    actuales
  );
  assert.equal(decision.aplicar, true);
  assert.equal(decision.aplicar && decision.entries.length, 3);
});

test("con corte, un total igual o menor no escribe: manda el POS", () => {
  const decision = decidirSobreCorte([filaVenta("101", 60000), filaVenta("102", 42139)], 102138.92, new Map());
  assert.equal(decision.aplicar, false);
  // Unos pesos arriba por el redondeo de Power BI tampoco cuentan como venta nueva.
  assert.equal(decidirSobreCorte([filaVenta("101", 102145)], 102138.92, new Map()).aplicar, false);
});

test("con corte, nunca baja a quien Power BI trae por debajo", () => {
  const actuales = new Map([["101", 40000], ["102", 10000]]);
  const decision = decidirSobreCorte([filaVenta("101", 35000), filaVenta("102", 90000)], 50000, actuales);
  assert.equal(decision.aplicar, true);
  if (!decision.aplicar) return;
  assert.deepEqual(decision.entries.map((e) => e.employeeNumber), ["102"]);
  assert.deepEqual(decision.conservadas, ["101"]);
});
