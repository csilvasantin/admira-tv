// SINCRO MUPI VIRTUAL ↔ PHILIPS07 (Carlos, 16-dic-2026: «sincronizar el player virtual … con el player
// real de Philips07 para que reaccionen a la segmentación de los elementos que pasan por la calle igual»).
//
// Una sola fuente de verdad: el bus de audiencia de la pantalla virtual (mcp-tv /audience/xtore-virtual-zapatillas),
// donde el analizador 24/7 del AdmiraNeXT04 publica una decisión por detección (categoría + decision.since, hora de
// servidor del cambio). La Philips07 ya lo sondea cada 500 ms. Un Mupi virtual que NO analiza en su página (la de
// cualquiera que mire videoanalytics) sigue ese mismo bus con este seguidor, en vez de quedarse en el bucle:
//   · evento nuevo (categoría o since distintos) → orden a su iframe; canal.html arranca la pieza en since + 1050 ms
//     (xtorePassStart), igual que la Philips07, con el mismo startFraction de la regla;
//   · renovación del mismo evento → refresco como mucho una vez por segundo (la orden del iframe caduca a los 6 s);
//   · fin del label (ts + ttl) → «none» con un sondeo alineado con esa caducidad, igual que la Philips07.
// Solo lee: nunca publica en el bus ni cruza imágenes, cajas, identidad, sexo o edad.
export const BUS_URL='https://mcp-tv.admira.store/audience/xtore-virtual-zapatillas';
export const FOLLOW_KINDS=new Set(['person','car','motorcycle','bicycle']);
export const POLL_MS=500;
export const EXPIRY_MARGIN_MS=80;
export const RENEW_MS=1000;

/** Evento vigente de un snapshot del bus, o null si no hay detección fresca del analizador. */
export function busEvent(d){
  const kind=d?.label?.kind;
  if(!d||d.screen!=='xtore-virtual-zapatillas'||d.fresh!==true||d.label?.source!=='xtore-analizador'||
     !FOLLOW_KINDS.has(kind)||d.decision?.kind!==kind)return null;
  const since=Date.parse(d.decision?.since);
  return {kind,since:Number.isFinite(since)?since:null,id:kind+'@'+(d.decision?.since||d.label.ts)};
}
/** Milisegundos hasta el siguiente sondeo: justo tras la caducidad del label si cae antes del sondeo normal. */
export function nextPollDelay(d,sent,received,now,normal=POLL_MS){
  const lab=d?.label;
  if(!d?.fresh||!lab||lab.source!=='xtore-analizador')return normal;
  const server=Date.parse(d.server_ts),expiry=Date.parse(lab.ts)+(Number(d.ttl_ms)||2000);
  if(!Number.isFinite(server)||!Number.isFinite(expiry))return normal;
  const due=(sent+received)/2+(expiry-server)+EXPIRY_MARGIN_MS-now;
  return due>=0&&due<normal?Math.max(20,due):normal;
}

export class BusFollower{
  constructor({fetch,onKind,onState=()=>{},now=()=>performance.now(),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=t=>clearTimeout(t),url=BUS_URL}){
    Object.assign(this,{fetch,onKind,onState,now,setTimer,clearTimer,url});
    this.running=false;this.timer=0;this.current=null;this.renewedAt=-Infinity;this.fails=0;this.seq=0;
  }
  start(){if(this.running)return;this.running=true;this.poll();}
  stop(){
    this.running=false;this.seq++;this.clearTimer(this.timer);this.timer=0;
    const had=this.current;this.current=null;this.renewedAt=-Infinity;
    if(had)try{this.onKind('none',{reason:'stop'});}catch{}
  }
  apply(d){
    const ev=busEvent(d),now=this.now();
    if(!ev){
      if(this.current){this.current=null;this.renewedAt=-Infinity;this.onKind('none',{reason:'expired'});}
      return;
    }
    if(!this.current||this.current.id!==ev.id){
      this.current=ev;this.renewedAt=now;this.onKind(ev.kind,{eventId:ev.id,since:ev.since,renew:false});
    }else if(now-this.renewedAt>=RENEW_MS){
      this.renewedAt=now;this.onKind(ev.kind,{eventId:ev.id,since:ev.since,renew:true});
    }
  }
  async poll(){
    if(!this.running)return;
    const seq=++this.seq,sent=this.now();
    let delay=POLL_MS;
    // Safety net: a hung fetch must not stop the follower.
    this.clearTimer(this.timer);this.timer=this.setTimer(()=>{if(seq===this.seq)this.poll();},3200);
    try{
      const r=await this.fetch(this.url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(2000)});
      const d=r.ok?await r.json():null;
      if(seq!==this.seq||!this.running)return;
      if(!d||d.screen!=='xtore-virtual-zapatillas')throw new Error('bus');
      this.fails=0;const received=this.now();
      this.apply(d);this.onState({ok:true,sample:{d,sent,received}});
      delay=nextPollDelay(d,sent,received,this.now());
    }catch{
      if(seq!==this.seq||!this.running)return;
      this.fails++;this.onState({ok:false,fails:this.fails});
      // Without the bus the Mupi returns to its loop, like the Philips07.
      if(this.fails>=2)this.apply(null);
      delay=this.fails>=5?2000:POLL_MS;
    }
    if(seq!==this.seq||!this.running)return;
    this.clearTimer(this.timer);this.timer=this.setTimer(()=>this.poll(),delay);
  }
}
