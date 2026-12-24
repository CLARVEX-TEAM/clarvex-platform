/**
 * Nieva sobre la pantalla y la nieve se junta: encima de la barra de abajo en la app, al
 * pie de la ventana en Clarvex One. Al tocar la barra se sacude la de ese lado.
 *
 * Nieva poco más de un minuto cada vez que se abre y luego el lienzo se queda quieto con
 * lo acumulado: a 30 cuadros y con fin, para no gastar batería.
 *
 * Sin React ni alias a propósito: Clarvex One lleva la misma copia en
 * `frontend/utils/nevada.ts`. Cambiar las dos.
 */
type Copo = { x: number; y: number; r: number; v: number; fase: number };
type Terron = { x: number; y: number; vx: number; vy: number; r: number };
type Suelo = { x: number; y: number; ancho: number; radio: number };

const DURACION = 75;
const LLENADO = 45;
const COLUMNA = 3;

const entre = (min: number, valor: number, max: number) => Math.min(max, Math.max(min, valor));

/** `barra`: donde se posa. Sin ella, al pie de la ventana. Devuelve cómo pararla. */
export function nevar(lienzo: HTMLCanvasElement, barra: HTMLElement | null): () => void {
  const ctx = lienzo.getContext("2d");
  if (!ctx) return () => {};
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let w = 0;
  let h = 0;
  let suelo: Suelo = { x: 0, y: 0, ancho: 0, radio: 0 };
  let alturas = new Float32Array(0);
  let topes = new Float32Array(0);
  let copos: Copo[] = [];
  let terrones: Terron[] = [];
  let aporte = 0;
  let cuadro = 0;
  let antes = 0;
  let reloj = 0;
  let hasta = DURACION;
  let revisar = 0;
  let oculta = false;

  /** Cuánto baja el borde de arriba en las esquinas redondas de la barra. */
  const caida = (dx: number) => {
    const d = Math.max(0, Math.min(dx, suelo.ancho - dx));
    if (!suelo.radio || d >= suelo.radio) return 0;
    return suelo.radio - Math.sqrt(Math.max(0, suelo.radio ** 2 - (suelo.radio - d) ** 2));
  };

  function medir() {
    w = window.innerWidth;
    h = window.innerHeight;
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    if (lienzo.width !== Math.round(w * escala) || lienzo.height !== Math.round(h * escala)) {
      lienzo.width = Math.round(w * escala);
      lienzo.height = Math.round(h * escala);
    }
    ctx!.setTransform(escala, 0, 0, escala, 0, 0);
    const caja = barra?.getBoundingClientRect();
    suelo = caja
      ? { x: caja.left, y: caja.top, ancho: caja.width, radio: Math.min(caja.height / 2, parseFloat(getComputedStyle(barra!).borderTopLeftRadius) || 0) }
      : { x: 0, y: h, ancho: w, radio: 0 };
    const total = Math.max(2, Math.ceil(suelo.ancho / COLUMNA) + 1);
    if (total === alturas.length) return;
    const previas = alturas;
    alturas = new Float32Array(total);
    topes = new Float32Array(total);
    const alto = barra ? 12 : w < 768 ? 13 : 24;
    for (let i = 0; i < total; i++) {
      const dx = i * COLUMNA;
      const orilla = suelo.radio ? entre(0, (Math.min(dx, suelo.ancho - dx) - suelo.radio * 0.3) / (suelo.radio * 1.1), 1) : 1;
      // Montoncitos desiguales, como los deja el viento.
      const monte = 0.66 + 0.2 * Math.sin(dx / 37 + 1.3) + 0.14 * Math.sin(dx / 13);
      topes[i] = alto * monte * orilla * (2 - orilla);
      if (previas.length) alturas[i] = Math.min(topes[i]!, previas[Math.round((i / total) * (previas.length - 1))]!);
    }
    const volumen = topes.reduce((suma, tope) => suma + tope, 0);
    const cuantos = Math.round(entre(34, (w * h) / 9500, 120));
    copos = Array.from({ length: cuantos }, () => nacer(Math.random() * h));
    // Lo que deja cada copo para que en `LLENADO` segundos la barra quede cubierta.
    const porSegundo = (cuantos * 52 * (suelo.ancho / w)) / Math.max(1, suelo.y);
    aporte = volumen / (porSegundo * LLENADO);
    if (quieto) alturas.set(topes);
  }

  function nacer(y: number): Copo {
    const cerca = Math.random();
    return { x: Math.random() * w, y, r: 1.1 + cerca * 1.9, v: 32 + cerca * 44, fase: Math.random() * 6.3 };
  }

  function posar(x: number) {
    const centro = Math.round((x - suelo.x) / COLUMNA);
    for (let i = -4; i <= 4; i++) {
      const j = centro + i;
      if (j < 0 || j >= alturas.length) continue;
      alturas[j] = Math.min(topes[j]!, alturas[j]! + aporte * [0.2, 0.16, 0.12, 0.08, 0.04][Math.abs(i)]!);
    }
  }

  function pintar() {
    const oscuro = document.documentElement.classList.contains("dark");
    ctx!.clearRect(0, 0, w, h);

    // Solo el tramo con nieve: hasta la orilla, el contorno quedaría como una rayita.
    const desde = alturas.findIndex((alto) => alto > 0.5);
    let fin = alturas.length - 1;
    while (fin > desde && alturas[fin]! <= 0.5) fin--;
    if (desde >= 0 && fin > desde) {
      const x = (i: number) => suelo.x + Math.min(suelo.ancho, i * COLUMNA);
      const y = (i: number) => suelo.y + caida(i * COLUMNA);
      ctx!.beginPath();
      ctx!.moveTo(x(desde), y(desde));
      for (let i = desde; i <= fin; i++) ctx!.lineTo(x(i), y(i) - alturas[i]!);
      // El borde de abajo cuelga un poco sobre la barra, en gotas redondas.
      for (let i = fin; i >= desde; i--) {
        const cuelga = barra ? Math.min(3.4, alturas[i]! * 0.34) * (0.55 + 0.45 * Math.sin(i * 0.52)) : 0;
        ctx!.lineTo(x(i), y(i) + cuelga);
      }
      ctx!.closePath();
      const tono = ctx!.createLinearGradient(0, suelo.y - 16, 0, suelo.y + 5);
      tono.addColorStop(0.5, "#ffffff");
      tono.addColorStop(1, oscuro ? "#c9cef4" : "#dde1fa");
      ctx!.fillStyle = tono;
      ctx!.shadowColor = oscuro ? "#00000059" : "#4c4a9440";
      ctx!.shadowBlur = 5;
      ctx!.fill();
      ctx!.shadowBlur = 0;
      ctx!.shadowColor = "transparent";
      if (!oscuro) {
        // Sobre fondo claro la nieve necesita su contorno para verse.
        ctx!.strokeStyle = "#b9c0ee";
        ctx!.lineWidth = 0.9;
        ctx!.stroke();
      }
    }

    ctx!.fillStyle = oscuro ? "#ffffff" : "#929bdc";
    const aparece = Math.min(1, reloj);
    for (const c of copos) {
      ctx!.globalAlpha = aparece * (oscuro ? 0.3 + c.r * 0.15 : 0.22 + c.r * 0.13);
      ctx!.beginPath();
      ctx!.arc(c.x, c.y, c.r, 0, 7);
      ctx!.fill();
    }
    ctx!.globalAlpha = 1;
    ctx!.fillStyle = oscuro ? "#f1f2ff" : "#dfe3fb";
    ctx!.strokeStyle = "#b9c0ee";
    ctx!.lineWidth = 0.8;
    for (const t of terrones) {
      ctx!.beginPath();
      ctx!.arc(t.x, t.y, t.r, 0, 7);
      ctx!.fill();
      if (!oscuro) ctx!.stroke();
    }
  }

  function avanzar(ahora: number) {
    cuadro = requestAnimationFrame(avanzar);
    if (!antes) antes = ahora;
    if (ahora - antes < 30) return;
    const dt = Math.min((ahora - antes) / 1000, 0.08);
    antes = ahora;
    if ((revisar -= dt) <= 0) {
      revisar = 0.7;
      // Con Santa encima no hace falta gastar en lo que no se ve.
      oculta = Boolean(document.querySelector("[data-noche-de-santa]"));
      medir();
    }
    if (oculta) return;
    reloj += dt;

    const sigue = reloj < hasta;
    const quedan: Copo[] = [];
    for (const c of copos) {
      c.y += c.v * dt;
      c.x += Math.sin(reloj * 0.9 + c.fase) * 12 * dt;
      const dx = c.x - suelo.x;
      const sobre = dx >= 0 && dx <= suelo.ancho;
      const piso = sobre ? suelo.y + caida(dx) - (alturas[Math.round(dx / COLUMNA)] ?? 0) : h + 4;
      if (c.y >= piso) {
        if (sobre) posar(c.x);
        if (sigue) quedan.push(nacer(-6));
      } else quedan.push(c);
    }
    copos = quedan;
    for (const t of terrones) {
      t.vy += 620 * dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
    }
    terrones = terrones.filter((t) => t.y < h + 8);

    // Se reparte sola: un pico de nieve no se sostiene.
    for (let i = 1; i < alturas.length - 1; i++) {
      alturas[i] = Math.min(topes[i]!, alturas[i]! * 0.9 + (alturas[i - 1]! + alturas[i + 1]!) * 0.05);
    }
    pintar();
    if (!sigue && !copos.length && !terrones.length) parar();
  }

  function parar() {
    cancelAnimationFrame(cuadro);
    cuadro = 0;
    antes = 0;
  }

  function seguir(segundos: number) {
    if (quieto) return;
    hasta = Math.max(hasta, reloj + segundos);
    const faltan = Math.round(entre(34, (w * h) / 9500, 120)) - copos.length;
    for (let i = 0; i < faltan; i++) copos.push(nacer(-6 - Math.random() * h * 0.8));
    if (!cuadro) cuadro = requestAnimationFrame(avanzar);
  }

  const alCambiar = () => {
    if (document.visibilityState === "visible") seguir(DURACION);
    else parar();
  };
  const alMedir = () => { medir(); if (!cuadro) pintar(); };
  const alTocar = (e: PointerEvent) => {
    const centro = Math.round((e.clientX - suelo.x) / COLUMNA);
    let caidas = 0;
    for (let j = Math.max(0, centro - 13); j <= Math.min(alturas.length - 1, centro + 13); j++) {
      const parte = 0.85 * (1 - Math.abs(j - centro) / 14);
      if (alturas[j]! > 2 && caidas < 14 && j % 2 === 0) {
        caidas++;
        terrones.push({ x: suelo.x + j * COLUMNA, y: suelo.y - alturas[j]! / 2, vx: (j - centro) * 5 + (Math.random() - 0.5) * 40, vy: -70 - Math.random() * 60, r: 1.4 + Math.random() * 2.2 });
      }
      alturas[j]! *= 1 - parte;
    }
    seguir(20);
  };

  medir();
  pintar();
  if (!quieto) {
    if (document.visibilityState === "visible") cuadro = requestAnimationFrame(avanzar);
    document.addEventListener("visibilitychange", alCambiar);
    barra?.addEventListener("pointerdown", alTocar);
  }
  window.addEventListener("resize", alMedir);
  // Al cambiar de claro a oscuro con la nieve ya quieta hay que volver a pintarla.
  const tema = new MutationObserver(() => { if (!cuadro) pintar(); });
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  return () => {
    parar();
    tema.disconnect();
    document.removeEventListener("visibilitychange", alCambiar);
    barra?.removeEventListener("pointerdown", alTocar);
    window.removeEventListener("resize", alMedir);
  };
}
