// ── watch-auth — le presta tu entrada al reloj ────────────────────────────────
// El teléfono, que ya entró, pide un pase de UN SOLO USO para su propio correo; el reloj lo cambia por
// SU propia sesión. Nunca se comparte la sesión del teléfono: al renovarse una, se caería la otra.
// El correo nunca llega por parámetro (sale del token verificado) y la llave de servicio no sale de acá.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*", // lo que autoriza es el token, no el origen
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responde = (cuerpo: unknown, status: number) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function atender(req: Request, crear = createClient): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responde({ error: "method not allowed" }, 405);
  try {
    const token = req.headers.get("Authorization") ?? "";
    if (!token.startsWith("Bearer ")) return responde({ error: "missing token" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!, sin = { auth: { autoRefreshToken: false, persistSession: false } };
    const quien = crear(url, Deno.env.get("SUPABASE_ANON_KEY")!, { ...sin, global: { headers: { Authorization: token } } });
    const { data: { user }, error } = await quien.auth.getUser(token.slice(7));
    if (error || !user) return responde({ error: "invalid token" }, 401);
    if (user.is_anonymous || !user.email) return responde({ error: "email required" }, 403);
    const admin = crear(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, sin);
    const r = await admin.auth.admin.generateLink({ type: "magiclink", email: user.email });
    const pase = r.data?.properties?.hashed_token;
    if (r.error || !pase) { console.error("[watch-auth]", r.error?.message); return responde({ error: "no link" }, 500); }
    return responde({ token_hash: pase }, 200);
  } catch (e) {
    console.error("[watch-auth]", e instanceof Error ? e.message : "error");
    return responde({ error: "internal" }, 500);
  }
}
if (import.meta.main) Deno.serve((r: Request) => atender(r));
