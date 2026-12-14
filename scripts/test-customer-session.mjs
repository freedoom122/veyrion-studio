
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const source = await readFile(new URL("../client/_worker.js", import.meta.url), "utf8");
const {default:worker} = await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

const originalNow=Date.now;
const origin="https://veyrionstudios.com";
const endpoint=origin+"/_session/customer";
const env={VEYRION_CUSTOMER_SESSION_KEY:Buffer.alloc(32,7).toString("base64url"),ASSETS:{fetch:()=>new Response("asset")}};
const calls=[];
let mode="ok";
const fixtures={subject:"synthetic-account-id",refresh:"fixture-refresh-original"};
const response=(body,status=200)=>new Response(body===null?null:JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
globalThis.fetch=async (url,options)=>{
  calls.push({url,method:options.method,authorization:options.headers.Authorization,body:options.body&&JSON.parse(options.body)});
  assert.match(url,/^https:\/\/dhqtzbagyvsoooyjqauh\.supabase\.co\/auth\/v1\//);
  if(url.endsWith("/user")) return response({id:fixtures.subject});
  if(url.includes("/token?")){
    if(mode==="unavailable")return response({},429);
    if(mode==="rejected")return response({},400);
    return response({user:{id:fixtures.subject},access_token:"fixture-access-new",refresh_token:"fixture-refresh-rotated",expires_in:3600});
  }
  assert.ok(url.endsWith("/logout?scope=local"));
  return response(null,204);
};
const send=(data,cookie,overrides={},url=endpoint)=>worker.fetch(new Request(url,{method:"POST",
  headers:{Origin:new URL(url).origin,"X-Veyrion-Session":"1","Content-Type":"application/json",...(cookie?{Cookie:cookie}:{}),...overrides},
  body:JSON.stringify(data)}),env);
const val=r=>r.headers.get("set-cookie");
const getPair=r=>val(r).split(";")[0];
try{
  const unsafe=await send({action:"remember",accessToken:"fixture-access",refreshToken:fixtures.refresh},null,{Origin:"https://another-example.invalid"});
  assert.equal(unsafe.status,403);
  assert.equal(calls.length,0);
  assert.equal(await (await worker.fetch(new Request(origin+"/services"),env)).text(),"asset");
  const blank=await worker.fetch(new Request(endpoint,{method:"POST",headers:{Origin:origin,"X-Veyrion-Session":"1","Content-Type":"application/json"},body:'{"action":"restore","id":"0123456789012345678901"}'}),{...env,VEYRION_CUSTOMER_SESSION_KEY:undefined});
  assert.equal(blank.status,503);
  const begin=await send({action:"remember",accessToken:"fixture-access",refreshToken:fixtures.refresh});
  assert.equal(begin.status,200);
  assert.equal(begin.headers.get("cache-control"),"no-store, private");
  assert.match(val(begin),/^__Host-veyrion_customer_refresh=v1\..+; Max-Age=604800; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  assert.ok(!val(begin).includes(fixtures.refresh));
  const marked=await begin.json();
  assert.equal(Object.keys(marked).sort().join(","),"expiresAt,id,remembered");
  const request={action:"restore",id:marked.id};
  const restore=await send(request,getPair(begin));
  assert.equal(restore.status,200);
  const session=await restore.json();
  assert.deepEqual(Object.keys(session).sort(),["access_token","expiresAt","expires_at"]);
  assert.equal(session.access_token,"fixture-access-new");
  assert.equal(session.expiresAt,marked.expiresAt);
  assert.ok(!val(restore).includes("fixture-refresh-rotated"));
  const stale=await send({action:"logout",id:"0123456789012345678901"},getPair(restore));
  assert.equal(stale.status,409);
  assert.equal(val(stale),null);
  const otherHost=await send(request,getPair(restore),{},"https://a.veyrion-studios.pages.dev/_session/customer");
  assert.equal(otherHost.status,401);
  assert.match(val(otherHost),/Max-Age=0/);
  mode="unavailable";
  const transient=await send(request,getPair(restore));
  assert.equal(transient.status,503);
  assert.equal(val(transient),null);
  mode="rejected";
  const rejected=await send(request,getPair(restore));
  assert.equal(rejected.status,401);
  assert.match(val(rejected),/Max-Age=0/);
  mode="ok";
  const logout=await send({action:"logout",id:marked.id},getPair(restore));
  assert.equal(logout.status,200);
  assert.match(val(logout),/Max-Age=0/);
  assert.ok((await logout.json()).revoked);
  assert.equal(calls.at(-1).method,"POST");
  assert.equal(calls.at(-1).authorization,"Bearer fixture-access-new");
  Date.now=()=>marked.expiresAt*1000;
  const expired=await send(request,getPair(restore));
  assert.equal(expired.status,401);
  assert.match(val(expired),/Max-Age=0/);
  assert.equal(calls.at(-1).url,"https://dhqtzbagyvsoooyjqauh.supabase.co/auth/v1/logout?scope=local");
  console.log("Customer-session tests passed: encrypted bounded cookie, origin isolation, restore/rotation, upstream failure, logout and static passthrough.");
} finally { Date.now=originalNow; }
