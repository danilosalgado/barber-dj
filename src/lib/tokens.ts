import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * O cliente não cria conta. O acesso ao próprio agendamento vem de um token
 * opaco no link (/b/<token>), assinado com HMAC.
 *
 * Assim o token é verificável antes mesmo de bater no banco — um link
 * adulterado é rejeitado sem consultar nada, o que impede enumeração.
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem I, O, 0, 1

/** Código curto que o cliente consegue ditar por telefone. */
export function generateBookingCode(): string {
  let out = "";
  for (let i = 0; i < 6; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export function generateManageToken(secret: string): string {
  const nonce = randomBytes(18).toString("base64url");
  return `${nonce}.${sign(nonce, secret)}`;
}

export function isValidManageToken(token: string, secret: string): boolean {
  const [nonce, signature] = token.split(".");
  if (!nonce || !signature) return false;

  const expected = Buffer.from(sign(nonce, secret));
  const received = Buffer.from(signature);
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url").slice(0, 32);
}
