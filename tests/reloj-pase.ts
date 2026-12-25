// Prueba la función watch-auth con un Supabase de mentira. Uso: deno run --allow-env tests/reloj-pase.ts
import { atender } from "../supabase/functions/watch-auth/index.ts";
Deno.env.set("SUPABASE_URL", "http://x"); Deno.env.set("SUPABASE_ANON_KEY", "publica"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "secreta");
let si = 0, no = 0, pedido = ""; const ok = (t: string, x: boolean) => { if (x) si++; else { no++; console.log("FALLA", t); } };
const nube = (user: unknown, pase: unknown = { data: { properties: { hashed_token: "pase1", action_link: "http://secreto", email_otp: "123456" } } }) =>
  // deno-lint-ignore no-explicit-any
  ((_u: string, llave: string) => ({ auth: { getUser: (t: string) => Promise.resolve(user && t === "bueno" ? { data: { user } } : { data: { user: null }, error: { message: "x" } }),
    admin: { generateLink: (q: { email: string }) => { pedido = llave + ":" + q.email; return Promise.resolve(pase); } } } })) as any;
const req = (h: Record<string, string> = {}, method = "POST") => new Request("http://x", { method, headers: h, body: method === "POST" ? JSON.stringify({ email: "otro@x.co" }) : undefined });
const B = { Authorization: "Bearer bueno" }, U = { email: "yo@x.co" };
let r = await atender(req(B), nube(U)); const j = await r.json();
ok("da el pase", r.status === 200 && j.token_hash === "pase1"); ok("solo el pase, sin código ni enlace", Object.keys(j).join() === "token_hash"); ok("para el correo propio, no el que manden", pedido === "secreta:yo@x.co");
ok("sin token", (await atender(req(), nube(U))).status === 401); ok("token malo", (await atender(req({ Authorization: "Bearer malo" }), nube(U))).status === 401);
ok("anónimo", (await atender(req(B), nube({ ...U, is_anonymous: true }))).status === 403); ok("sin correo", (await atender(req(B), nube({}))).status === 403);
ok("GET", (await atender(req({}, "GET"), nube(U))).status === 405); r = await atender(req({}, "OPTIONS"), nube(U)); ok("OPTIONS", r.status === 200 && r.headers.get("Access-Control-Allow-Origin") === "*"); await r.body?.cancel();
ok("si falla no cuenta detalles", JSON.stringify(await (await atender(req(B), nube(U, { error: { message: "detalle interno" } }))).json()) === '{"error":"no link"}');
console.log(`Pase del reloj: ${si} bien, ${no} fallas`); Deno.exit(no ? 1 : 0);
