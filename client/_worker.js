/* Veyrion customer remember-me. This route never handles administrator sessions. */
const ROUTE = "/_session/customer";
const COOKIE = "__Host-veyrion_customer_refresh";
const LIFETIME = 7 * 24 * 60 * 60;
const MAX_BODY_BYTES = 8192;
const AUTH = "https://dhqtzbagyvsoooyjqauh.supabase.co/auth/v1";
const AUTH_KEY = "sb_publishable_1zqs825S2m9GA1lIgTkzIA_IYdxO7p6"; // Public Supabase key; not a secret.
const enc = new TextEncoder();
const dec = new TextDecoder();
const validText = (s, max) => typeof s === "string" && s.length > 0 && s.length <= max;
const validId = s => /^[A-Za-z0-9_-]{22}$/.test(s || "");
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = value => {
  if (!/^[A-Za-z0-9_-]+$/.test(value || "")) throw new Error("Invalid encoding");
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base + "=".repeat((4 - base.length % 4) % 4)), c => c.charCodeAt(0));
};
const now = () => Math.floor(Date.now() / 1000);

function cookie(value, seconds) {
  return COOKIE + "=" + value + "; Max-Age=" + seconds + "; Path=/; Secure; HttpOnly; SameSite=Strict";
}
function reply(status, body, setCookie) {
  const headers = {
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store, private",
    "Pragma":"no-cache",
    "X-Content-Type-Options":"nosniff",
  };
  if (setCookie) headers["Set-Cookie"] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
}
async function keyFor(origin, binding) {
  if (typeof binding !== "string" || binding.length > 100) return null;
  try {
    const bytes = decode(binding.trim());
    if (bytes.length !== 32) return null;
    return {
      key: await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt","decrypt"]),
      aad: enc.encode(COOKIE + ":v1:" + origin),
    };
  } catch (_) { return null; }
}
async function seal(state, secrets) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:"AES-GCM", iv, additionalData:secrets.aad}, secrets.key, enc.encode(JSON.stringify(state)));
  return "v1." + encode(iv) + "." + encode(new Uint8Array(cipher));
}
async function unseal(request, secrets) {
  const pairs = (request.headers.get("Cookie") || "").split(/;\s*/);
  const own = pairs.filter(pair => pair.startsWith(COOKIE + "="));
  if (own.length !== 1 || own[0].length > 4096) return null;
  const [version, iv, cipher, ...rest] = own[0].slice(COOKIE.length + 1).split(".");
  if (version !== "v1" || !cipher || rest.length) return null;
  try {
    const bytes = decode(iv);
    if (bytes.length !== 12) return null;
    const value = await crypto.subtle.decrypt({name:"AES-GCM", iv:bytes, additionalData:secrets.aad}, secrets.key, decode(cipher));
    const state = JSON.parse(dec.decode(value));
    if (!validId(state.id) || !validText(state.refresh,1024) || !validText(state.subject,128) ||
      !Number.isInteger(state.exp) || state.exp <= now() || state.exp > now()+LIFETIME) return null;
    return state;
  } catch (_) { return null; }
}
async function boundedJSON(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(dec.decode(result));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch (_) { return null; }
}
async function upstream(path, {body, token}={}) {
  const headers = {"apikey":AUTH_KEY, "Content-Type":"application/json"};
  if (token) headers.Authorization = "Bearer " + token;
  return fetch(AUTH + path, {method:body || path.startsWith("/logout") ? "POST" : "GET",
    headers, body:body ? JSON.stringify(body) : undefined, redirect:"error", signal:AbortSignal.timeout(7000)});
}
async function exchange(state) {
  const r = await upstream("/token?grant_type=refresh_token",{body:{refresh_token:state.refresh}});
  if (!r.ok) return {unavailable:r.status === 429 || r.status >= 500};
  const data = await r.json();
  if (!validText(data?.access_token,6144) || !validText(data?.refresh_token,1024) || data.user?.id !== state.subject) return {};
  const expiresAt = Number.isFinite(data.expires_at) ? data.expires_at : now() + Number(data.expires_in);
  if (!Number.isFinite(expiresAt) || expiresAt <= now()) return {};
  return {data:{...data,expires_at:expiresAt}};
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== ROUTE) return env.ASSETS.fetch(request);
    if (request.method !== "POST") return reply(405,{error:"Method not allowed."});
    if (url.protocol !== "https:" || request.headers.get("Origin") !== url.origin ||
        request.headers.get("X-Veyrion-Session") !== "1" ||
        !/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") || "")) {
      return reply(403,{error:"Request not allowed."});
    }
    const body = await boundedJSON(request);
    if (!body || !["remember","restore","logout"].includes(body.action)) return reply(400,{error:"Invalid request."});
    if (body.action !== "remember" && !validId(body.id)) return reply(400,{error:"Invalid request."});
    const secrets = await keyFor(url.origin,env.VEYRION_CUSTOMER_SESSION_KEY);
    if (!secrets) return reply(503,{error:"Remembered sign-in is unavailable."});
    try {
      if (body.action === "remember") {
        if (!validText(body.accessToken,6144) || !validText(body.refreshToken,1024)) return reply(400,{error:"Invalid request."});
        const r = await upstream("/user",{token:body.accessToken});
        if (!r.ok) return reply(r.status === 429 || r.status >= 500 ? 503 : 401,{error:"Remembered sign-in is unavailable."});
        const user = await r.json();
        if (!validText(user?.id,128)) return reply(401,{error:"Remembered sign-in is unavailable."});
        const state = {id:encode(crypto.getRandomValues(new Uint8Array(16))),subject:user.id,refresh:body.refreshToken,exp:now()+LIFETIME};
        return reply(200,{remembered:true,id:state.id,expiresAt:state.exp},cookie(await seal(state,secrets),LIFETIME));
      }
      const state = await unseal(request,secrets);
      if (body.action === "logout") {
        if (state && state.id !== body.id) return reply(409,{error:"This browser already has a newer remembered sign-in."});
        let revoked = false;
        if (state) {
          try {
            const result = await exchange(state);
            revoked = result.data ? (await upstream("/logout?scope=local",{token:result.data.access_token})).ok : false;
          } catch (_) {}
        }
        return reply(200,{signedOut:true,revoked},cookie("",0));
      }
      if (!state) return reply(401,{error:"Remembered sign-in expired."},cookie("",0));
      if (state.id !== body.id) return reply(409,{error:"This browser already has a newer remembered sign-in."});
      const result = await exchange(state);
      if (result.unavailable) return reply(503,{error:"Remembered sign-in is temporarily unavailable."});
      if (!result.data) return reply(401,{error:"Remembered sign-in expired."},cookie("",0));
      state.refresh = result.data.refresh_token;
      const seconds = state.exp - now();
      if (seconds <= 0) return reply(401,{error:"Remembered sign-in expired."},cookie("",0));
      // Never return the rotated refresh token to browser JavaScript.
      return reply(200,{access_token:result.data.access_token,expires_at:result.data.expires_at,expiresAt:state.exp},
        cookie(await seal(state,secrets),seconds));
    } catch (_) { return reply(503,{error:"Remembered sign-in is temporarily unavailable."}); }
  }
};
