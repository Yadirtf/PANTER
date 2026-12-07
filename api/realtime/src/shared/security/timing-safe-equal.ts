/**
 * Comparación de cadenas en tiempo constante para secretos (evita filtrar la longitud del acierto
 * por el tiempo de respuesta). Devuelve false si las longitudes difieren, sin cortocircuito por
 * carácter cuando coinciden.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i]! ^ bb[i]!;
  return diff === 0;
}
