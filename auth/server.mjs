// Better Auth service. /api/auth/* is public (through the web proxy).
// /internal/* is only for the Python API and needs the shared secret.
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { betterAuth } from "better-auth";
import { toNodeHandler } from "better-auth/node";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";

const env = process.env;
for (const key of ["DATABASE_URL", "BETTER_AUTH_SECRET", "INTERNAL_SECRET", "APP_URL"]) {
  if (!env[key]) throw new Error(`Missing environment variable ${key}`);
}
if (env.BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");

const options = {
  database: new pg.Pool({ connectionString: env.DATABASE_URL }),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.APP_URL,
  trustedOrigins: [env.APP_URL, ...(env.EXTRA_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)],
  // No public registration: accounts are created by the MD.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 300,
    customRules: { "/sign-in/email": { window: 60, max: 10 }, "/get-session": false },
  },
  advanced: { ipAddress: { ipAddressHeaders: ["x-forwarded-for"] } },
  telemetry: { enabled: false },
};

const { runMigrations } = await getMigrations(options);
await runMigrations();
const auth = betterAuth(options);
const ctx = await auth.$context;

async function createUser({ email, name, password }) {
  const lower = String(email).trim().toLowerCase();
  const found = await ctx.internalAdapter.findUserByEmail(lower);
  if (found) return { id: found.user.id, created: false };
  const hash = await ctx.password.hash(password);
  const user = await ctx.internalAdapter.createUser({ email: lower, name, emailVerified: true }, { method: "admin" });
  await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: hash });
  return { id: user.id, created: true };
}

// First run: create the MD account.
if (env.MD_EMAIL && env.MD_PASSWORD) {
  if (env.MD_PASSWORD.length < 8) throw new Error("MD_PASSWORD must be at least 8 characters");
  await createUser({ email: env.MD_EMAIL, name: env.MD_NAME || "Managing Director", password: env.MD_PASSWORD });
}

const authHandler = toNodeHandler(auth);

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const secretOk = (given = "") => {
  const a = Buffer.from(given), b = Buffer.from(env.INTERNAL_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
};
async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error("Body too large");
  }
  return JSON.parse(raw || "{}");
}

async function internal(req, res, path) {
  if (!secretOk(req.headers["x-internal-secret"])) return send(res, 403, { error: "forbidden" });
  if (req.method === "POST" && path === "/internal/users") {
    const body = await readJson(req);
    if (!body.email || !body.name || String(body.password || "").length < 8) return send(res, 400, { error: "invalid" });
    return send(res, 200, await createUser(body));
  }
  const m = path.match(/^\/internal\/users\/([^/]+)(\/password|\/sessions)?$/);
  if (m) {
    const [, id, sub] = m;
    if (req.method === "POST" && sub === "/password") {
      const { password } = await readJson(req);
      if (String(password || "").length < 8) return send(res, 400, { error: "invalid" });
      await ctx.internalAdapter.updatePassword(id, await ctx.password.hash(password));
      await ctx.internalAdapter.deleteUserSessions(id);
      return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE" && sub === "/sessions") {
      await ctx.internalAdapter.deleteUserSessions(id);
      return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE" && !sub) {
      await ctx.internalAdapter.deleteUser(id);
      return send(res, 200, { ok: true });
    }
  }
  return send(res, 404, { error: "not found" });
}

http
  .createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://x").pathname;
      if (path === "/health") return send(res, 200, { ok: true });
      if (path.startsWith("/internal/")) return await internal(req, res, path);
      if (path.startsWith("/api/auth/")) return await authHandler(req, res);
      send(res, 404, { error: "not found" });
    } catch (err) {
      console.error(err);
      if (!res.headersSent) send(res, 500, { error: "server error" });
    }
  })
  .listen(Number(env.PORT || 9090), env.HOST || "0.0.0.0", () => console.log("auth service ready"));
