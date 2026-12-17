import assert from "node:assert/strict";
import { test } from "node:test";
import { adaptarPagina, adaptarPosiciones } from "../retool/acceso-siete/plantilla";

const acceso = `<Form id="LoginForm" requireValidation={true}>
  <Text id="FormTitle" value="### Inicia sesión" />
  <Button id="LoginWithGoogleButton"><Event event="click" method="openUrl" /></Button>
  <Text id="text1" value="O" />
  <Text id="text2" value="/auth/login" />
  <TextInput id="EmailInput" required={true} patternType="email" />
  <PasswordInput id="PasswordInput" required={true} minLength="8" />
  <Button id="formButton1" submit={true} submitTargetId="LoginForm" />
  <Alert id="ErrorAlert" hidden="{{ !login.error }}" />
  <Event id="test" event="submit" pluginId="login" />
</Form>`;

test("La tienda abre el correo a petición, conserva los eventos y deja el respaldo accesible", () => {
  const pagina = adaptarPagina(acceso, "¡Qué gusto verte!");
  assert.match(pagina, /<ToggleButton\s+id="accesoCorreo"[\s\S]*?value=\{false\}/);
  assert.equal(pagina.match(/hidden="{{ !accesoCorreo.value }}"/g)?.length, 3);
  assert.ok(pagina.includes('hidden="{{ !accesoCorreo.value || !login.error }}"'));
  assert.deepEqual(pagina.match(/<Event[^>]+>/g), acceso.match(/<Event[^>]+>/g));
  assert.ok(pagina.includes('required={true} minLength="8"'));
  assert.ok(pagina.includes('required={true} patternType="email"'));
  assert.ok(pagina.includes('submit={true} submitTargetId="LoginForm"'));
  assert.ok(pagina.includes('<Text id="text2" value="/auth/login" />'));
  assert.equal(pagina.match(/id="text2"/g)?.length, 1);
  assert.ok(pagina.indexOf("formButton1") < pagina.indexOf("/auth/login"));
  assert.throws(() => adaptarPagina(pagina, "Segundo intento"));
});

test("La tienda rechaza un origen ambiguo o sin acceso alternativo", () => {
  assert.throws(() => adaptarPagina(acceso.replace("/auth/login", ""), "Título"));
  assert.throws(() => adaptarPagina(acceso + '<Text id="text1" />', "Título"));
  assert.throws(() => adaptarPagina(acceso.replaceAll("PasswordInput", "Otro"), "Título"));
});

test("El botón de correo usa el ancho del formulario y recuperación queda al final", () => {
  const origen = {
    text1: { container: "LoginForm", width: 2, row: 2.6, col: 5 },
    text2: { container: "LoginForm", row: 3.6 },
    ErrorAlert: { row: 7.6, height: 1 },
    EmailInput: { row: 4.2 }
  };
  const nueva = JSON.parse(adaptarPosiciones(JSON.stringify(origen)));
  assert.equal(nueva.accesoCorreo.width, 12);
  assert.equal(nueva.accesoCorreo.col, 0);
  assert.equal(nueva.text1, undefined);
  assert.ok(nueva.text2.row >= 8.6);
  assert.deepEqual(nueva.EmailInput, origen.EmailInput);
  assert.throws(() => adaptarPosiciones("{}"));
});

test("Actualizar La tienda solo sustituye el título y conserva las posiciones", () => {
  const actual = adaptarPagina(acceso, "correo-abierto");
  assert.equal(adaptarPagina(actual, "noche-tienda"), actual.replace("correo-abierto", "noche-tienda"));
  const posiciones = JSON.stringify({ accesoCorreo: { container: "LoginForm" }, text1: {} });
  assert.equal(adaptarPosiciones(posiciones), posiciones);
});
