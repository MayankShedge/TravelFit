import { argon2, randomBytes, timingSafeEqual } from "node:crypto";

// Accept one PHC profile. Stored text must never set native work factors.
const memory = 19 * 1024;
const prefix = "$argon2id$v=19$m=" + memory + ",t=2,p=1$";
const encode = (bytes: Buffer) => bytes.toString("base64").replace(/=+$/, "");
const dummy = { salt: randomBytes(16), tag: randomBytes(32) };
let busy = false;
export class HashBusy extends Error {}

async function derive(password: string, salt: Buffer) {
  if (busy) throw new HashBusy();
  busy = true;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      argon2("argon2id", { message: password, nonce: salt, tagLength: 32, memory,
        passes: 2, parallelism: 1 }, (error, tag) => error ? reject(error) : resolve(tag));
    });
  } finally {
    busy = false;
  }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return prefix + encode(salt) + "$" + encode(await derive(password, salt));
}

function decode(encoded?: string) {
  if (!encoded?.startsWith(prefix)) return;
  const parts = encoded.slice(prefix.length).split("$");
  if (parts.length !== 2 || parts[0]?.length !== 22 || parts[1]?.length !== 43) return;
  const salt = Buffer.from(parts[0], "base64"), tag = Buffer.from(parts[1], "base64");
  if (salt.length === 16 && tag.length === 32 && encode(salt) === parts[0] && encode(tag) === parts[1]) {
    return { salt, tag };
  }
  return undefined;
}

export async function verifyPassword(password: string, encoded?: string) {
  const stored = decode(encoded);
  const { salt, tag } = stored ?? dummy;
  const matches = timingSafeEqual(await derive(password, salt), tag);
  return matches && stored !== undefined;
}
