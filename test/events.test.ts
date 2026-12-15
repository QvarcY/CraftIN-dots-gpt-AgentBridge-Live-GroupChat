import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { makeOAuth } from '../src/oauth.ts';
import { makeServer } from '../src/server.ts';
import { makeEvents, parseSecret, publicIPv4, callbackURL, signature, subscriptionID } from '../src/events.ts';
const secret='whsec_'+Buffer.alloc(32,7).toString('base64');
const params={name:'bridge.probe.created',arguments:{room_id:'dot-probe'},delivery:{mode:'webhook',url:'https://receiver.example.com/callback',secret},cursor:null};
test('callback URL, secret and address safeguards',()=>{
  assert.equal(parseSecret(secret).length,32);
  for(const s of ['whsec_a','whsec_'+Buffer.alloc(65).toString('base64'),'invalid'])assert.throws(()=>parseSecret(s));
  for(const u of ['http://receiver.example.com','https://127.0.0.1','https://user@receiver.example.com','https://receiver.example.com:8443','https://receiver.example.com/#x','https://[::1]'])assert.throws(()=>callbackURL(u));
  for(const ip of ['127.0.0.1','10.1.1.1','100.64.1.1','169.254.169.254','172.31.0.1','192.168.1.1','198.19.1.1','198.51.100.1','203.0.113.1','224.1.1.1','::1'])assert.equal(publicIPv4(ip),false);
  assert.equal(publicIPv4('8.8.8.8'),true);
  assert.equal(signature(secret,'id','123','{}'),'v1,'+createHmac('sha256',Buffer.alloc(32,7)).update('id.123.{}').digest('base64'));
});
test('signed challenge, idempotency, filter, recheck, persistence, unsubscribe and expiration',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bridge-events-'));let t=1000000;let allowed=true;const calls:any[]=[];
  const opts={dir,hosts:['receiver.example.com'],principal:'owner',authorize:async()=>allowed?'ok':'invalid',now:()=>t,polling:false,log:()=>{},deliver:async(_url:string,headers:Record<string,string>,body:string)=>{
    const p=JSON.parse(body);calls.push({p,headers});
    assert.equal(headers['webhook-signature'],signature(secret,headers['webhook-id'],headers['webhook-timestamp'],body));
    return {status:200,body:JSON.stringify({challenge:p.challenge})};
  }};
  let e=makeEvents(opts);
  try{
    const list:any=await e.handle('events/list',{},'Bearer test','owner');assert.equal(list.events.length,1);
    await assert.rejects(e.handle('events/subscribe',params,'Bearer test','other'));
    await assert.rejects(e.handle('events/subscribe',{...params,delivery:{...params.delivery,url:'https://unapproved.example.org/x'}},'Bearer test','owner'));
    const a:any=await e.handle('events/subscribe',params,'Bearer test','owner');
    const b:any=await e.handle('events/subscribe',params,'Bearer test','owner');
    assert.equal(a.id,b.id);assert.equal(a.id,subscriptionID('owner',params.delivery.url,'dot-probe'));assert.equal(calls.length,1);
    await e.trigger('chatgpt-probe');assert.equal(calls.length,1);
    const result:any=await e.trigger('dot-probe');assert.equal(result.results[0].outcome,'accepted');assert.equal(calls.length,2);
    allowed=false;await e.trigger('dot-probe');assert.equal(calls.length,2);allowed=true;
    e.close();e=makeEvents(opts);await e.trigger('dot-probe');assert.equal(calls.length,2);
    await e.handle('events/subscribe',params,'Bearer test','owner');
    await e.handle('events/unsubscribe',{...params,delivery:{mode:'webhook',url:params.delivery.url}},'Bearer test','owner');
    await e.trigger('dot-probe');assert.equal(calls.length,2);
    await e.handle('events/subscribe',{...params,ttlMs:100},'Bearer test','owner');t+=101;
    await e.trigger('dot-probe');assert.equal(calls.length,3);
    assert.ok(!readFileSync(join(dir,'status.json'),'utf8').includes(secret));
  }finally{e.close();rmSync(dir,{recursive:true,force:true});}
});
test('bad verification response never stores subscription',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bridge-events-'));const e=makeEvents({dir,hosts:['receiver.example.com'],principal:'owner',authorize:async()=>'ok',polling:false,log:()=>{},deliver:async()=>({status:200,body:'{}'})});
  try{await assert.rejects(e.handle('events/subscribe',params,'Bearer test','owner'),/Callback endpoint/);const r:any=await e.trigger('dot-probe');assert.equal(r.results.length,0);}finally{e.close();rmSync(dir,{recursive:true,force:true});}
});

test('authenticated HTTP event discovery and subscription are opt-in',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bridge-events-http-'));
  const config={resource:'https://bridge.example/mcp',issuer:'https://auth.example',endpoint:'https://auth.example/introspect',clientId:'probe',clientSecret:'synthetic',subject:'owner',accessTokenKindClaim:'token_use',accessTokenKindValue:'access'};
  const oauth=makeOAuth(config,async()=>Response.json({active:true,iss:config.issuer,aud:config.resource,sub:config.subject,exp:Math.floor(Date.now()/1000)+60,scope:'bridge:read',token_use:'access'}));
  const events=makeEvents({dir,hosts:['receiver.example.com'],principal:oauth.principal,authorize:oauth.authorize,polling:false,log:()=>{},deliver:async(_url,_headers,body)=>({status:200,body:JSON.stringify({challenge:JSON.parse(body).challenge})})});
  assert.throws(()=>makeServer('a'.repeat(32),events),/Events require OAuth/);
  const audit: Record<string, unknown>[]=[];
  const server=makeServer(oauth,events,record=>audit.push(record));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+(server.address() as any).port+'/mcp';
    const rpc=(method:string,params:any={},authorized=true)=>fetch(base,{method:'POST',headers:{...(authorized?{authorization:'Bearer sample'}:{}),'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2026-07-28','mcp-method':method},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{...params,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})});
    assert.equal((await rpc('events/list',{},false)).status,401);
    assert.deepEqual((await (await rpc('server/discover')).json()).result.capabilities.events,{});
    const complete=async(method:string,params:any={})=>{
      const response=await rpc(method,params);
      assert.equal(response.status,200);
      const envelope=await response.json();
      assert.equal(envelope.jsonrpc,'2.0');
      assert.equal(envelope.id,1);
      assert.equal(envelope.error,undefined);
      assert.equal(envelope.result.resultType,'complete');
      assert.equal(envelope.result._meta['io.modelcontextprotocol/serverInfo'].name,'craftin-agentbridge');
      return envelope.result;
    };
    assert.equal((await complete('events/list')).events[0].name,'bridge.probe.created');
    assert.match((await complete('events/subscribe',params)).id,/^sub_/);
    const removed=await complete('events/unsubscribe',{...params,delivery:{mode:'webhook',url:params.delivery.url}});
    assert.deepEqual(Object.keys(removed).sort(),['_meta','resultType']);
    assert.equal((await events.trigger('dot-probe'))?.results.length,0);
    assert.ok(audit.some(r=>r.method==='events/list'&&r.http===401));
    assert.ok(audit.some(r=>r.method==='server/discover'&&r.http===200&&r.events_capability===true));
    assert.ok(audit.some(r=>r.method==='events/list'&&r.http===200&&r.event_count===1&&r.probe_advertised===true&&r.complete===true));
    assert.ok(audit.some(r=>r.method==='events/subscribe'&&r.http===200&&r.complete===true));
    const serialized=JSON.stringify(audit);
    for(const sensitive of [secret,'Bearer sample','receiver.example.com','owner'])assert.ok(!serialized.includes(sensitive));
  }finally{server.close();await once(server,'close');events.close();rmSync(dir,{recursive:true,force:true});}
});
