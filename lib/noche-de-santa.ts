/**
 * Santa cruza la pantalla y el polvo de su trineo va formando el saludo; al final las
 * letras se deshacen en nieve. Un solo lienzo y dura unos ocho segundos.
 *
 * Sin React ni alias a propósito: Clarvex One lleva la misma copia en
 * `frontend/utils/nocheDeSanta.ts`. Cambiar las dos.
 */
type Grano = { x: number; y: number; x0: number; y0: number; nace: number; tarda: number; vx: number; vy: number; r: number; color: string };
type Copo = { x: number; y: number; r: number; v: number; fase: number };

export type OpcionesDeSanta = {
  lineas: string[];
  dibujos: { santa: string; reno: string; renoSalto: string };
  alTerminar: () => void;
};

const VUELO = 4.4;
const LECTURA = 2.1;
const DESPEDIDA = 1.5;
const ORO = ["#ffcc57", "#ffe6a8", "#fff6dc", "#ffb84a"];

const entre = (min: number, valor: number, max: number) => Math.min(max, Math.max(min, valor));
const suave = (n: number) => 1 - (1 - n) ** 3;

/** Se dibuja una vez a su tamaño final: pintar un SVG en cada cuadro es lo caro. */
async function estampar(src: string, ancho: number, alto: number, escala: number) {
  const imagen = new Image();
  imagen.src = src;
  await imagen.decode();
  const sello = document.createElement("canvas");
  sello.width = Math.ceil(ancho * escala);
  sello.height = Math.ceil(alto * escala);
  sello.getContext("2d")!.drawImage(imagen, 0, 0, sello.width, sello.height);
  return sello;
}

export function volarSanta(lienzo: HTMLCanvasElement, { lineas, dibujos, alTerminar }: OpcionesDeSanta): () => void {
  const ctx = lienzo.getContext("2d");
  let cuadro = 0;
  let vivo = true;
  const parar = () => { vivo = false; cancelAnimationFrame(cuadro); };
  if (!ctx) { alTerminar(); return parar; }

  const w = lienzo.clientWidth;
  const h = lienzo.clientHeight;
  const escala = Math.min(window.devicePixelRatio || 1, 2);
  lienzo.width = w * escala;
  lienzo.height = h * escala;
  ctx.scale(escala, escala);

  // Las letras: de sus píxeles sale el lugar donde se posa cada grano de polvo.
  const familia = getComputedStyle(document.body).fontFamily;
  const letra = (px: number) => `700 ${px}px ${familia}`;
  ctx.font = letra(100);
  const masLarga = Math.max(...lineas.map((linea) => ctx.measureText(linea).width));
  const cuerpo = Math.min(104, ((w - 44) / masLarga) * 100);
  const interlinea = cuerpo * 1.12;
  const yTexto = h * 0.5;
  const renglon = (i: number) => yTexto + (i - (lineas.length - 1) / 2) * interlinea;
  const escribir = (donde: CanvasRenderingContext2D) => {
    donde.font = letra(cuerpo);
    donde.textAlign = "center";
    donde.textBaseline = "middle";
    lineas.forEach((linea, i) => donde.fillText(linea, w / 2, renglon(i)));
  };
  const molde = document.createElement("canvas");
  molde.width = Math.ceil(w);
  molde.height = Math.ceil(h);
  const tinta = molde.getContext("2d", { willReadFrequently: true })!;
  escribir(tinta);
  const pixeles = tinta.getImageData(0, 0, molde.width, molde.height).data;
  const paso = Math.max(3, Math.round(cuerpo / 16));
  const granos: Grano[] = [];
  for (let y = 0; y < molde.height; y += paso) {
    for (let x = 0; x < molde.width; x += paso) {
      if (pixeles[(y * molde.width + x) * 4 + 3]! < 130) continue;
      granos.push({
        x: x + (Math.random() - 0.5) * paso, y: y + (Math.random() - 0.5) * paso, x0: 0, y0: 0,
        nace: -1, tarda: 0.55 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 34, vy: 12 + Math.random() * 60,
        r: 0.7 + Math.random() * 1.1, color: ORO[Math.floor(Math.random() * ORO.length)]!
      });
    }
  }

  // El tiro: Santa atrás y los renos delante, cada uno con su propio punto del camino.
  const k = entre(0.82, w / 780, 1.5);
  const renos = w < 700 ? 3 : 4;
  const separacion = 57 * k;
  const largo = separacion * renos + 60 * k;
  const base = renglon(0) - cuerpo / 2 - 44 * k;
  const camino = (x: number) => base - h * 0.075 * Math.sin(Math.PI * entre(0, x / w, 1)) + 5 * k * Math.sin(x / (70 * k));
  const luna = { x: w * 0.74, y: 0, r: entre(38, w * 0.085, 84) };
  luna.y = Math.max(luna.r + 24, camino(luna.x) - luna.r * 0.25);

  const copos: Copo[] = Array.from({ length: Math.round(entre(60, (w * h) / 7500, 170)) }, () => {
    const cerca = Math.random();
    return { x: Math.random() * w, y: Math.random() * h, r: 0.7 + cerca * 1.9, v: 14 + cerca * 42, fase: Math.random() * 6.3 };
  });
  const estrellas = Array.from({ length: 54 }, () => ({ x: Math.random() * w, y: Math.random() * h * 0.6, r: 0.5 + Math.random(), fase: Math.random() * 6.3 }));

  void Promise.all([
    estampar(dibujos.santa, 92 * k, 78 * k, escala),
    estampar(dibujos.reno, 76 * k, 58 * k, escala),
    estampar(dibujos.renoSalto, 76 * k, 58 * k, escala)
  ]).then(([santa, reno, salto]) => {
    if (!vivo) return;
    const inicio = performance.now();
    let antes = 0;

    const poner = (sello: HTMLCanvasElement, x: number, y: number, giro: number, ancho: number, alto: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(giro);
      ctx.drawImage(sello, -ancho / 2, -alto / 2, ancho, alto);
      ctx.restore();
    };
    const inclinacion = (x: number) => Math.atan2(camino(x + 6) - camino(x - 6), 12);

    const pintar = (ahora: number) => {
      const t = (ahora - inicio) / 1000;
      const dt = Math.min(t - antes, 0.05);
      antes = t;
      ctx.clearRect(0, 0, w, h);

      for (const e of estrellas) {
        ctx.globalAlpha = 0.45 + 0.45 * Math.sin(t * 2 + e.fase);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(e.x, e.y, e.r * 1.5, e.r * 1.5);
      }
      ctx.globalAlpha = 1;
      const halo = ctx.createRadialGradient(luna.x, luna.y, luna.r * 0.6, luna.x, luna.y, luna.r * 2.7);
      halo.addColorStop(0, "#ffe9a859");
      halo.addColorStop(1, "#ffe9a800");
      ctx.fillStyle = halo;
      ctx.fillRect(luna.x - luna.r * 3, luna.y - luna.r * 3, luna.r * 6, luna.r * 6);
      ctx.fillStyle = "#ffecb3";
      ctx.beginPath();
      ctx.arc(luna.x, luna.y, luna.r, 0, 7);
      ctx.fill();
      ctx.fillStyle = "#f3d58a";
      for (const [x, y, r] of [[-0.4, -0.3, 0.17], [0.28, 0.34, 0.22], [0.36, -0.42, 0.1], [-0.3, 0.42, 0.11]] as const) {
        ctx.beginPath();
        ctx.arc(luna.x + x * luna.r, luna.y + y * luna.r, r * luna.r, 0, 7);
        ctx.fill();
      }

      ctx.fillStyle = "#ffffff";
      for (const c of copos) {
        c.y += c.v * dt;
        c.x += Math.sin(t * 0.8 + c.fase) * 9 * dt;
        if (c.y > h + 4) { c.y = -4; c.x = Math.random() * w; }
        ctx.globalAlpha = 0.35 + c.r * 0.2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const xSanta = -70 * k - largo + (w + largo + 160 * k) * (t / VUELO);
      const ySanta = camino(xSanta);
      const fin = VUELO + LECTURA;

      // La letra firme aparece detrás del polvo, con el borde difuminado.
      const firme = t < fin ? 1 : 1 - (t - fin) / 0.45;
      if (firme > 0) {
        const hasta = xSanta - w * 0.13;
        const tono = ctx.createLinearGradient(hasta - 90, 0, hasta, 0);
        tono.addColorStop(0, "#ffe9b4");
        tono.addColorStop(1, "#ffe9b400");
        ctx.globalAlpha = firme;
        ctx.fillStyle = tono;
        escribir(ctx);
      }

      for (const g of granos) {
        if (g.nace < 0) {
          if (xSanta < g.x) continue;
          g.nace = t;
          g.x0 = xSanta - 22 * k + (Math.random() - 0.5) * 26 * k;
          g.y0 = ySanta + 26 * k;
        }
        const e = suave(Math.min(1, (t - g.nace) / g.tarda));
        let x = g.x0 + (g.x - g.x0) * e;
        let y = g.y0 + (g.y - g.y0) * e;
        // Ya posado se apaga casi todo, para que la letra quede limpia; unos cuantos destellan.
        const posado = entre(0, (t - g.nace - g.tarda) / 0.5, 1);
        let brillo = 1 - posado * (0.96 - 0.5 * Math.max(0, Math.sin(t * 3 + g.x * 7) - 0.6));
        if (t > fin) {
          const cae = t - fin;
          x += g.vx * cae;
          y += g.vy * cae + 46 * cae * cae;
          brillo = Math.min(1, cae / 0.25) * Math.max(0, 1 - cae / DESPEDIDA);
        }
        ctx.globalAlpha = brillo;
        ctx.fillStyle = g.color;
        ctx.fillRect(x - g.r, y - g.r, g.r * 2, g.r * 2);
      }
      ctx.globalAlpha = 1;

      if (t < VUELO) {
        const rienda = inclinacion(xSanta);
        ctx.strokeStyle = "#ffcf72";
        ctx.lineWidth = 1.6 * k;
        ctx.beginPath();
        ctx.moveTo(xSanta + 20 * k, ySanta - 4 * k + rienda * 20 * k);
        for (let i = 1; i <= renos; i++) {
          const x = xSanta + 10 * k + separacion * i;
          ctx.quadraticCurveTo(x - separacion * 0.45, camino(x - separacion / 2) + 11 * k, x + 13 * k, camino(x) + 3 * k);
        }
        ctx.stroke();
        for (let i = 1; i <= renos; i++) {
          const x = xSanta + 14 * k + separacion * i;
          const trote = Math.sin(t * 13 + i * 1.7);
          const y = camino(x) + trote * 2.6 * k;
          poner(trote > 0 ? salto : reno, x, y, inclinacion(x) - 0.07, 76 * k, 58 * k);
          if (i === renos) {
            // Rodolfo va hasta delante, con la nariz encendida.
            const giro = inclinacion(x) - 0.07;
            const nx = x + (30 * Math.cos(giro) + 6 * Math.sin(giro)) * k;
            const ny = y + (30 * Math.sin(giro) - 6 * Math.cos(giro)) * k;
            const nariz = ctx.createRadialGradient(nx, ny, 0, nx, ny, 17 * k);
            nariz.addColorStop(0, "#ff2e42");
            nariz.addColorStop(0.22, "#ff2e42");
            nariz.addColorStop(0.26, "#ff5a6877");
            nariz.addColorStop(1, "#ff5a6800");
            ctx.fillStyle = nariz;
            ctx.fillRect(nx - 17 * k, ny - 17 * k, 34 * k, 34 * k);
          }
        }
        poner(santa, xSanta, ySanta + Math.sin(t * 6) * 1.6 * k, rienda - 0.05, 92 * k, 78 * k);
      }

      if (t < fin + DESPEDIDA) cuadro = requestAnimationFrame(pintar);
      else alTerminar();
    };
    cuadro = requestAnimationFrame(pintar);
  }).catch(() => { if (vivo) alTerminar(); });

  return parar;
}
