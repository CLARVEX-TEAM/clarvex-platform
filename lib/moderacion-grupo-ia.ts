import { BedrockRuntimeClient, ConverseCommand, type ContentBlock } from "@aws-sdk/client-bedrock-runtime";
import { credencialesBedrock, opcionesDeCliente } from "@/lib/bedrock-credenciales";
import { leerVeredicto, type Veredicto } from "@/lib/moderacion-grupo";

/**
 * Haiku juzga lo que la lista de groserías no atrapa: insultos sin palabrota,
 * doble sentido, y TODO lo que es imagen (stickers, fotos, la miniatura de un
 * video). Devuelve `null` si no se pudo juzgar: entonces NO se borra.
 */

const MODELO = process.env.MODERACION_MODEL ?? process.env.BOT_WA_MODEL ?? "us.anthropic.claude-haiku-4-5-20251001-v1:0";
const REGION = process.env.BEDROCK_REGION ?? "us-east-1";

const CRITERIO = `Moderas el grupo de WhatsApp de TRABAJO de una tienda de ropa en México (empleados y gerencia).
El criterio es ESTRICTO. Hay que BORRAR:
- groserías y palabrotas, aunque sean de broma o entre amigos (incluye abreviaturas y disfraces: «ptm», «alv», «nmms», «v3rga»);
- doble sentido sexual, albures, contenido sexual o desnudos;
- insultos, burlas o humillaciones hacia alguien, aunque no lleven groserías;
- discriminación (por género, orientación, físico, origen, etc.);
- violencia, sangre o contenido perturbador;
- stickers o memes con cualquiera de lo anterior.
NO se borra:
- la plática normal, bromas limpias, saludos, emojis y stickers de reacción inofensivos (risa, aplausos, animalitos, «buenos días»);
- fotos de la tienda, de mercancía, maniquíes, ropa interior o trajes de baño en exhibición o de catálogo, pantallas del punto de venta, horarios, comunicados;
- palabras que solo se parecen a una grosería («computadora», «pitar», «mamá»).
Si dudas entre borrar y no, NO borres.

Contesta SOLO con JSON, sin texto alrededor:
{"borrar": true|false, "motivo": "frase corta en español que complete «Eliminé tu mensaje porque …», p. ej. «tenía groserías» o «el sticker era de contenido sexual»"}`;

function formatoImagen(mime: string): "jpeg" | "png" | "webp" | "gif" {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "jpeg";
}

async function preguntar(contenido: ContentBlock[]): Promise<Veredicto | null> {
  const credenciales = credencialesBedrock();
  if (!credenciales) return null;
  const client = new BedrockRuntimeClient({ region: REGION, ...opcionesDeCliente(credenciales) });
  try {
    const res = await client.send(
      new ConverseCommand({
        modelId: MODELO,
        system: [{ text: CRITERIO }],
        messages: [{ role: "user", content: contenido }],
        inferenceConfig: { maxTokens: 120, temperature: 0 }
      }),
      { abortSignal: AbortSignal.timeout(20_000) }
    );
    const texto = res.output?.message?.content?.map((p) => p.text ?? "").join("") ?? "";
    return leerVeredicto(texto);
  } catch (error) {
    // Un sticker animado puede no ser una imagen que Bedrock acepte: se deja pasar.
    console.error("[moderacion-grupo-ia]", error instanceof Error ? `${error.name}: ${error.message.slice(0, 160)}` : error);
    return null;
  }
}

export function juzgarTexto(texto: string): Promise<Veredicto | null> {
  return preguntar([{ text: `Mensaje del grupo:\n«${texto.slice(0, 2000)}»` }]);
}

export function juzgarImagen(base64: string, mime: string, queEs: string, pie: string | null): Promise<Veredicto | null> {
  const bytes = new Uint8Array(Buffer.from(base64.replace(/^data:[^,]+,/, ""), "base64"));
  const contenido: ContentBlock[] = [
    { image: { format: formatoImagen(mime), source: { bytes } } },
    { text: `Esto es ${queEs} que alguien mandó al grupo.${pie ? ` Su texto: «${pie.slice(0, 1000)}»` : ""}` }
  ];
  return preguntar(contenido);
}
