import { DurableObject } from "cloudflare:workers";

const cookie = "__Host-ledger";
const login = (failed = false) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ledger · Sign in</title><style>body{background:#101615;color:#fff;font:16px system-ui;display:grid;place-items:center;min-height:90vh}form{width:min(85vw,340px)}input,button{box-sizing:border-box;width:100%;margin:12px 0;padding:14px;font:inherit;border:0;border-radius:10px}button{background:#95e3bd;font-weight:600}</style>
<form method="post" action="/login"><h1>Ledger</h1><input type="hidden" name="username" value="Ledger" autocomplete="username">
<label>Private access key<input name="key" type="password" required autocomplete="current-password"></label>
${failed ? "<p>Check your access key and try again.</p>" : ""}<button>Sign in</button></form>`,
    {
      headers: { "Content-Type": "text/html; charset=utf-8" },
      status: failed ? 401 : 200,
    },
  );
const error = (status) => new Response(null, { status });
const redirect = (token) =>
  new Response(null, {
    status: 303,
    headers: {
      Location: "/",
      "Set-Cookie":
        cookie +
        "=" +
        token +
        "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
        (token ? 2592000 : 0),
    },
  });
export class Budget extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY AUTOINCREMENT, stamp TEXT, data TEXT)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER)",
    );
  }
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const token = req.headers
      .get("cookie")
      ?.match(/(?:^|; *)__Host-ledger=([a-f0-9-]{36})(?:;|$)/)?.[1];
    const query = (sql, ...args) => this.sql.exec(sql, ...args).toArray();
    if (req.method === "POST" && path === "/login") {
      const supplied = (await req.formData()).get("key");
      const encode = (s) => new TextEncoder().encode(s);
      const secret = encode(this.env.LEDGER_KEY),
        given = encode(supplied);
      if (
        secret.length !== given.length ||
        !crypto.subtle.timingSafeEqual(secret, given)
      )
        return login(true);
      const id = crypto.randomUUID();
      query("DELETE FROM sessions WHERE expires<=?", Date.now());
      query("INSERT INTO sessions VALUES(?,?)", id, Date.now() + 2592000000);
      return redirect(id);
    }
    if (
      !token ||
      !query(
        "SELECT 1 FROM sessions WHERE token=? AND expires>?",
        token,
        Date.now(),
      ).length
    )
      return path === "/" ? login() : error(401);
    if (req.method === "POST" && path === "/logout") {
      query("DELETE FROM sessions WHERE token=?", token);
      return redirect("");
    }
    if (req.method === "GET" && path === "/") return error(204);
    if (
      req.method !== "POST" ||
      path !== "/sync" ||
      req.headers.get("content-type") !== "application/json"
    )
      return error(404);
    const { action, file, data, revision } = await req.json();
    const current = query("SELECT COALESCE(MAX(id),0) AS id FROM versions")[0]
      .id;
    if (action === "load")
      return Response.json({
        revision: current,
        data:
          current && current !== revision
            ? JSON.parse(
                query("SELECT data FROM versions WHERE id=?", current)[0].data,
              )
            : null,
      });
    if (action === "list")
      return Response.json(
        query("SELECT stamp FROM versions ORDER BY id DESC").map(
          (r) => r.stamp,
        ),
      );
    if (action === "read")
      return new Response(
        query("SELECT data FROM versions WHERE stamp=?", file)[0]?.data ||
          "null",
      );
    if (
      action !== "save" ||
      data?.format !== 2 ||
      !data.months ||
      !Array.isArray(data.rules)
    )
      return error(400);
    if (revision !== current) return error(409);
    const text = JSON.stringify(data);
    if (new TextEncoder().encode(text).length > 1800000) return error(413);
    const id = query(
      "INSERT INTO versions(stamp,data) VALUES(?,?) RETURNING id",
      Date.now() + "-" + crypto.randomUUID(),
      text,
    )[0].id;
    query("DELETE FROM versions WHERE id<=?", id - 30);
    return Response.json(id);
  }
}
async function route(req, env) {
  const { origin, pathname } = new URL(req.url);
  if (!env.LEDGER_KEY || env.LEDGER_KEY.trim().length < 32)
    return new Response(
      "Setup required. Set LEDGER_KEY to a unique random secret of at least 32 characters in your Cloudflare Worker settings and redeploy.",
      { status: 503 },
    );
  if (req.method === "POST") {
    if (req.headers.get("origin") !== origin) return error(403);
    if (Number(req.headers.get("content-length")) > 2000000) return error(413);
  } else if (req.method !== "GET") return error(405);
  if (["/ledger.js", "/style.css", "/model.js"].includes(pathname))
    return env.ASSETS.fetch(req);
  if (!["/", "/login", "/logout", "/sync"].includes(pathname))
    return error(404);
  const res = await env.LEDGER.getByName("private").fetch(req);
  if (res.status !== 204) return res;
  const page = await env.ASSETS.fetch(new Request(origin + "/", req));
  return new Response(
    (await page.text()).replace(
      '<script src="ledger.js">',
      '<script>window.ledgerHosted=true</script><script src="ledger.js">',
    ),
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
export default {
  async fetch(req, env) {
    const res = await route(req, env);
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "private, no-store");
    out.headers.set("X-Content-Type-Options", "nosniff");
    out.headers.set("Referrer-Policy", "same-origin");
    out.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    );
    return out;
  },
};
