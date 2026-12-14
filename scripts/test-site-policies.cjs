const A=require("node:assert/strict"),F=require("node:fs"),P=require("node:path"),V=require("node:vm");
const script=F.readFileSync(process.argv[2]||P.join(__dirname,"../client/site-policies.js"),"utf8");
function make(pathname,saved=new Map(),storageThrows=false){
  const events={},panelEvents={},focus=[];
  const message={hidden:true,textContent:""}; const title={focus(){focus.push("title")}};
  const pane={open:false,setAttribute(){},querySelector(q){return q==="h2"?title:message;}, addEventListener(k,fn){panelEvents[k]=fn;},showModal(){this.open=true;},close(){this.open=false;panelEvents.close();}};
  const originFocus={isConnected:true,focus(){focus.push("origin")}};
  const body={appendChild(){}};
  const doc={readyState:"complete",body,activeElement:originFocus,querySelector(){return null},createElement(tag){A.equal(tag,"dialog");return pane;},addEventListener(k,fn,capture){A.equal(capture,true);events[k]=fn;}};
  const localStorage={getItem(k){if(storageThrows)throw Error("blocked");return saved.get(k)||null;},setItem(k,v){if(storageThrows)throw Error("blocked");saved.set(k,v);}};
  const window={};V.runInNewContext(script,{window,document:doc,location:{pathname},localStorage,Date});
  return {window,events,pane,panelEvents,focus,message,saved,choose(choice){panelEvents.click({target:{closest(sel){A.equal(sel,"[data-choice]");return{dataset:{choice}};}}});}};
}
function act(env,type,{isAccount=true}={}){const counts={prevent:0,stop:0};env.events[type]({type,target:{closest(){return isAccount?{}:null;},matches(){return isAccount;}},preventDefault(){counts.prevent++;},stopImmediatePropagation(){counts.stop++;}});return counts;}
const browse=make("/");A.equal(browse.pane.open,true);A.match(browse.pane.innerHTML,/href="\/terms"/);A.match(browse.pane.innerHTML,/href="\/privacy"/);A.match(browse.pane.innerHTML,/href="\/cookies"/);A.equal(browse.focus[0],"title");
browse.choose("browse");A.equal(browse.pane.open,false);A.equal(browse.window.VeyrionPolicies.hasAccepted(),false);A.equal(browse.focus.at(-1),"origin");
const account=make("/account",browse.saved);A.equal(account.pane.open,false);A.deepEqual(act(account,"click"),{prevent:1,stop:1});A.equal(account.pane.open,true);A.match(account.message.textContent,/Accept the site terms/);
account.choose("accepted");A.equal(account.window.VeyrionPolicies.hasAccepted(),true);A.deepEqual(act(account,"click"),{prevent:0,stop:0});A.deepEqual(act(account,"submit"),{prevent:0,stop:0});
const blocked=make("/contact");blocked.panelEvents.cancel({preventDefault(){}});A.deepEqual(act(blocked,"submit"),{prevent:1,stop:1});A.deepEqual(act(blocked,"click",{isAccount:false}),{prevent:0,stop:0});
for(const p of ["/terms","/privacy.html","/cookies/"]){const legal=make(p);A.equal(legal.pane.open,false);}
const rejectedStorage=make("/",new Map(),true);rejectedStorage.choose("accepted");A.equal(rejectedStorage.window.VeyrionPolicies.hasAccepted(),true);
const old=make("/",new Map([["veyrion.siteTerms",JSON.stringify({version:"old",choice:"accepted"})]]));A.equal(old.window.VeyrionPolicies.hasAccepted(),false);A.equal(old.pane.open,true);
console.log("PASS: policy links, public legal pages, versioned choice, declining blocks sign-in and enquiry UI, accepting opens them, no storage fallback, keyboard dismissal, and focus.");
const expiry=180*24*60*60*1000;
const record=age=>new Map([["veyrion.siteTerms",JSON.stringify({version:"2026-12-13",choice:"accepted",chosenAt:new Date(Date.now()-age).toISOString()})]]);
A.equal(make("/",record(expiry-60000)).window.VeyrionPolicies.hasAccepted(),true);
const expired=make("/",record(expiry+60000));
A.equal(expired.window.VeyrionPolicies.hasAccepted(),false);
A.equal(expired.pane.open,true);
console.log("PASS: existing decisions survive until the cutoff and expire after 180 days.");
