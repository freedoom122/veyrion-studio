'use strict';
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto").webcrypto;
const bundle = fs.readFileSync(path.join(__dirname, "../client/app-auth-fixed.js"), "utf8");
const start = bundle.indexOf('  var SOCIAL_AUTH_PENDING_KEY = ');
const end = bundle.indexOf('  function openAuth(mode)', start);
assert(start >= 0 && end > start);
const create = new Function("fetch", "document", "$", "window", "location", "sessionStorage", "authRequest", "setCustomerSession", "closeAuth", "restoreCustomerSession", "openAuth", 'const SUPABASE_URL="https://example.supabase.co", SUPABASE_PUBLIC_KEY="public";\n' + bundle.slice(start,end) + '\nreturn {startSocialSignIn, handleSocialAuthReturn, showEnabledSocialProviders};');
const key = "veyrion.auth.pkce.v1";
function setup(urlPath, settings, options = {}) {
  const values = new Map(), elements = new Map(), navigations = [], exchanges = [], sessions = [], actions = [];
  function element(tag) {
    return {tag, dataset:{}, style:{}, children:[], attrs:{},
      setAttribute(k,v) { this.attrs[k]=v; }, appendChild(child) { this.children.push(child); },
      replaceChildren(...children) { this.children=children; },
      querySelectorAll() { return this.children.filter(c=>c.tag==="button"); },
      addEventListener(name,fn) { this[name]=fn; }
    };
  }
  elements.set("#auth-switch",{parentNode:{insertBefore(e){elements.set("#"+e.id,e);}}});
  elements.set("#auth-login-error",element("p"));
  const location = new URL("https://veyrionstudios.com"+urlPath);
  location.assign = location.replace = value => navigations.push(value);
  const win = {crypto, VeyrionPolicies:{hasAccepted:()=>options.accepted !== false},
    history:{state:null,replaceState(_,empty,url){
      navigations.push(url);
      location.href = new URL(url,location.origin).href;
    }}};
  const store = {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const api = create(async()=>{if(options.settingsError) throw Error("offline"); return {ok:true,json:async()=>settings};},
    {createElement:element},q=>elements.get(q),win,location,store,
    async (url,body)=>{exchanges.push({url,body});if(options.exchangeError) throw Error("mock failure");return {access_token:"test-only"};},
    session=>{sessions.push(session);return true;},()=>actions.push("close"),()=>actions.push("restore"),mode=>actions.push(mode));
  return {api,values,elements,navigations,exchanges,sessions,actions};
}
const tick = () => new Promise(resolve=>setImmediate(resolve));
(async()=>{
  for (const [settings,options] of [[{external:{google:false,github:true}},{}],[{},{}],[{external:{google:"true"}},{}],[null,{settingsError:true}]]) {
    const t=setup("/contact",settings,options);
    t.api.showEnabledSocialProviders(); await tick();
    assert(!t.elements.has("#auth-social-options"),"Absent/disabled/failed settings must not render");
    await t.api.startSocialSignIn("google",{});
    assert.deepEqual(t.navigations,[]);
  }
  const contact=setup("/contact",{external:{google:true,github:true,azure:true}});
  contact.api.showEnabledSocialProviders(); await tick();
  const controls=contact.elements.get("#auth-social-options").children[1];
  assert.deepEqual(controls.children.map(x=>x.textContent),["Google"]);
  await contact.api.startSocialSignIn("github",controls);
  assert.deepEqual(contact.navigations,[]);
  await contact.api.startSocialSignIn("google",controls);
  await contact.api.startSocialSignIn("google",controls);
  assert.equal(contact.navigations.length,1);
  const request=new URL(contact.navigations[0]), pending=contact.values.get(key), attempt=JSON.parse(pending);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(attempt.verifier));
  assert.equal(request.origin,"https://example.supabase.co");
  assert.equal(request.pathname,"/auth/v1/authorize");
  assert.equal(request.searchParams.get("provider"),"google");
  assert.equal(request.searchParams.get("redirect_to"),"https://veyrionstudios.com/account");
  assert.equal(request.searchParams.get("code_challenge"),Buffer.from(digest).toString("base64url"));
  assert.equal(request.searchParams.get("code_challenge_method"),"s256");
  assert.ok(!request.href.includes(attempt.verifier));
  assert.equal(attempt.origin,"https://veyrionstudios.com");
  const noConsent=setup("/account",{external:{google:true}},{accepted:false});
  noConsent.api.showEnabledSocialProviders(); await tick();
  await noConsent.api.startSocialSignIn("google",noConsent.elements.get("#auth-social-options").children[1]);
  assert.deepEqual(noConsent.navigations,[]);

  const callback=setup("/account?code=fake-code&sb_flow_id=mock");
  callback.values.set(key,pending);
  assert.equal(callback.api.handleSocialAuthReturn(),true); await tick();
  assert.deepEqual(callback.exchanges,[{url:"/auth/v1/token?grant_type=pkce",body:{auth_code:"fake-code",code_verifier:attempt.verifier}}]);
  assert.equal(callback.sessions.length,1);
  assert.deepEqual(callback.navigations,["/account","/contact"]);
  assert(!callback.values.has(key));
  assert.equal(callback.api.handleSocialAuthReturn(),false);

  for (const [url,stored,options] of [
    ["/account?code=fake-code",null,{}],
    ["/account#error=access_denied",pending,{}],
    ["/account#access_token=unexpected-token&refresh_token=unexpected-refresh",pending,{}],
    ["/account?code=a&code=b",pending,{}],
    ["/account?code=fake-code",JSON.stringify({...attempt,startedAt:Date.now()-16*60000}),{}],
    ["/account?code=fake-code",JSON.stringify({...attempt,origin:"https://other.example.test"}),{}],
    ["/account?code=fake-code",JSON.stringify({...attempt,provider:"github"}),{}],
    ["/account?code=fake-code",pending,{accepted:false}],
    ["/account?code=fake-code",pending,{exchangeError:true}]
  ]) {
    const failed=setup(url,null,options);
    if(stored) failed.values.set(key,stored);
    assert.equal(failed.api.handleSocialAuthReturn(),true); await tick();
    assert.equal(failed.exchanges.length,options.exchangeError?1:0);
    assert.deepEqual(failed.navigations,["/account"]);
    assert.deepEqual(failed.actions,["restore","login"]);
    assert.match(failed.elements.get("#auth-login-error").textContent,/continue with email/);
    assert(!failed.values.has(key));
    assert.equal(failed.api.handleSocialAuthReturn(),false);
  }
  const reset=setup("/reset-password.html?code=recovery-specific");
  reset.values.set(key,pending);
  assert.equal(reset.api.handleSocialAuthReturn(),false);
  assert.deepEqual(reset.navigations,[]);
  console.log("PASS: fail-closed Google settings; consent; S256 verifier; safe same-origin callback; single use; invalid/expired/cancelled/network fail; refresh and public reset isolation");
})().catch(error=>{console.error(error);process.exitCode=1;});
