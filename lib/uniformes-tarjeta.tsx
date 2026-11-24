import React from "react";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { cargarRecursos } from "./whatsapp-tarjeta";
import { swatchFor, WEEKDAY_LABEL, type UniformDay } from "./uniforms";

const tinta = "#202440";
const acento = "#4141A1";

function Silueta({ pantalon, color }: { pantalon?: boolean; color: string }) {
  const relleno = /salvia|olivo/i.test(color) ? "#789474" : swatchFor(color);
  return <svg width="29" height="29" viewBox="0 0 32 32" fill={relleno} stroke="#52566B" strokeWidth="1.1">
    {pantalon ? <path d="M7 4h18l2 25h-8l-3-16-3 16H5z" /> :
      <path d="m10 4-7 4-2 6 5 3 3-4v15h14V13l3 4 5-3-2-6-7-4c-1 5-11 5-12 0z" />}
  </svg>;
}

function Prendas({ top, bottom }: { top: string; bottom: string }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 6, width: 353, paddingRight: 16 }}>
    {[top, bottom].map((color, i) => <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Silueta pantalon={i === 1} color={color}/>
      <span style={{ width: 292, fontSize: i ? 25 : 29, fontWeight: i ? 400 : 600, color: i ? "#50556A" : tinta, wordBreak: "break-word" }}>{color}</span>
    </div>)}
  </div>;
}

export async function tarjetaUniformes(tienda: string, semana: UniformDay[], cambios: number[], ejemplo = false) {
  const { fuentes, logo } = await cargarRecursos();
  const altura = 1700 + semana.reduce((n, d) => n + 2 * (Math.max(d.womanTop.length, d.manTop.length) +
    Math.max(d.womanBottom.length, d.manBottom.length)) + (d.note?.length ?? 0), 0);
  const imagen = new ImageResponse(
    <div style={{ display: "flex", alignItems: "flex-start", width: 1080, height: altura }}>
      <div style={{ display: "flex", flexDirection: "column", width: 1080, background: "#FAF9F6", fontFamily: "Geist", color: tinta, padding: "44px 48px 38px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse rasteriza el logo en el PNG. */}
          <img src={logo} width={232} height={58} alt="" />
          <span style={{ fontSize: 24, color: "#54566F" }}>{tienda}</span>
        </div>
        <div style={{ display: "flex", marginTop: 32, alignItems: "center", justifyContent: "space-between", background: "#E8E5FA", borderRadius: 23, padding: "32px 34px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 59, fontWeight: 700, letterSpacing: -2 }}>Uniformes de la semana</span>
            <span style={{ fontSize: 27, marginTop: 6, color: "#4B4774" }}>Domingo a sábado</span>
          </div>
          <svg width="116" height="102" viewBox="0 0 116 102" fill="none" stroke={acento} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M48 25a10 10 0 1 1 17 7l-7 7v7l45 27q6 6-3 8H16q-9-2-3-8l45-27"/>
          </svg>
        </div>
        <div style={{ display: "flex", marginTop: 30, padding: "14px 16px", background: tinta, color: "white", borderRadius: 9, fontSize: 25, fontWeight: 600 }}>
          <span style={{ width: 245 }}>Día</span><span style={{ width: 353 }}>Mujer</span><span>Hombre</span>
        </div>
        {semana.map(d => <div key={d.weekday} style={{ display: "flex", flexDirection: "column", padding: "20px 16px", borderBottom: "2px solid #DBDBE5", background: cambios.includes(d.weekday) ? "#EFEDFC" : "#FAF9F6" }}>
          <div style={{ display: "flex", alignItems: "flex-start" }}>
            <div style={{ display: "flex", flexDirection: "column", width: 245 }}>
              <span style={{ fontSize: 32, fontWeight: 600 }}>{WEEKDAY_LABEL[d.weekday]}</span>
              {cambios.includes(d.weekday) && <span style={{ fontSize: 22, color: acento, fontWeight: 600 }}>Actualizado</span>}
            </div>
            <Prendas top={d.womanTop} bottom={d.womanBottom}/><Prendas top={d.manTop} bottom={d.manBottom}/>
          </div>
          {d.note && <span style={{ marginTop: 10, fontSize: 23, color: "#55596C", wordBreak: "break-word" }}>{d.note}</span>}
        </div>)}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontSize: 22, color: "#585C70" }}>
          <span>Consulta tu uniforme en Mi día</span>{ejemplo && <span>Vista de ejemplo</span>}
        </div>
      </div>
    </div>, { width: 1080, height: altura, fonts: fuentes });
  return sharp(Buffer.from(await imagen.arrayBuffer())).trim({ background: "#00000000", threshold: 0 }).png().toBuffer();
}
