import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, statSync, openSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';

const EVENT = 'bridge.probe.created';
export const ROOMS = ['chatgpt-probe', 'dot-probe'] as const;
const MAX_TTL = 15 * 60_000;
const DEFAULT_TTL = 10 * 60_000;
const object = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: any, allowed: string[]) => object(v) && Object.keys(v).every(k => allowed.includes(k));
export const definition = {
  name: EVENT, description: 'A single operator-triggered synthetic connectivity probe in the selected test room. No private messages or automatic reply loops.',
  delivery: ['webhook'],
  inputSchema: { type: 'object', properties: { room_id: { type: 'string', enum: ROOMS } }, required: ['room_id'], additionalProperties: false },
  payloadSchema: { type: 'object', properties: { room_id: { type: 'string', enum: ROOMS }, probe_id: { type: 'string' } }, required: ['room_id', 'probe_id'], additionalProperties: false }
};
class EventError extends Error {
  code: number; data?: object;
  constructor(code: number, message: string, data?: object) { super(message); this.code=code; this.data=data; }
}
const bad = () => new EventError(-32602, 'Invalid event parameters');
const cbError = (reason: string) => new EventError(-32015, 'Callback endpoint error', { reason });
export function parseSecret(value: unknown): Buffer {
  if (typeof value !== 'string' || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(value)) throw bad();
  const encoded = value.slice(6), b = Buffer.from(encoded, 'base64');
  if (b.length < 24 || b.length > 64 || b.toString('base64') !== encoded) throw bad();
  return b;
}
export function publicIPv4(ip: string) {
  if (isIP(ip) !== 4) return false;
  const [a,b,c] = ip.split('.').map(Number);
  return !(a===0 || a===10 || a===127 || a>=224 || (a===100 && b>=64 && b<=127) ||
    (a===169 && b===254) || (a===172 && b>=16 && b<=31) ||
    (a===192 && (b===0 || b===168 || (b===88 && c===99))) ||
    (a===198 && (b===18 || b===19 || (b===51 && c===100))) ||
    (a===203 && b===0 && c===113));
}
export function callbackURL(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048) throw bad();
  let u: URL;
  try { u = new URL(raw); } catch { throw bad(); }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.port || isIP(u.hostname) || !/^[a-z0-9.-]+$/.test(u.hostname) || !u.hostname.includes('.') || u.hostname.endsWith('.')) throw bad();
  return u;
}
export function signature(secret: string, id: string, time: string, body: string) {
  return 'v1,' + createHmac('sha256', parseSecret(secret)).update(id+'.'+time+'.'+body).digest('base64');
}
export function subscriptionID(principal: string, url: string, room: string) {
  return 'sub_' + createHash('sha256').update(JSON.stringify([principal,url,EVENT,{room_id:room}])).digest('hex');
}
type Response = { status: number; body: string };
type Delivery = (url: string, headers: Record<string,string>, body: string) => Promise<Response>;
type Subscription = { id: string; principal: string; room: string; url: string; secret: string; expires: number; verified: number; previous?: string; previousUntil?: number };
type Options = { dir: string; hosts: string[]; principal: string; authorize: (header: string | undefined) => Promise<string>; deliver?: Delivery; now?: () => number; polling?: boolean; log?: (line:string)=>void };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r,ms));
async function safePost(raw: string, headers: Record<string,string>, body: string): Promise<Response> {
  const u = callbackURL(raw);
  let timer: ReturnType<typeof setTimeout>;
  const addresses = await Promise.race([
    lookup(u.hostname,{all:true, family:4, verbatim:true}),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(cbError('timeout')),4000);})
  ]).finally(()=>clearTimeout(timer!));
  if (!addresses.length || addresses.some(a=>!publicIPv4(a.address))) throw cbError('address_blocked');
  const ip=addresses[0].address;
  return new Promise((ok,fail)=>{
    const req=request({hostname:u.hostname,servername:u.hostname,port:443,path:u.pathname+u.search,method:'POST',
      family:4,autoSelectFamily:false,agent:false,rejectUnauthorized:true,
      lookup:(_host,_options,done)=>done(null,ip,4),
      headers:{...headers,'content-length':String(Buffer.byteLength(body))}},res=>{
      const chunks: Buffer[]=[]; let size=0;
      res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>8192)res.destroy(new Error('response_limit'));else chunks.push(chunk)});
      res.on('end',()=>ok({status:res.statusCode??0,body:Buffer.concat(chunks).toString('utf8')}));
      res.on('error',fail);
    });
    const deadline=setTimeout(()=>req.destroy(cbError('timeout')),6000);
    req.on('close',()=>clearTimeout(deadline));req.on('error',fail);req.end(body);
  });
}
export function makeEvents(opts: Options) {
  const dir=resolve(opts.dir);
  const now=opts.now??Date.now;
  const log=opts.log??(s=>console.log(s));
  const hosts=new Set(opts.hosts.map(h=>h.trim().toLowerCase()).filter(Boolean));
  if ([...hosts].some(h=>!(/^[a-z0-9.-]+$/.test(h)) || !h.includes('.') || h.endsWith('.') || isIP(h))) throw new Error('Invalid callback host allowlist');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const lock=join(dir,'server.lock');
  const lockFd=openSync(lock,'wx',0o600); closeSync(lockFd);
  const file=join(dir,'subscriptions.json');
  const statusFile=join(dir,'status.json');
  let subs: Subscription[]=[];
  const auth=new Map<string,string>();
  let busy=false,closed=false,lockReleased=false;
  function releaseLock(){if(!lockReleased){lockReleased=true;if(existsSync(lock))unlinkSync(lock);}}
  function finish(){busy=false;if(closed)releaseLock();}
  function atomic(path:string,value:unknown) {
    const tmp=path+'.'+randomUUID()+'.tmp';
    try {writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});renameSync(tmp,path);}
    finally {if(existsSync(tmp))unlinkSync(tmp);}
  }
  function save() {atomic(file,subs);}
  function purge() {
    const old=subs.length;
    subs=subs.filter(s=>s.expires>now() && s.principal===opts.principal);
    for(const id of auth.keys())if(!subs.some(s=>s.id===id))auth.delete(id);
    if(old!==subs.length)save();
  }
  function status(last?:object) {
    atomic(statusFile,{subscriptions:ROOMS.map(room=>({room_id:room,active:subs.filter(s=>s.room===room&&s.expires>now()).length,authorization_present:subs.filter(s=>s.room===room&&s.expires>now()&&auth.has(s.id)).length})),...(last?{last}: {})});
  }
  try {
    if(existsSync(file)){
      if(statSync(file).size>65536)throw Error('Subscription state too large');
      const rows=JSON.parse(readFileSync(file,'utf8'));
      if(!Array.isArray(rows)||rows.length>4)throw Error('Invalid subscription state');
      for(const s of rows){
        if(!object(s)||s.principal!==opts.principal||!ROOMS.includes(s.room)||typeof s.expires!=='number'||typeof s.verified!=='number'||subscriptionID(s.principal,callbackURL(s.url).href,s.room)!==s.id)throw Error('Invalid subscription state');
        parseSecret(s.secret);if(s.previous!==undefined)parseSecret(s.previous);
      }
      subs=rows;
    }
    purge();status();
  } catch(e){unlinkSync(lock);throw e;}
  function permitted(raw:unknown) {
    const u=callbackURL(raw);
    if(!hosts.has(u.hostname)){
      log('EVENT CALLBACK HOST NOT ALLOWED: '+u.hostname);
      throw cbError('callback_host_not_allowed');
    }
    return u.href;
  }
  function params(p:any, subscribe:boolean) {
    if(p.name!==EVENT || !keys(p.arguments,['room_id']) || !ROOMS.includes(p.arguments.room_id) ||
      !keys(p.delivery,subscribe?['mode','url','secret']:['mode','url']) || p.delivery.mode!=='webhook' ||
      (p.cursor!==undefined&&p.cursor!==null))throw bad();
    const url=subscribe?permitted(p.delivery.url):callbackURL(p.delivery.url).href;
    return {room:p.arguments.room_id as string,url};
  }
  async function post(s:Subscription,id:string,body:string,rotate=false) {
    permitted(s.url);
    const time=String(Math.floor(now()/1000));
    let sig=signature(s.secret,id,time,body);
    if(rotate&&s.previous&&s.previousUntil!>now())sig+=' '+signature(s.previous,id,time,body);
    return (opts.deliver??safePost)(s.url,{'content-type':'application/json','webhook-id':id,'webhook-timestamp':time,'webhook-signature':sig,'X-MCP-Subscription-Id':s.id},body);
  }
  async function handle(method:string,p:any,header:string|undefined,principal:string) {
    if(closed||principal!==opts.principal)throw new EventError(-32602,'Unauthorized event principal');
    if(method==='events/list') {
      if(p.cursor!==undefined&&p.cursor!==null)throw bad();
      return {events:[definition]};
    }
    if(busy)throw new EventError(-32000,'Event probe busy; retry');
    busy=true;
    try {
      purge();
      const {room,url}=params(p,method==='events/subscribe');
      const id=subscriptionID(principal,url,room);
      const old=subs.find(s=>s.id===id);
      if(method==='events/unsubscribe') {
        subs=subs.filter(s=>s.id!==id);auth.delete(id);save();status();
        log('EVENT UNSUBSCRIBED '+room);
        return {};
      }
      if(method!=='events/subscribe'||!header)throw bad();
      parseSecret(p.delivery.secret);
      const ttl=p.ttlMs;
      if(ttl!==undefined&&ttl!==null&&(!Number.isSafeInteger(ttl)||ttl<=0))throw bad();
      if(!old&&subs.length>=4)throw new EventError(-32000,'Subscription limit reached');
      const s:Subscription={id,principal,room,url,secret:p.delivery.secret,expires:now()+Math.min(ttl??DEFAULT_TTL,MAX_TTL),verified:now()};
      if(old&&old.secret!==s.secret){s.previous=old.secret;s.previousUntil=now()+60_000;}
      else if(old?.previous&&old.previousUntil!>now()){s.previous=old.previous;s.previousUntil=old.previousUntil;}
      if(!old||old.secret!==s.secret||now()-old.verified>60_000) {
        const challenge=randomBytes(32).toString('hex');
        let r:Response;
        try{r=await post(s,'msg_verification_'+randomUUID(),JSON.stringify({type:'verification',challenge}));}catch(e){if(e instanceof EventError)throw e;throw cbError('connection_failed');}
        let echoed:unknown;try{echoed=JSON.parse(r.body).challenge;}catch{}
        if(r.status<200||r.status>=300||typeof echoed!=='string'||Buffer.byteLength(echoed)!==Buffer.byteLength(challenge)||!timingSafeEqual(Buffer.from(echoed),Buffer.from(challenge)))throw cbError('challenge_failed');
      }else s.verified=old.verified;
      if(s.expires<=now())throw cbError('expired');
      if(closed)throw new EventError(-32000,'Event probe shutting down');
      const next=subs.filter(x=>x.id!==id);next.push(s);atomic(file,next);subs=next;auth.set(id,header);status();
      log('EVENT SUBSCRIBED '+room);
      return {id,refreshBefore:new Date(s.expires).toISOString(),cursor:null,truncated:false};
    }finally{finish();}
  }
  async function trigger(room:string) {
    if(closed||busy||!ROOMS.includes(room as any))return;
    busy=true;
    const eventId='evt_'+randomUUID(), timestamp=new Date(now()).toISOString();
    const results:object[]=[];
    try {
      purge();
      const event=JSON.stringify({eventId,name:EVENT,timestamp,data:{room_id:room,probe_id:eventId},cursor:null});
      for(const s of subs.filter(x=>x.room===room)){
        let outcome='not_authorized',http:number|null=null;
        for(let attempt=0;attempt<3;attempt++){
          const header=auth.get(s.id);
          if(closed||s.expires<=now()||!header||await opts.authorize(header)!=='ok')break;
          try{
            const r=await post(s,eventId,event,true);http=r.status;
            outcome=http>=200&&http<300?'accepted':'rejected';
            if(outcome==='accepted')break;
            if(http===410){subs=subs.filter(x=>x.id!==s.id);auth.delete(s.id);save();break;}
            if(http!==408&&http!==429&&http<500)break;
          }catch{outcome='delivery_failed';}
          if(attempt<2)await sleep(1000*2**attempt);
        }
        results.push({outcome,http});
        log('EVENT DELIVERY '+room+' '+eventId+' '+outcome+' '+String(http??''));
      }
      const last={room_id:room,event_id:eventId,timestamp,results};status(last);return last;
    }finally{finish();}
  }
  const timer=opts.polling===false?undefined:setInterval(()=>{
    if(busy||closed)return;
    for(const room of ROOMS){
      const path=join(dir,'trigger-'+room);
      if(existsSync(path)){
        const fresh=now()-statSync(path).mtimeMs<=120_000;
        unlinkSync(path);
        if(fresh)void trigger(room).catch(()=>log('EVENT DELIVERY INTERNAL ERROR'));
        else log('EVENT TRIGGER EXPIRED '+room);
        break;
      }
    }
  },500);
  timer?.unref();
  function close(){closed=true;if(timer)clearInterval(timer);auth.clear();if(!busy)releaseLock();}
  function classify(e:unknown){return e instanceof EventError?{code:e.code,message:e.message,data:e.data}:{code:-32603,message:'Internal event error',data:undefined};}
  return {handle,trigger,close,classify};
}
export type EventProbe=ReturnType<typeof makeEvents>;
