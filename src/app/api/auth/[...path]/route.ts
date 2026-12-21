import { auth } from "@/lib/auth/server";

type Handler = (request: Request, context: { params: Promise<{ path: string[] }> }) => Promise<Response>;

// Proxies auth API calls from the browser client to Neon Auth.
function forward(method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH"): Handler {
  return (request, context) => (auth().handler()[method] as unknown as Handler)(request, context);
}

export const GET = forward("GET");
export const POST = forward("POST");
export const PUT = forward("PUT");
export const DELETE = forward("DELETE");
export const PATCH = forward("PATCH");
