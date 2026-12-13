const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto").webcrypto;
const bundle = fs.readFileSync(process.argv[2] || path.join(__dirname, "../client/app-auth-fixed.js"), "utf8");
const start = bundle.indexOf('  var SOCIAL_AUTH_PENDING_KEY = ');
const end = bundle.indexOf('  function openAuth(mode)', start);
assert(start >= 0 && end > start);
const create = new Function("fetch", "document", "$", "window", "location", "sessionStorage", "authRequest", "setCustomerSession", "closeAuth", "restoreCustomerSession", "openAuth", 'const SUPABASE_URL="https://example.supabase.co", SUPABASE_PUBLIC_KEY="public";\n' + bundle.slice(start,end) + '\nreturn {startSocialSignIn, handleSocialAuthReturn, showEnabledSocialProviders};');
const key = "veyrion.auth.pkce.v1";
function setup(urlPath, settings) {
  const values = new Map(), elements = new Map(), navigations = [], exchanges = [], sessions = [], actions = [];
  function element(tag) {
    return {tag, dataset:{}, style:{}, children:[], attrs:{},
      setAttribute(k,v) { this.attrs[k]=v; },
      appendChild(child) { this.children.push(child); },
      replaceChildren(...children) { this.children=children; },
      querySelectorAll() { return this.children.filter(c=>c.tag==="button"); },
      addEventListener(name,fn) { this[name]=fn; }
    };
  }
  elements.set("#auth-switch",{parentNode:{insertBefore(e){elements.set("#"+e.id,e);}}});
  elements.set("#auth-login-error",element("p"));
  const location=new URL("https://veyrionstudios.com"+urlPath);
  location.assign=location.replace=value=>navigations.push(value);
  const win={crypto,history:{state:null,replaceState(_,empty,url){navigations.push(url);}}};
  const store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const api=create(async()=>({ok:true,json:async()=>settings}),{createElement:element},q=>elements.get(q),win,location,store,
    async (url,body)=>{exchanges.push({url,body});return {access_token:"test-only"};},
    session=>{sessions.push(session);return true;},()=>actions.push("close"),()=>actions.push("restore"),mode=>actions.push(mode));
  return {api,values,elements,navigations,exchanges,sessions,actions};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  const disabled=setup("/contact",{external:{google:false,facebook:false}});
  disabled.api.showEnabledSocialProviders();
  await tick();
  assert(!disabled.elements.has("#auth-social-options"),"Disabled providers must not render");

  const contact=setup("/contact",{external:{google:true,github:false,gitlab:true,facebook:true,azure:true,discord:false,other:true}});
  contact.api.showEnabledSocialProviders();
  await tick();
  const controls=contact.elements.get("#auth-social-options").children[1];
  assert.deepEqual(controls.children.map(x=>x.textContent),["Google","GitLab","Facebook","Microsoft"]);
  await contact.api.startSocialSignIn("azure",controls);
  const request=new URL(contact.navigations[0]); const pending=contact.values.get(key);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.parse(pending).verifier));
  assert.equal(request.origin,"https://example.supabase.co");
  assert.equal(request.pathname,"/auth/v1/authorize");
  assert.equal(request.searchParams.get("provider"),"azure");
  assert.equal(request.searchParams.get("scopes"),"email");
  assert.equal(request.searchParams.get("redirect_to"),"https://veyrionstudios.com/account");
  assert.equal(request.searchParams.get("code_challenge"),Buffer.from(digest).toString("base64url"));
  assert.equal(request.searchParams.get("code_challenge_method"),"s256");

  const callback=setup("/account?code=fake-code&sb_flow_id=mock");
  assert.equal(callback.api.handleSocialAuthReturn(),false,"No verifier: do not handle callback");
  callback.values.set(key,pending);
  assert.equal(callback.api.handleSocialAuthReturn(),true);
  await tick();
  assert.deepEqual(callback.exchanges,[{url:"/auth/v1/token?grant_type=pkce",body:{auth_code:"fake-code",code_verifier:JSON.parse(pending).verifier}}]);
  assert.equal(callback.sessions.length,1);
  assert.deepEqual(callback.navigations,["/account","/contact"]);
  assert(!callback.values.has(key),"Verifier must be single-use");
  assert.equal(callback.api.handleSocialAuthReturn(),false);

  const failed=setup("/account#error=access_denied");
  failed.values.set(key,pending);
  assert.equal(failed.api.handleSocialAuthReturn(),true);
  assert.deepEqual(failed.exchanges,[]);
  assert.deepEqual(failed.actions,["restore","login"]);
  assert.match(failed.elements.get("#auth-login-error").textContent,/continue with email/);
  console.log("Passed: configured providers only; valid S256 and Microsoft email scope; same-tab exchange; URL cleanup and replay protection; Contact return; email fallback.");
})().catch(error=>{console.error(error);process.exitCode=1;});
