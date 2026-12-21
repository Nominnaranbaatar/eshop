import { createHmac, randomUUID } from "node:crypto";
import { getApiAdmin } from "@/lib/auth/session";
import { envSubset } from "@/lib/env";

/**
 * Admin-only ImageKit client-upload credentials (https://imagekit.io/docs/api-reference/upload-file/upload-file):
 * signature = HMAC-SHA1(privateKey, token + expire) as hex; expire = unix seconds. The private key
 * never leaves the server.
 */
const EXPIRE_SECONDS = 30 * 60;

export async function GET() {
  const admin = await getApiAdmin();
  if (!admin) return Response.json({ error: "forbidden" }, { status: 403 });

  let keys: { IMAGEKIT_PRIVATE_KEY: string; NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: string; NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: string };
  try {
    keys = envSubset(["IMAGEKIT_PRIVATE_KEY", "NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY", "NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT"]);
  } catch {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }

  const token = randomUUID();
  const expire = Math.floor(Date.now() / 1000) + EXPIRE_SECONDS;
  const signature = createHmac("sha1", keys.IMAGEKIT_PRIVATE_KEY).update(`${token}${expire}`).digest("hex");
  return Response.json(
    { token, expire, signature, publicKey: keys.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY, urlEndpoint: keys.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT },
    { headers: { "cache-control": "no-store" } },
  );
}
