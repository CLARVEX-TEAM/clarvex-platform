import sharp from "sharp";
import { exigirMapaDeBits } from "@/lib/sharp-seguro";

/** El avatar más grande mide 96 puntos: con 512 alcanza para cualquier pantalla. */
const LADO = 512;

/**
 * Las fotos se suben como salen de la cámara (hasta 5 MB) y se ven en un círculo
 * de 48 puntos. Encogida pesa ~30 KB: carga antes y cabe en el teléfono para
 * verla sin señal. Si algo falla se manda la original.
 */
export async function fotoChica(cuerpo: Buffer, tipo: string): Promise<{ cuerpo: Buffer; tipo: string }> {
  try {
    exigirMapaDeBits(cuerpo, "foto de perfil");
    // `rotate()` sin argumentos aplica el giro de la cámara, que al convertir se pierde.
    const chica = await sharp(cuerpo).rotate().resize({ width: LADO, height: LADO, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    if (chica.length < cuerpo.length) return { cuerpo: chica, tipo: "image/webp" };
  } catch (error) {
    console.warn("[foto] no se pudo encoger:", error instanceof Error ? error.message : error);
  }
  return { cuerpo, tipo };
}
