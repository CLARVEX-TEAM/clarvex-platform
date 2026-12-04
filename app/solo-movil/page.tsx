import Link from "next/link";
import QRCode from "qrcode";
import { Monitor, Smartphone } from "lucide-react";

// A dónde va quien abre Clarvex Team en una computadora o tableta. Lo manda el
// middleware (ver `lib/dispositivo.ts`); esta ruta NO está en su matcher, así
// que no hay bucle de redirecciones.
//
// Sin sesión ni base de datos a propósito: es un aviso fijo y tiene que
// aparecer aunque todo lo demás falle.
export const dynamic = "force-static";

export const metadata = {
  title: "Clarvex Team se usa en el teléfono"
};

const DIRECCION = "https://team.clarvex.tech/login";
const CLARVEX_ONE = "https://clarvex.retool.com/rr/app/captura-clarvex";

export default async function SoloMovilPage() {
  const qr = await QRCode.toString(DIRECCION, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0B1531", light: "#00000000" } });
  return (
    <main className="mx-auto grid min-h-screen max-w-lg place-items-center px-4 py-10">
      <div className="w-full rounded-[28px] border border-white/10 bg-white/5 p-7 text-center backdrop-blur-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-[20px] bg-volt/10 text-volt">
          <Smartphone size={26} />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-ink">Clarvex Team se usa en el teléfono</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Ábrelo desde la app de Clarvex o desde el navegador de tu celular. Escanea este código con
          la cámara para entrar.
        </p>

        <div
          aria-label="Código QR para abrir Clarvex Team en el teléfono"
          role="img"
          className="mx-auto mt-5 size-44 rounded-2xl bg-white p-3 [&_svg]:h-full [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: qr }}
        />

        <div className="mt-6 rounded-2xl bg-white/5 px-4 py-4 text-left">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <Monitor size={16} /> ¿Eres gerencia y estás en la computadora?
          </p>
          <p className="mt-1 text-sm leading-6 text-muted">
            La captura, los KPIs y los reportes están en Clarvex One.
          </p>
          <a
            href={CLARVEX_ONE}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-volt px-4 text-sm font-semibold text-white"
          >
            Abrir Clarvex One
          </a>
        </div>

        <p className="mt-5 text-xs leading-5 text-muted">
          ¿Das soporte a la plataforma?{" "}
          <Link href="/login" className="font-medium text-ink underline underline-offset-4">
            Entrar como administración
          </Link>
        </p>
      </div>
    </main>
  );
}
