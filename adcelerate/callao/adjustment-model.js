/* Geometry only: no accounts, media, network or physical-device commands. */
(function(root){
 'use strict';
 const clone=value=>JSON.parse(JSON.stringify(value));
 const delta=(a,b)=>((a-b+540)%360)-180;
 function rowsOf(s){return clone(s.mesh||[{v:0,left:s.corners.tl,right:s.corners.tr},{v:1,left:s.corners.bl,right:s.corners.br}])}
 function stamp(s){return JSON.stringify([s.pano,s.width,s.height,rowsOf(s)])}
 function original(s){return {v:1,site:'callao',id:s.id,pano:s.pano,base:stamp(s),rows:rowsOf(s),fit:'contain'}}
 function validate(s,value){
  if(!s||!value||value.v!==1||value.site!=='callao'||value.id!==s.id||value.pano!==s.pano||value.base!==stamp(s)||!['contain','cover','stretch'].includes(value.fit))return null;
  const base=rowsOf(s),rows=value.rows;if(!Array.isArray(rows)||rows.length!==base.length)return null;
  for(let i=0;i<rows.length;i++){
   if(rows[i].v!==base[i].v)return null;
   for(const side of ['left','right']){
    const p=rows[i][side],b=base[i][side];
    if(!Array.isArray(p)||p.length!==2||!p.every(n=>typeof n==='number'&&Number.isFinite(n))||p[0]<0||p[0]>=360||Math.abs(p[1])>85||Math.abs(delta(p[0],b[0]))>15||Math.abs(p[1]-b[1])>15)return null;
   }
  }
  const center=base[0].left[0],xy=p=>[delta(p[0],center),-p[1]];
  for(let i=0;i<rows.length-1;i++){
   const q=[rows[i].left,rows[i].right,rows[i+1].right,rows[i+1].left].map(xy);
   for(let j=0;j<4;j++){const a=q[j],b=q[(j+1)%4],c=q[(j+2)%4];if((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])<=.00001)return null}
  }
  return {v:1,site:'callao',id:s.id,pano:s.pano,base:stamp(s),rows:clone(rows),fit:value.fit};
 }
 function geometry(s,value){
  const d=validate(s,value);if(!d)return s;const first=d.rows[0],last=d.rows.at(-1);
  return {...s,fit:d.fit,corners:{tl:first.left,tr:first.right,br:last.right,bl:last.left},mesh:d.rows};
 }
 function contentRect(sw,sh,w,h,fit='contain'){
  if(fit==='stretch')return {x:0,y:0,w,h};
  const scale=(fit==='cover'?Math.max:Math.min)(w/sw,h/sh);return {x:(w-sw*scale)/2,y:(h-sh*scale)/2,w:sw*scale,h:sh*scale};
 }
 const api={clone,rowsOf,stamp,original,validate,geometry,contentRect,key:s=>s.id+'@'+s.pano};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SurfaceAdjustment=api;
})(typeof globalThis!=='undefined'?globalThis:this);
