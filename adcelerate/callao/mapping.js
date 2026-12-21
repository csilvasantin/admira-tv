/* Four-corner homography shared with the CanalKiosk renderer. */
function _adj(m){ return [ m[4]*m[8]-m[5]*m[7], m[2]*m[7]-m[1]*m[8], m[1]*m[5]-m[2]*m[4],
  m[5]*m[6]-m[3]*m[8], m[0]*m[8]-m[2]*m[6], m[2]*m[3]-m[0]*m[5],
  m[3]*m[7]-m[4]*m[6], m[1]*m[6]-m[0]*m[7], m[0]*m[4]-m[1]*m[3] ]; }
function _mm(a,b){ const c=[]; for(let i=0;i<3;i++)for(let j=0;j<3;j++){ let s=0; for(let k=0;k<3;k++) s+=a[3*i+k]*b[3*k+j]; c[3*i+j]=s; } return c; }
function _mv(m,v){ return [ m[0]*v[0]+m[1]*v[1]+m[2]*v[2], m[3]*v[0]+m[4]*v[1]+m[5]*v[2], m[6]*v[0]+m[7]*v[1]+m[8]*v[2] ]; }
function _basis(x1,y1,x2,y2,x3,y3,x4,y4){ const m=[x1,x2,x3, y1,y2,y3, 1,1,1]; const v=_mv(_adj(m),[x4,y4,1]); return _mm(m,[v[0],0,0, 0,v[1],0, 0,0,v[2]]); }
function quadWarp(w, h, d){
  const s = _basis(0,0, w,0, w,h, 0,h);
  const t = _basis(d[0][0],d[0][1], d[1][0],d[1][1], d[2][0],d[2][1], d[3][0],d[3][1]);
  const Hm = _mm(t, _adj(s));
  for (let i = 0; i < 9; i++) Hm[i] = Hm[i] / Hm[8];
  const m = [Hm[0],Hm[3],0,Hm[6], Hm[1],Hm[4],0,Hm[7], 0,0,1,0, Hm[2],Hm[5],0,Hm[8]];
  return 'matrix3d(' + m.join(',') + ')';
}


// Some long LED faces have stitched/stepped edges in the named photograph.
// Adjacent strips share their measured angular row, and contiguous source pixels.
function surfaceStrips(surface){
  const c=surface.corners,rows=surface.mesh||[{v:0,left:c.tl,right:c.tr},{v:1,left:c.bl,right:c.br}];
  return rows.slice(0,-1).map((row,i)=>{
    const next=rows[i+1],y=Math.round(row.v*surface.height),end=Math.round(next.v*surface.height);
    return {y,height:end-y,corners:[row.left,row.right,next.right,next.left]};
  });
}
function hasRenderedPanorama(panorama,pano){
  return panorama.getStatus()==='OK'&&panorama.getLocation()?.pano===pano;
}
if(typeof module!=="undefined"&&module.exports)module.exports={quadWarp,surfaceStrips,hasRenderedPanorama};
