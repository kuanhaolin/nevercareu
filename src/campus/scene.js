import * as THREE from 'three';
import {MapControls} from 'three/addons/controls/MapControls.js';
import {barriers,buildGates,boothWalls,paintApron} from './gates';
import {boxRing,buildCafe,cafeFloor,cafeStops} from './cafe';
import {buildStreets,houses,parked,roadLines} from './streets';
import {propStops} from './outskirts';
import {Batch,buildLandmarks,dress,landmarkFloor,landmarkStops,reach} from './landmarks';
import {describe,matches} from './places';
import {describeUnit,matchesUnit,officeOf,placeOf,unitsIn} from './units';
import {closeReport,openReport} from './report';
import {makeWheel} from './wheel';

/* Campus scene, carried over from the first prototype. It builds the whole place from data,
   pausing between heavy steps so the screen that is showing meanwhile stays smooth. */
const breathe=()=>new Promise(r=>setTimeout(r,16));

/**
 * @param {any} data  public/data/<school>/campus.json
 * @param {import('./units').Units} units  public/data/<school>/units.json
 * @param {import('../view').ViewContext} ctx
 */
export async function buildCampus(data,units,{renderer,small,calm}){
const D=data,R=renderer,$=i=>document.getElementById(i), clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), mix=(a,b,t)=>a+(b-a)*t, sst=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)};
let seed=7; const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
const pts=a=>{const o=[];for(let i=0;i<a.length;i+=2)o.push([a[i]/10,a[i+1]/10]);return o};
const inside=(x,z,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
const area2=p=>{let s=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];s+=a[0]*b[1]-b[0]*a[1]}return s/2};

/* ---------- data in metres ---------- */
const campus=D.campus.map(pts), onCampus=(x,z)=>campus.some(c=>inside(x,z,c));
const areas=D.areas.map(([k,n,s,p,more])=>({k,n,s,p:pts(p),...more})), roads=D.roads.map(([k,n,w,p,t])=>({k,n,w,p:pts(p),trees:t&&{w:t[0],p:pts(t[1])},plain:t===0}));
const streams=D.water.map(([k,n,p])=>({n,p:pts(p),canal:n.includes('百花川')}));
const STYLE={teaching:0,dorm:1,hall:2,house:3,guard:4},blds=D.buildings.map((b,i)=>({...b,i,inn:b.on,st:STYLE[b.style],p:pts(b.p),holes:b.holes.map(pts)}));
/* Buildings drawn from data/ncu/landmarks.json. Footprints stay as they are for the trees; `solid` is what a walker cannot enter. */
const LM=D.landmarks;
for(const m of LM.landmarks){const b=blds.find(b=>b.id===m.of||b.inn&&b.name===m.of);m.blocks?.forEach(k=>{if(k.p==='ring')k.p=b.p});b.mark=m;b.h=m.h??(m.hide?Math.max(...m.blocks.map(k=>k.y[1])):b.h)}

/* ---------- terrain ---------- */
const BASE=130, HALF=1250, FN=251, FS=10, F=new Float32Array(FN*FN);
{const T=D.terrain,H=T.h;
 for(let r=0;r<FN;r++)for(let c=0;c<FN;c++){const u=c*FS/T.step,v=r*FS/T.step,i=Math.min(u|0,T.n-2),j=Math.min(v|0,T.n-2),a=u-i,b=v-j,k=j*T.n+i;
  let h=(mix(mix(H[k],H[k+1],a),mix(H[k+T.n],H[k+T.n+1],a),b))/10-BASE;
  const e=Math.max(Math.abs(c*FS-HALF),Math.abs(r*FS-HALF)); F[r*FN+c]=mix(h,-16,sst(1020,1245,e))}}
const hAt=(x,z)=>{const u=clamp((x+HALF)/FS,0,FN-1.001),v=clamp((z+HALF)/FS,0,FN-1.001),i=u|0,j=v|0,a=u-i,b=v-j,k=j*FN+i;return mix(mix(F[k],F[k+1],a),mix(F[k+FN],F[k+FN+1],a),b)};
const cafe=D.cafe,timber=[cafe.deck,...cafe.steps],onTimber=(x,z)=>timber.some(p=>inside(x,z,p));
const ponds=areas.filter(a=>a.k==='water').map(a=>({p:a.p,n:a.n,y:a.p.reduce((s,q)=>s+hAt(q[0],q[1]),0)/a.p.length}));
for(const w of ponds){const xs=w.p.map(q=>q[0]),zs=w.p.map(q=>q[1]),x0=Math.min(...xs)-40,x1=Math.max(...xs)+40,z0=Math.min(...zs)-40,z1=Math.max(...zs)+40;
 for(let r=Math.max(0,Math.ceil((z0+HALF)/FS));r<FN&&r*FS-HALF<=z1;r++)for(let c=Math.max(0,Math.ceil((x0+HALF)/FS));c<FN&&c*FS-HALF<=x1;c++){
  const x=c*FS-HALF,z=r*FS-HALF;let d=1e9;if(inside(x,z,w.p))d=0;else for(let i=0;i<w.p.length;i++){const a=w.p[i],b=w.p[(i+1)%w.p.length],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1));d=Math.min(d,Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t))}
  F[r*FN+c]=mix(w.y,F[r*FN+c],sst(12,40,d))}}

/* ---------- painted ground and masks ---------- */
const CORE={x:-760,z:-480,w:1280,h:1413.33};
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const trace=(g,p,close)=>{g.beginPath();p.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));if(close)g.closePath()};
const FOOT=new Set(['footway','path','steps','cycleway','pedestrian']);
const lamps=[];
/* Streets outside the campus have shops right up to the asphalt: no kerb, and their lines are drawn as real strips. */
const town=new Set(roads.filter(r=>!FOOT.has(r.k)&&r.k!=='track'&&r.w>=4.5&&(r.n==='中央路'||['大享街','大享街一段','大享街215巷'].includes(r.n)&&r.w>5&&r.p.some(q=>q[0]>-780)||r.n==='中大路'&&r.p.every(q=>q[0]<453)||r.p.some(([x,z])=>Math.abs(x)<640&&z>240&&z<930)&&r.p.filter(([x,z])=>!onCampus(x,z)).length>r.p.length*.6)));
/* A standard 400 m track, 8 lanes, fitted to the outline: straights of 84.39 m, inner radius 36.5 m, football field inside. */
const mid=p=>{const f=i=>{const v=p.map(q=>q[i]);return(Math.min(...v)+Math.max(...v))/2};return[f(0),f(1)]};
function track(g,p){const [x,z]=mid(p),H=42.2,oval=r=>{g.beginPath();g.arc(x,z-H,r,Math.PI,0);g.arc(x,z+H,r,0,Math.PI);g.closePath()};
 trace(g,p,true);g.fillStyle='#b98f7f';g.fill();oval(46.3);g.fillStyle='#ad6a5e';g.fill();
 g.strokeStyle='#efe6dc';g.lineWidth=.26;for(let i=0;i<9;i++){oval(36.5+i*1.22);g.stroke()}
 oval(36.3);g.fillStyle='#9b574f';g.fill();
 for(let i=0;i<13;i++){g.fillStyle=i%2?'#739f55':'#6a964e';g.fillRect(x-31,z-52+i*8,62,8.1)}
 g.strokeStyle='#f6f6ef';g.lineWidth=.3;g.strokeRect(x-29,z-49.5,58,99);g.beginPath();g.moveTo(x-29,z);g.lineTo(x+29,z);g.moveTo(x+9.15,z);g.arc(x,z,9.15,0,7);g.stroke();
 for(const s of[-1,1]){g.strokeRect(x-20.15,s<0?z-49.5:z+33,40.3,16.5);g.strokeRect(x-9.15,s<0?z-49.5:z+44,18.3,5.5)}
 g.fillStyle='#f6f6ef';for(let i=0;i<8;i++)g.fillRect(x+36.6+i*1.22,z+H-.5,1,.5)}
function paint(W,H,box,fine){
 const c=canvas(W,H),g=c.getContext('2d'),s=W/box.w;g.scale(s,s);g.translate(-box.x,-box.z);g.lineJoin=g.lineCap='round';
 g.fillStyle='#86a05f';g.fillRect(box.x,box.z,box.w,box.h);
 let sd=3;const r=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};
 for(let i=0;i<1500;i++){const x=-HALF+r()*2500,z=-HALF+r()*2500,q=15+r()*60;g.fillStyle=['#7f9460','#6a8054','#8b9a68','#71865c'][i%4]+'55';g.beginPath();g.ellipse(x,z,q,q*(.4+r()*.6),r()*3,0,7);g.fill()}
 const fill=(k,f)=>areas.filter(a=>a.k===k).forEach(a=>{trace(g,a.p,true);g.fillStyle=f;g.fill()});
 fill('farmland','#a3a565');fill('industrial','#a9a79c');fill('residential','#a8a796');fill('religious','#b0a68f');
 g.strokeStyle='#b1ada1';g.fillStyle='#b1ada1';blds.forEach(b=>{if(!b.inn){g.lineWidth=9;trace(g,b.p,true);g.stroke();g.fill()}});
 fill('grass','#86a558');fill('garden','#86a558');
 for(const a of areas)if(a.k==='scrub'){const xs=a.p.map(q=>q[0]),zs=a.p.map(q=>q[1]),x0=Math.min(...xs),z0=Math.min(...zs),w=Math.max(...xs)-x0,h=Math.max(...zs)-z0;g.save();trace(g,a.p,true);g.fillStyle='#6f8a48';g.fill();g.clip();for(let i=0;i<260;i++){const u=r(),v=r();g.fillStyle=(u+v<.8&&r()<.6?['#978f5f','#8a8a55']:['#5f7d3d','#7b9650'])[i%2]+'66';g.beginPath();g.ellipse(x0+u*w,z0+v*h,3+r()*9,2+r()*5,r()*3,0,7);g.fill()}g.restore()}
fill('wood','#54693f');fill('parking','#8a8a86');
 /* Fields along the outer road: rice stands in rows, rough ground is blotchy; dice of their own. */
 for(const a of areas)if(a.k==='paddy'||a.k==='field'){let q=5;const d=()=>(q=q*16807%2147483647)/2147483647,xs=a.p.map(v=>v[0]),zs=a.p.map(v=>v[1]),x0=Math.min(...xs),z0=Math.min(...zs),w=Math.max(...xs)-x0,h=Math.max(...zs)-z0;g.save();trace(g,a.p,true);g.fillStyle=a.c;g.fill();g.clip();
  if(a.k==='paddy'){g.strokeStyle='#4f7d2c66';g.lineWidth=.3;for(let i=0;i<w+h;i+=1.1){g.beginPath();g.moveTo(x0+i,z0);g.lineTo(x0+i-h*.35,z0+h);g.stroke()}g.restore();trace(g,a.p,true);g.strokeStyle='#8f8a63';g.lineWidth=1.1;g.stroke()}
  else{for(let i=0;i<Math.min(240,w*h/14);i++){g.fillStyle=(i%2?'#00000014':'#ffffff18');g.beginPath();g.ellipse(x0+d()*w,z0+d()*h,1+d()*4,1+d()*2,d()*3,0,7);g.fill()}g.restore()}}
 for(const a of areas)if(a.k==='plaza'||a.k==='playground'){trace(g,a.p,true);g.strokeStyle='#cfcabd';g.lineWidth=1;g.stroke();g.fillStyle=a.c;g.fill();if(a.k==='plaza'&&fine){g.save();g.clip();g.strokeStyle='#8f6a60aa';g.lineWidth=.3;const [x,z]=mid(a.p);for(let i=-90;i<91;i+=6){g.beginPath();g.moveTo(x+i,z-90);g.lineTo(x+i,z+90);g.moveTo(x-90,z+i);g.lineTo(x+90,z+i);g.stroke()}g.restore()}}
 if(fine){g.save();g.shadowColor='rgba(24,30,18,.62)';g.shadowBlur=9*s;blds.forEach(b=>{g.fillStyle=b.inn?'#6d7a55':'#8b887e';trace(g,b.p,true);b.holes.forEach(h=>{h.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath()});g.fill('evenodd')});g.restore()}
 g.strokeStyle='#c3beb0';blds.forEach(b=>{if(b.inn&&!b.mark?.hide){g.lineWidth=5;trace(g,b.p,true);g.stroke()}});
 if(fine){g.save();g.shadowColor='rgba(20,22,20,.55)';g.shadowBlur=3.2*s;g.strokeStyle='rgba(60,62,56,.5)';g.lineWidth=.6;blds.forEach(b=>{trace(g,b.p,true);g.stroke()});g.restore()}
 for(const [,,p,c] of LM.areas){trace(g,p,true);g.strokeStyle='#cfcabd';g.lineWidth=.8;g.stroke();g.fillStyle=c;g.fill();if(!fine)continue;g.save();g.clip();g.strokeStyle='#5f574f55';g.lineWidth=.25;const [x,z]=mid(p);for(let i=-60;i<61;i+=3){g.beginPath();g.moveTo(x+i,z-60);g.lineTo(x+i,z+60);g.moveTo(x-60,z+i);g.lineTo(x+60,z+i);g.stroke()}g.restore()}
 for(const w of streams){g.setLineDash([]);trace(g,w.p);if(w.canal){g.strokeStyle='#a69f90';g.lineWidth=5.6;g.stroke();g.strokeStyle='#4d7f83';g.lineWidth=3;g.stroke()}else{g.strokeStyle='#5d8076';g.lineWidth=3;g.stroke()}}
 const cars=roads.filter(x=>!FOOT.has(x.k)),feet=roads.filter(x=>FOOT.has(x.k));
 for(const x of feet){trace(g,x.p);g.strokeStyle='#c9bfa9';g.lineWidth=x.w+.5;g.stroke();g.strokeStyle='#b98d72';g.lineWidth=x.w-.1;g.stroke()}
 for(const l of D.street.lots){trace(g,l.p,true);g.fillStyle='#b3aea1';g.fill()}
 for(const x of cars){if(town.has(x))continue;trace(g,x.p);g.strokeStyle='#cfcabd';g.lineWidth=x.w+1.6;g.stroke()}
 for(const t of D.gates)paintApron(g,t,'kerb');
 for(const a of areas)if(a.k==='asphalt'){trace(g,a.p,true);g.fillStyle=a.c;g.fill()}
 for(const x of cars){trace(g,x.p);g.strokeStyle=x.k==='track'?'#a0967e':'#7a7b79';g.lineWidth=x.w;g.stroke()}
 if(fine){for(const x of cars)if(x.w>=8&&!town.has(x)){trace(g,x.p);g.lineCap='butt';g.setLineDash([4,6]);g.strokeStyle=x.w>10?'#e3bb4a':'#dedbd0';g.lineWidth=.22;g.stroke();g.setLineDash([]);g.lineCap='round'}}
 for(const t of D.gates)paintApron(g,t,'asphalt');
 for(const a of areas)if(a.k==='track')track(g,a.p);else if(a.k==='pitch'){const col=a.c||{tennis:'#3f7f9c',basketball:'#b5654a',volleyball:'#c49a62',baseball:'#b98a5c',skating:'#9aa3a6'}[a.s]||'#b5654a';
  trace(g,a.p,true);g.fillStyle=col;g.fill();if(a.s==='baseball'){g.save();trace(g,a.p,true);g.clip();g.fillStyle='#86a558';const q=a.p.reduce((m,v)=>v[1]-v[0]>m[1]-m[0]?v:m);g.translate(q[0],q[1]);g.rotate(-Math.PI/4);g.fillRect(-9,-90,200,180);g.fillStyle=col;g.beginPath();g.arc(0,0,41,0,7);g.fill();g.restore();g.strokeStyle='#f3f0e6';g.lineWidth=.3;trace(g,a.p,true);g.stroke();continue}
  g.save();trace(g,a.p,true);g.clip();g.strokeStyle='#f3f0e6';g.lineWidth=.28;g.stroke();const xs=a.p.map(q=>q[0]),zs=a.p.map(q=>q[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs),cw=a.s==='tennis'?16:a.s==='volleyball'?12:17,ch=a.s==='tennis'?33:a.s==='volleyball'?21:30;
  if(a.s!=='skating')for(let x=x0+1.5;x+cw-3<x1;x+=cw)for(let z=z0+1.5;z+ch-3<z1;z+=ch){g.strokeRect(x,z,cw-3,ch-4);g.beginPath();g.moveTo(x,z+(ch-4)/2);g.lineTo(x+cw-3,z+(ch-4)/2);if(a.s==='basketball'){g.moveTo(x+(cw-3)/2+2,z+(ch-4)/2);g.arc(x+(cw-3)/2,z+(ch-4)/2,2,0,7)}g.stroke()}g.restore()}
 if(fine)for(const h of LM.oval.hedges)for(const [l,w] of h.lines){trace(g,l);g.strokeStyle='#8a7650';g.lineWidth=w+.7;g.stroke()}
 g.fillStyle='#4a6d68';ponds.forEach(w=>{trace(g,w.p,true);g.fill();g.strokeStyle='#a79f8d';g.lineWidth=1.6;g.stroke()});
 return c}
function raster(draw){const c=canvas(2500,2500),g=c.getContext('2d',{willReadFrequently:true});g.translate(HALF,HALF);g.lineJoin=g.lineCap='round';g.strokeStyle=g.fillStyle='#fff';draw(g);const d=g.getImageData(0,0,2500,2500).data,o=new Uint8Array(6250000);for(let i=0;i<o.length;i++)o[i]=d[i*4+3]>90?1:0;return (x,z)=>{x=(x+HALF)|0;z=(z+HALF)|0;return x<0||z<0||x>2499||z>2499?1:o[z*2500+x]}}
const mB=raster(g=>{blds.forEach(b=>{trace(g,b.p,true);b.holes.forEach(h=>{h.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath()});g.fill('evenodd');g.lineWidth=1;g.stroke()});D.gates.forEach(t=>{if(t.booth){trace(g,boothWalls(t.booth),true);g.fill()}});[cafe.shop,cafe.room].forEach(b=>{trace(g,boxRing(b),true);g.fill()})});
const mS=raster(g=>{const fill=(p,holes)=>{trace(g,p,true);holes.forEach(h=>{h.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath()});g.fill('evenodd');g.lineWidth=.6;g.stroke()};
 blds.forEach(b=>{if(!b.mark?.hide)fill(b.p,b.holes);b.mark?.blocks?.forEach(k=>{if(k.y[0]<2.4)fill(k.p,k.hole?[k.hole]:[])})});D.gates.forEach(t=>{if(t.booth){trace(g,boothWalls(t.booth),true);g.fill()}});[cafe.shop,cafe.room].forEach(b=>{trace(g,boxRing(b),true);g.fill()})});
const paths=roads.filter(r=>r.k!=='track');
const mW=raster(g=>{ponds.forEach(w=>{trace(g,w.p,true);g.fill()});g.globalCompositeOperation='destination-out';paths.forEach(r=>{trace(g,r.p);g.lineWidth=r.w+1;g.stroke()});g.globalCompositeOperation='source-over';D.gates.forEach(t=>{t.islands.forEach(p=>{trace(g,p,true);g.fill()});barriers(t).forEach(p=>{trace(g,p);g.lineWidth=1;g.stroke()})});[...D.street.lots,...D.street.curbs].flatMap(parked).forEach(s=>{const u=Math.cos(s.turn)*s.half,v=-Math.sin(s.turn)*s.half;trace(g,[[s.x-u,s.z-v],[s.x+u,s.z+v]]);g.lineWidth=s.wide;g.stroke()});D.street.walls.forEach(w=>{trace(g,w.p);g.lineWidth=1;g.stroke()});propStops(D.street.props).forEach(([x,z,r])=>{g.beginPath();g.arc(x,z,r,0,7);g.fill()});LM.oval.hedges.forEach(h=>h.lines.forEach(([l,w])=>{trace(g,l);g.lineWidth=Math.max(1,w-.3);g.stroke()}));trace(g,LM.oval.emblem,true);g.fill();const stops=cafeStops(cafe);stops.lines.forEach(p=>{trace(g,p);g.lineWidth=1;g.stroke()});stops.spots.forEach(([x,z,r])=>{g.beginPath();g.arc(x,z,r,0,7);g.fill()});cafe.hedges.forEach(p=>{trace(g,p);g.lineWidth=1;g.stroke()});g.globalCompositeOperation='destination-out';D.gates.forEach(t=>t.pass?.forEach(p=>{trace(g,p);g.lineWidth=1.5;g.stroke()}))});
const mR=raster(g=>{timber.forEach(p=>{trace(g,p,true);g.fill();g.lineWidth=2;g.stroke()});cafe.hedges.forEach(p=>{trace(g,p);g.lineWidth=2.5;g.stroke()});D.gates.forEach(t=>{[t.apron,...(t.paving??[])].forEach(p=>{trace(g,p,true);g.fill();g.lineWidth=3;g.stroke()})});roads.forEach(r=>{trace(g,r.p);g.lineWidth=r.w+2;g.stroke()});streams.forEach(w=>{trace(g,w.p);g.lineWidth=5;g.stroke()});D.street.lots.concat(D.street.sheds).forEach(l=>{trace(g,l.p,true);g.fill();g.lineWidth=3;g.stroke()});areas.forEach(a=>{if(['parking','pitch','track','water','plaza','playground','paddy','field','asphalt'].includes(a.k)||a.n==='大草坪'||a.k==='swimming_pool'){trace(g,a.p,true);g.fill();g.lineWidth=3;g.stroke()}})});

await breathe();
/* ---------- sky, light ---------- */
const S=new THREE.Scene(),cam=new THREE.PerspectiveCamera(46,1,.3,9000);S.fog=new THREE.FogExp2(0xffffff,.00044);
const U={night:{value:0},sunDir:{value:new THREE.Vector3(0,1,0)},sunCol:{value:new THREE.Color()},zen:{value:new THREE.Color()},hor:{value:new THREE.Color()},time:{value:0}};
const sun=new THREE.DirectionalLight(0xffffff,3),hemi=new THREE.HemisphereLight(0xffffff,0x6b6a52,1);S.add(sun,sun.target,hemi);
sun.castShadow=true;sun.shadow.mapSize.setScalar(small?2048:4096);sun.shadow.bias=-.0004;sun.shadow.normalBias=.5;
const NOISE=`float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`;
const skyM=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:U,vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
fragmentShader:`uniform vec3 zen,hor,sunCol,sunDir;uniform float night,time;varying vec3 d;${NOISE}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,zen,1.-exp(-y*6.5));float s=max(dot(v,sunDir),0.);
c+=sunCol*(pow(s,6.)*.16*(1.-y)+pow(s,90.)*.35)*smoothstep(0.,.14,v.y);c+=sunCol*smoothstep(.99955,.9998,s)*14.*(1.-night);
if(v.y>.02){vec2 p=v.xz/(v.y+.12)*1.5+time*.004;float f=vn(p)*.5+vn(p*2.1)*.27+vn(p*4.3)*.15+vn(p*9.)*.08;float a=smoothstep(.52,.86,f)*smoothstep(.02,.22,v.y);c=mix(c,mix(hor*1.12+sunCol*.10,hor*.6,night),a*.75);
vec2 q=v.xz/(v.y+.3)*160.;float t=h2(floor(q));c+=night*(1.-a)*step(.9965,t)*smoothstep(.45,.1,length(fract(q)-.5))*vec3(.8,.9,1.)*1.3;}
gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(1,32,20),skyM);sky.frustumCulled=false;sky.renderOrder=-1;S.add(sky);

await breathe();
/* ---------- ground mesh ---------- */
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t};
const cs=small?2048:4096,coreT=tex(paint(cs,Math.round(cs*CORE.h/CORE.w),CORE,true)),wideT=tex(paint(2048,2048,{x:-HALF,z:-HALF,w:2500,h:2500},false));
/* street lamps along campus roads, baked into a light map for night */
{const used=[];for(const r of roads)if(!FOOT.has(r.k)||r.n.includes('百花川')||r.k==='footway'||r.k==='pedestrian'){let acc=0,side=1;for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(acc+=L;acc>32;acc-=32){const t=1-(acc-32)/L,o=(r.w/2+1.2)*(side=-side)/L,x=a[0]+(b[0]-a[0])*t+(b[1]-a[1])*o,z=a[1]+(b[1]-a[1])*t-(b[0]-a[0])*o;if(Math.abs(x)<760&&z>CORE.z&&z<920&&!mB(x,z)&&!mW(x,z)&&!onTimber(x,z)&&!D.gates.some(t=>inside(x,z,t.apron))&&!areas.some(a=>a.k==='asphalt'&&inside(x,z,a.p))&&!inside(x,z,LM.oval.kerb)&&used.every(u=>Math.hypot(u[0]-x,u[1]-z)>19)){used.push([x,z]);lamps.push(town.has(r)?[x,z,Math.atan2(-o*(b[1]-a[1]),o*(b[0]-a[0]))]:[x,z])}}}}}
const LW=1024,LH=Math.round(LW*CORE.h/CORE.w),lampC=canvas(LW,LH);{const g=lampC.getContext('2d'),s=LW/CORE.w;g.fillStyle='#000';g.fillRect(0,0,LW,LH);g.globalCompositeOperation='lighter';const dot=(x,z,r,c)=>{const a=(x-CORE.x)*s,b=(z-CORE.z)*s,q=r*s,f=g.createRadialGradient(a,b,0,a,b,q);f.addColorStop(0,c);f.addColorStop(.35,c+'66');f.addColorStop(1,c+'00');g.fillStyle=f;g.fillRect(a-q,b-q,2*q,2*q)};lamps.forEach(l=>dot(l[0],l[1],19,'#ffb765'));D.gates.forEach(t=>{[...t.globes??[],...t.twins??[]].forEach(l=>dot(l[0],l[1],14,'#ffb765'));if(t.booth?.sign)dot(t.booth.x,t.booth.z-t.booth.d/2-1,9,'#d8b98a')});D.shops.forEach(l=>dot(l[1],l[2],10,'#7d5a3c'));dot(...cafe.lamp,14,'#ffb765');dot(cafe.shop.x,cafe.shop.z+3,9,'#e0a868');dot(cafe.room.x,cafe.room.z,7,'#e0a868')}
const lampT=tex(lampC);
/* The painting has about three texels to a metre. Up close an edge is redrawn: find the colours on either side
   and decide which one this pixel belongs to, with a little wobble so verges look grown, not cut. */
const CRISP=`vec3 crisp(vec2 q,float px,vec2 m2){vec3 c=texture2D(coreT,q).rgb;if(px>.3)return c;vec2 m=vec2(1./${CORE.w}.,1./${CORE.h});const vec3 k=vec3(1.,1.7,-2.3);
 vec2 g=vec2(dot(texture2D(coreT,q+vec2(.35,0.)*m).rgb-texture2D(coreT,q-vec2(.35,0.)*m).rgb,k),dot(texture2D(coreT,q+vec2(0.,.35)*m).rgb-texture2D(coreT,q-vec2(0.,.35)*m).rgb,k));
 float l=length(g);if(l<.035)return c;g*=.62/l;vec3 a=texture2D(coreT,q-g*m).rgb,b=texture2D(coreT,q+g*m).rgb,d=b-a;float dd=dot(d,d);if(dd<.002)return c;
 float w=clamp(px*1.1,.05,.5),t=clamp(dot(c-a,d)/dd,0.,1.)+(vn(m2*9.)-.5)*.22;return mix(mix(a,b,smoothstep(.5-w,.5+w,t)),c,smoothstep(.15,.3,px));}`;
const gM=new THREE.MeshStandardMaterial({map:wideT,roughness:.96});
gM.onBeforeCompile=s=>{Object.assign(s.uniforms,{coreT:{value:coreT},lampT:{value:lampT},night:U.night});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>','#include <begin_vertex>\nwp=position;');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 wp;uniform sampler2D coreT,lampT;uniform float night;${NOISE}
${CRISP}`).replace('#include <map_fragment>',`vec2 cu=(wp.xz-vec2(${CORE.x}.,${CORE.z}.))/vec2(${CORE.w}.,${CORE.h});vec2 ce=min(cu,1.-cu);float cm=smoothstep(0.,.012,min(ce.x,ce.y));vec2 cq=vec2(cu.x,1.-cu.y);
 vec3 gc=mix(texture2D(map,vMapUv).rgb,crisp(cq,length(fwidth(wp.xz)),wp.xz),cm);float gr=step(gc.r,gc.g*.97);gc*=.80+.14*vn(wp.xz*.045)+.14*vn(wp.xz*.35)+.15*vn(wp.xz*3.1)*(.4+gr);{float nr=1.-smoothstep(.02,.16,length(fwidth(wp.xz)));float bl=vn(wp.xz*vec2(38.,9.)+vn(wp.xz*2.)*3.);gc*=1.+gr*nr*(bl-.5)*.42;gc=mix(gc,gc*vec3(1.12,1.04,.72),gr*smoothstep(.55,.9,vn(wp.xz*.11+3.))*.5);}gc*=.95+.1*h2(floor(wp.xz*14.))*exp(-length(vViewPosition)*.05);diffuseColor.rgb*=gc;`).replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=diffuseColor.rgb*texture2D(lampT,cq).rgb*cm*night*1.05;')};
{const p=new Float32Array(FN*FN*3),u=new Float32Array(FN*FN*2),ix=[];for(let r=0,k=0;r<FN;r++)for(let c=0;c<FN;c++,k++){p[k*3]=c*FS-HALF;p[k*3+1]=F[k];p[k*3+2]=r*FS-HALF;u[k*2]=c/(FN-1);u[k*2+1]=1-r/(FN-1);if(r<FN-1&&c<FN-1)ix.push(k,k+FN,k+1,k+1,k+FN,k+FN+1)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));g.setIndex(ix);g.computeVertexNormals();const m=new THREE.Mesh(g,gM);m.receiveShadow=true;S.add(m);
 const far=new THREE.Mesh(new THREE.RingGeometry(1200,8000,64),new THREE.MeshStandardMaterial({color:0x7c9366,roughness:1}));far.rotation.x=-Math.PI/2;far.position.y=-16.4;S.add(far)}

/* ---------- water ---------- */
const wM=new THREE.ShaderMaterial({uniforms:{...U,fogC:{value:S.fog.color}},vertexShader:'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
fragmentShader:`uniform vec3 zen,hor,sunCol,sunDir,fogC;uniform float time,night;varying vec3 w;${NOISE}
void main(){vec3 v=w-cameraPosition;float L=length(v);v/=L;float k=1./(1.+L*.004);vec2 p=w.xz*.55;vec2 g=vec2(vn(p+time*.35)-vn(p+vec2(3.7,1.)-time*.28),vn(p.yx*1.2-time*.31)-vn(p*1.1+vec2(8.,2.)+time*.25))*.10*k;vec3 n=normalize(vec3(g.x,1.,g.y));vec3 r=reflect(v,n);r.y=abs(r.y);
float f=.05+.95*pow(1.-max(dot(-v,n),0.),4.);vec3 sk=mix(hor,zen,1.-exp(-r.y*4.2));vec3 c=mix(mix(vec3(.05,.13,.12),vec3(.012,.025,.035),night)*(.4+hor),sk,clamp(f+.18,0.,1.));c+=sunCol*pow(max(dot(r,sunDir),0.),220.)*3.*(1.-night);
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb=mix(sRGBTransferOETF(vec4(fogC,1.)).rgb,gl_FragColor.rgb,exp(-pow(L*.00044,2.)));
}`});
const V2=(p)=>p.map(q=>new THREE.Vector2(q[0],q[1]));
function flat(p,holes,y,P,push){const t=THREE.ShapeUtils.triangulateShape(V2(p),holes.map(V2)),all=[p,...holes].flat();for(const f of t){const [a,b,c]=f.map(i=>all[i]);const up=(b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1]);for(const q of up>0?[a,b,c]:[a,c,b]){P.push(q[0],y,q[1]);push&&push()}}}
{const P=[];ponds.forEach(w=>flat(w.p,[],w.y+.14,P));const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));S.add(new THREE.Mesh(g,wM))}

await breathe();
/* ---------- buildings ---------- */
const GLASS={blue:[.05,.12,.4],sky:[.1,.36,.58]},DARK=[.045,.06,.068],PLAIN=['#cdc9be','#c6c6c0','#d3cfc5'];
const PAL={0:['#cdbfa6','#bfb9ac','#a9705a','#d6cab6','#b8a08a','#c7c5bd'],1:['#d9c3b0','#cfa994','#ddd5c5','#c8b49b'],2:['#cbc6ba','#b9beb9'],3:['#c9c3b7','#b7b2a8','#d3c7b4','#b99f8d','#bcc0bb','#d8d4ca']};
const WG=[],WP=[],WN=[],WF=[],WI=[],WC=[],RP=[],RC=[],tanks=[],heads=[],C=new THREE.Color(),TC=new THREE.Color();
/* Buildings that came with the second download roll dice of their own: the campus keeps the trees and roofs it had. */
let seed2=11;const dice1=rnd,dice2=()=>{seed2=(seed2*1664525+1013904223)>>>0;return seed2/4294967296};
/* Houses with shops: tiles by the house, and a glass front on the ground floor. */
const marks=D.street.signs.concat(D.street.tiles),fronted=new Set(D.street.fronts.map(f=>f[7]));
/* Houses that were taken away or redrawn outside still roll their old dice, and keep their number, so nothing on campus moves. */
const spend=o=>{const p=pts(o.p),cx=p.reduce((s,q)=>s+q[0],0)/p.length,cz=p.reduce((s,q)=>s+q[1],0)/p.length,a=Math.abs(area2(p));for(let i=0;i<3;i++)dice1();
 if(a>70){const n=Math.min(5,1+(a/600|0));for(let k=0,t=0;k<n&&t<60;t++){const q=p[dice1()*p.length|0],m=.25+dice1()*.6,x=mix(q[0],cx,m),z=mix(q[1],cz,m);if(inside(x,z,p)&&inside(x+3,z+3,p)&&inside(x-3,z-3,p))k++}}};
const wall=({a,b,n,y,u,v,style,rows,high,color,tint})=>{const w=TC.set(color),P=[[a,y[0],u[0],v[0]],[b,y[0],u[1],v[0]],[b,y[1],u[1],v[1]],[a,y[1],u[0],v[1]]],sd=h01(a[0]*7.3+a[1]*3.1);
 for(const i of (b[0]-a[0])*n[1]-(b[1]-a[1])*n[0]>0?[0,1,2,0,2,3]:[1,0,3,1,3,2]){const [q,h,s,t]=P[i];WP.push(q[0],h,q[1]);WN.push(n[0],0,n[1]);WF.push(s,t);WI.push(style,sd,rows,high?-1:0);WC.push(w.r,w.g,w.b);WG.push(...tint)}};
const h01=v=>{const s=Math.sin(v)*43758.5453;return s-Math.floor(s)},parts=new Batch(),out={wall,roof:(p,holes,y,color)=>{const c=TC.set(color).clone();flat(p,holes,y,RP,()=>RC.push(c.r,c.g,c.b))}};
/* No loose tank or stairhead where a roof has solar panels or a dome. */
const taken=(m,x,z)=>m.hide||m.parts?.some(q=>q.k==='gable')||m.solar?.some(q=>x>q[0]-3&&x<q[2]+3&&z>q[1]-3&&z<q[3]+3)||m.parts?.some(q=>q.r&&Math.hypot(q.at[0]-x,q.at[1]-z)<q.r+4);
let gaps=0;
for(const b of blds){let anew=0;for(const o of D.old)if(o.at===b.i){if(!o.late)spend(o);if(o.gone)gaps++;else anew=1}b.no=b.i+gaps;
 const rnd=b.late||anew?dice2:dice1,cx=b.cx=b.p.reduce((s,q)=>s+q[0],0)/b.p.length,cz=b.cz=b.p.reduce((s,q)=>s+q[1],0)/b.p.length,hs=b.p.map(q=>hAt(q[0],q[1])),g0=Math.min(...hs)-1.5,gm=hs.reduce((a,v)=>a+v,0)/hs.length;b.y0=gm;b.top=gm+b.h;b.area=Math.abs(area2(b.p));
 const pal=b.inn?PLAIN:PAL[b.st],gl=GLASS[b.glass]||DARK,col=C.set(b.wall||pal[(b.no*7+3)%pal.length]).clone().offsetHSL((rnd()-.5)*(b.wall?0:.02),0,(rnd()-.5)*(b.wall?.01:.05)),fh=b.st===2?b.h:[3.8,3.3,0,3.3,3.4][b.st],cw=[3.6,3.2,6,3.4,2.5][b.st],sd=rnd(),shop=!b.inn&&(fronted.has(b.i)||D.shops.some(s=>Math.hypot(s[1]-cx,s[2]-cz)<26))?1:0,nf=b.st===2?1:b.floors;
 if(b.mark)dress({...b,low:g0},b.mark,LM.skins,out,parts,hAt);else [b.p,...b.holes].forEach((ring,ri)=>{const flip=(area2(ring)>0)!==(ri>0);let run=0;for(let i=0;i<ring.length;i++){const a=ring[i],e=ring[(i+1)%ring.length],dx=e[0]-a[0],dz=e[1]-a[1],L=Math.hypot(dx,dz);if(L<.05)continue;const s=flip?1:-1,nx=dz/L*s,nz=-dx/L*s,n=L>1.7?Math.max(1,Math.round(L/cw)):0,y1=b.top+1,v0=(g0-gm)/fh,v1=(y1-gm)/fh;
  for(const u of n&&!b.wall&&fronted.has(b.i)?houses(a[0],a[1],e[0],e[1],marks,D.street.faces):[{from:0,to:1}]){const at=(t,y,v)=>[a[0]+dx*t,y,a[1]+dz*t,n*t,v],A=at(u.from,g0,v0),B=at(u.to,g0,v0),T=at(u.to,y1,v1),Q=at(u.from,y1,v1);u.tile&&TC.set(u.tile);const w=u.tile?TC:col;
  for(const q of flip?[A,T,B,A,Q,T]:[A,B,T,A,T,Q]){WP.push(q[0],q[1],q[2]);WN.push(nx,0,nz);WF.push(q[3]+(n?run:0),q[4]);WI.push(n?b.st:9,sd,nf,shop);WC.push(w.r,w.g,w.b);WG.push(...gl)}}run+=n+3}});
 const rc=C.set(b.roof?b.roof:b.st===3&&!b.inn?['#8d9a92','#a3897a','#9c9b95','#7d8f97'][b.no%4]:'#aaa79d').clone();if(!b.mark)flat(b.p,b.holes,b.top,RP,()=>RC.push(rc.r,rc.g,rc.b));
 if(b.st!==2&&b.area>70){const n=Math.min(5,1+(b.area/600|0));for(let k=0,t=0;k<n&&t<60;t++){const q=b.p[rnd()*b.p.length|0],m=.25+rnd()*.6,x=mix(q[0],cx,m),z=mix(q[1],cz,m);if(!inside(x,z,b.p)||b.holes.some(h=>inside(x,z,h))||!inside(x+3,z+3,b.p)||!inside(x-3,z-3,b.p))continue;k++;if(b.mark&&taken(b.mark,x,z))continue;k%2&&b.floors>2?heads.push([x,b.top,z,col]):tanks.push([x,b.top,z],[x+2.3,b.top,z])}}}
const wallM=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.86});
wallM.onBeforeCompile=s=>{Object.assign(s.uniforms,U);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 facade;attribute vec4 info;attribute vec3 glass;varying vec2 vF;varying vec4 vI;varying vec3 vG;').replace('#include <begin_vertex>','#include <begin_vertex>\nvF=facade;vI=info;vG=glass;');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec2 vF;varying vec4 vI;varying vec3 vG;uniform float night;uniform vec3 zen,hor,sunCol,sunDir;float gWin=0.,gLit=0.;vec2 gId;${NOISE}
 float bx(vec2 f,vec2 a,vec2 b,vec2 w){vec2 q=smoothstep(a-w,a+w,f)*(1.-smoothstep(b-w,b+w,f));return q.x*q.y;}
 float ledge(vec2 f,vec2 w,float k){float b=k<.5?.3:k<1.5?.42:.32;return smoothstep(b-.07-w.y,b-.05,f.y)*(1.-smoothstep(b-.02,b+w.y,f.y))*step(.05,f.x)*step(f.x,.95)*step(k,3.5);}`)
 .replace('#include <color_fragment>',`#include <color_fragment>
 {vec2 f=fract(vF),w=max(fwidth(vF)*.7,.004);gId=floor(vF)+floor(vI.y*977.);float far=smoothstep(.22,.8,max(w.x,w.y)*1.4);float ok=step(0.,vF.y)*step(vF.y,vI.z)*step(vI.x,8.);
 float slab=(1.-smoothstep(.05,.05+w.y*2.,f.y))*(1.-far),nearby=1.-far;
 if(vI.x<.5){gWin=bx(f,vec2(.07,.3),vec2(.93,.8),w)*(1.-bx(f,vec2(.48,.3),vec2(.52,.8),w)*(1.-far));gWin=mix(gWin,.42,far);diffuseColor.rgb*=1.-.14*slab*ok;}
 else if(vI.x<1.5){float rec=bx(f,vec2(.08,.1),vec2(.92,.88),w);float rail=bx(f,vec2(.08,.1),vec2(.92,.42),w);gWin=mix(bx(f,vec2(.2,.42),vec2(.8,.84),w),.3,far);diffuseColor.rgb*=mix(1.,mix(.52,1.08,rail),rec*(1.-far)*ok);diffuseColor.rgb*=1.-.22*far*ok;}
 else if(vI.x<2.5){vec2 q=vec2(f.x,vF.y);gWin=mix(bx(q,vec2(.2,.16),vec2(.8,.8),vec2(w.x,.01)),.36,far);}
 else if(vI.x<3.5){gWin=mix(bx(f,vec2(.24,.32),vec2(.76,.78),w),.26,far);if(vI.w>.5&&vF.y<1.)gWin=mix(bx(f,vec2(.05,.04),vec2(.95,.8),w),.6,far);}
 else if(vI.x<4.5){vec2 a=vec2(.05,.24),b=vec2(.95,.8);float o=bx(f,a,b,w);vec2 q=fract((f-a)/(b-a)*vec2(4.,3.));float pane=mix(bx(q,vec2(.1),vec2(.9),w*vec2(4.5,5.4)),.62,smoothstep(.05,.2,max(w.x,w.y)));gWin=mix(o*pane,.34,far);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.77,.72),mix(o*(1.-pane),.2,far)*ok);}
 else if(vI.x<5.5){gWin=mix(bx(f,vec2(.03,.04),vec2(.97,.96),w)*(1.-bx(f,vec2(.485,0.),vec2(.515,1.),w)*nearby),.86,far);}
 else if(vI.x<6.5){vec2 in6=vI.x>6.1?vec2(.16,.13):vec2(0.);gWin=mix(bx(f,vec2(.2,.27)+in6,vec2(.8,.8)-in6,w)*(1.-bx(f,vec2(.485,0.),vec2(.515,1.),w)*nearby),.3,far);diffuseColor.rgb*=1.+.14*bx(f,vec2(.17,.21)+in6,vec2(.83-in6.x,.27+in6.y),w)*(1.-far)*ok;}
 else if(vI.x<7.4){gWin=mix(bx(f,vec2(.03,.36),vec2(.97,.84),w)*(1.-bx(f,vec2(.485,0.),vec2(.515,1.),w)*nearby),.44,far);}
 else if(vI.x<8.){vec2 q=fract(f*vec2(4.,1.5)+vec2(0.,.25)),v=w*vec2(4.,1.5);float o=mix(bx(q,vec2(.16,.1),vec2(.84,.9),v),.5,smoothstep(.2,.7,max(v.x,v.y)));diffuseColor.rgb*=1.-.62*o*ok;gWin=0.;}
 gWin*=ok;float t=h2(gId);float th=vI.x<.5?.68:vI.x<1.5?.38:vI.x<2.5?.5:.55;gLit=mix(step(th,t),1.-th,far);if(vI.w>.5&&vF.y<1.)gLit=1.;
 diffuseColor.rgb*=.93+.1*vn(vF*vec2(2.,1.3)+vI.y*40.);diffuseColor.rgb*=mix(.78,1.,max(smoothstep(-.2,.7,vF.y),step(vI.w,-.5)));
 float nr=1.-far,cap=step(vI.z,vF.y)*step(vI.x,8.);
 if(vI.w>.5&&vI.x>2.5&&vI.x<3.5){vec2 q=vF*vec2(14.,26.),e=abs(fract(q)-.5);float px=max(fwidth(q.x),fwidth(q.y));diffuseColor.rgb*=1.-.14*smoothstep(.42,.5,max(e.x,e.y))*(1.-smoothstep(.25,.8,px))*ok;}
 {vec3 glass=vG*(.75+.6*h2(gId+5.));float blind=step(.62,h2(gId+11.))*step(1.-(.25+.6*h2(gId+2.)),f.y)*(1.-night);glass=mix(glass,vec3(.42,.41,.37),blind*.75*nr*(vI.x>4.5&&vI.x<5.5?.3:1.));
 glass*=1.-.5*smoothstep(.62,.80,f.y)*nr;diffuseColor.rgb*=1.+.16*ledge(f,w,vI.x)*nr*ok;diffuseColor.rgb=mix(diffuseColor.rgb,glass,gWin);}
 diffuseColor.rgb*=1.+.10*cap;diffuseColor.rgb*=1.-.22*nr*smoothstep(.12,0.,abs(vF.y-vI.z))*step(vI.x,8.);}`)
 .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.25,gWin);')
 .replace('#include <emissivemap_fragment>',`{vec3 vd=normalize(vViewPosition);vec3 rr=inverseTransformDirection(reflect(-vd,normal),viewMatrix);float fr=.12+.7*pow(1.-max(dot(vd,normal),0.),3.);vec3 sk=mix(hor,zen,1.-exp(-max(rr.y,0.)*4.2));totalEmissiveRadiance+=gWin*fr*sk*.9;totalEmissiveRadiance+=gWin*sunCol*pow(max(dot(rr,sunDir),0.),50.)*1.6*(1.-night);
 vec3 lc=mix(vec3(1.,.72,.38),vec3(.85,.93,1.),step(.62,h2(gId+3.)));if(vI.w>.5&&vF.y<1.)lc=mix(vec3(1.,.3,.12),vec3(1.,.66,.2),h2(gId+7.));totalEmissiveRadiance+=gWin*gLit*lc*night*(vI.w>.5&&vF.y<1.?.7:.55);}`)};
{const g=new THREE.BufferGeometry(),A=(n,a,k)=>g.setAttribute(n,new THREE.Float32BufferAttribute(a,k));A('position',WP,3);A('normal',WN,3);A('facade',WF,2);A('info',WI,4);A('color',WC,3);A('glass',WG,3);const m=new THREE.Mesh(g,wallM);m.castShadow=m.receiveShadow=true;S.add(m);
 const r=new THREE.BufferGeometry();r.setAttribute('position',new THREE.Float32BufferAttribute(RP,3));r.setAttribute('color',new THREE.Float32BufferAttribute(RC,3));r.computeVertexNormals();const roofM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,side:THREE.DoubleSide});roofM.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>','#include <begin_vertex>\nwp=position;');s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 wp;${NOISE}`).replace('#include <color_fragment>',`#include <color_fragment>\n{float px=length(fwidth(wp.xz));vec2 t=abs(fract(wp.xz/3.)-.5);float j=smoothstep(.485-px*.2,.5,max(t.x,t.y))*(1.-smoothstep(.2,.9,px));diffuseColor.rgb*=.84+.2*vn(wp.xz*.13)+.14*vn(wp.xz*.9);diffuseColor.rgb*=1.-.16*j;}`)};const q=new THREE.Mesh(r,roofM);q.castShadow=q.receiveShadow=true;S.add(q)}
const M4=new THREE.Matrix4(),Q4=new THREE.Quaternion(),V3=(x,y,z)=>new THREE.Vector3(x,y,z),UP=V3(0,1,0);
function inst(geo,mat,list,f,shadow=true){const m=new THREE.InstancedMesh(geo,mat,list.length);list.forEach((l,i)=>f(m,l,i));m.castShadow=shadow;m.receiveShadow=true;m.computeBoundingSphere();S.add(m);return m}
inst(new THREE.CylinderGeometry(1,1,2.4,10),new THREE.MeshStandardMaterial({color:0xc9d0d2,metalness:.75,roughness:.35}),tanks,(m,l,i)=>m.setMatrixAt(i,M4.makeTranslation(l[0],l[1]+1.7,l[2])));
inst(new THREE.BoxGeometry(5,3.4,4),new THREE.MeshStandardMaterial({roughness:.9}),heads,(m,l,i)=>{m.setMatrixAt(i,M4.makeTranslation(l[0],l[1]+1.7,l[2]));m.setColorAt(i,l[3])});
/* On campus round lamps on dark posts; along the streets outside a grey post with an arm over the road. */
const globes=lamps.filter(l=>l.length<3),arms=lamps.filter(l=>l.length>2),armM=(m,l,i)=>m.setMatrixAt(i,M4.makeRotationY(l[2]).setPosition(l[0],hAt(l[0],l[1]),l[1]));
inst(new THREE.CylinderGeometry(.06,.1,6.8,7).translate(0,3.4,0),new THREE.MeshStandardMaterial({color:0xa9aeab,roughness:.6}),arms,armM);
inst(new THREE.BoxGeometry(.07,.07,1.7).translate(0,6.75,.8),new THREE.MeshStandardMaterial({color:0xa9aeab,roughness:.6}),arms,armM,false);
inst(new THREE.CylinderGeometry(.07,.1,5.4,6),new THREE.MeshStandardMaterial({color:0x4d5653,roughness:.6}),globes,(m,l,i)=>m.setMatrixAt(i,M4.makeTranslation(l[0],hAt(...l)+2.7,l[1])));
const bulbM=new THREE.MeshBasicMaterial({color:0xffffff});inst(new THREE.BoxGeometry(.24,.1,.62).translate(0,6.7,1.7),bulbM,arms,armM,false);inst(new THREE.SphereGeometry(.28,8,6),bulbM,globes,(m,l,i)=>m.setMatrixAt(i,M4.makeTranslation(l[0],hAt(...l)+5.5,l[1])),false);

await breathe();
/* ---------- trees ---------- */
function blob(parts){const P=[],N=[],K=[];for(const [g,c,x,y,z,sx,sy,sz] of parts){const q=g.index?g.toNonIndexed():g.clone();q.scale(sx,sy,sz);q.translate(x,y,z);q.computeVertexNormals();const p=q.attributes.position,n=q.attributes.normal,k=C.set(c).clone();for(let i=0;i<p.count;i++){P.push(p.getX(i),p.getY(i),p.getZ(i));let nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);if(c!=='#6d5747'){const dx=p.getX(i)-x,dy=p.getY(i)-y,dz=p.getZ(i)-z,l=Math.hypot(dx/sx,dy/sy,dz/sz)||1;const k=p.count>1000?.86:.6;nx=mix(nx,dx/sx/l,k);ny=mix(ny,dy/sy/l+.25,k);nz=mix(nz,dz/sz/l,k)}N.push(nx,ny,nz);const s=c==='#6d5747'?1:.72+.4*clamp((p.getY(i)-y)/sy*.5+.5);K.push(k.r*s,k.g*s,k.b*s)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));g.setAttribute('color',new THREE.Float32BufferAttribute(K,3));return g}
const ico=()=>{const g=new THREE.IcosahedronGeometry(1,1),p=g.attributes.position,m={};for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(2)).join();const s=m[k]??=.8+rnd()*.4;p.setXYZ(i,p.getX(i)*s,p.getY(i)*s,p.getZ(i)*s)}return g},cyl=(a,b)=>new THREE.CylinderGeometry(a,b,1,5,1,true),BK='#6d5747';
/* The same crown, finely modelled: lumps of leaves instead of flat facets. Only drawn for trees near the walker. */
const lump=(x,y,z)=>Math.sin(x*3.1+y*1.7)*Math.sin(y*3.7+z*2.3)*Math.sin(z*3.3+x*2.9),rich=()=>{const g=new THREE.IcosahedronGeometry(1,6),p=g.attributes.position,o=rnd()*9;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),s=1+.2*lump(x+o,y,z)+.13*lump(x*2.7+o,y*2.7,z*2.7)+.06*lump(x*6.1,y*6.1+o,z*6.1);p.setXYZ(i,x*s,y*s,z*s)}return g};
const crowns=B=>({pine:blob([[cyl(.13,.27),BK,0,4.6,0,1,9.2,1],[B(),'#4d6f43',.5,6.6,.3,2.4,.95,2.1],[B(),'#557a48',-.6,8.2,-.4,2.3,1,2.4],[B(),'#5b824c',.3,9.7,.3,1.9,.95,1.8],[B(),'#648c52',0,11,0,1.15,.95,1.15]]),leaf:blob([[cyl(.18,.3),BK,0,1.6,0,1,3.2,1],[B(),'#587d3c',0,4.6,0,2.7,2.1,2.6],[B(),'#668c44',1.2,5.7,.6,1.8,1.6,1.8],[B(),'#5f8540',-1.1,5.5,-.7,1.9,1.6,1.8]])});
const {pine:pineG,leaf:leafG}=crowns(ico);
/** Height of the islands, the bridge and the steps of the landmarks, otherwise the ground. */
const baseOf=n=>blds.find(b=>b.mark?.of===n)?.y0,markAt=landmarkFloor(LM,hAt,baseOf),landAt=(x,z)=>markAt(x,z)??hAt(x,z);
let nearTrees=()=>{};
/* Where a landmark or its square stands now, a tree keeps its place in the list but has no size, so the others do not move. */
const cleared=raster(g=>{for(const p of[...LM.clear,...LM.areas.map(a=>a[2])]){trace(g,p,true);g.fill()}for(const m of LM.landmarks){for(const k of[...m.blocks??[],...(m.parts??[]).filter(q=>q.k==='slab')]){trace(g,k.p,true);g.fill();g.lineWidth=5;g.stroke()}for(const q of m.parts??[])if(q.k==='port'){const [a,b,c,d]=q.p;trace(g,[[a,b],[c,b],[c,d],[a,d]],true);g.fill()}else if(q.k==='arcade'||q.k==='row'||q.k==='beam'){trace(g,q.p);g.lineWidth=5;g.stroke()}}
 for(const [x,z,r] of[...landmarkStops(LM),...propStops(D.street.props)]){g.beginPath();g.arc(x,z,r+2,0,7);g.fill()}for(const w of D.street.walls)if(['concrete','timber','bricks'].includes(w.kind)){trace(g,w.p);g.lineWidth=2;g.stroke()}});
{const cell={},list=[],plant=(x,z,pine,s)=>{(cell[(x/6|0)+','+(z/6|0)]??=[]).push([x,z]);list.push([x,z,pine,cleared(x,z)?0:s])},put=(x,z,pine,s,gap=4.6)=>{if(mB(x,z)||mR(x,z)||mB(x+2,z)||mB(x-2,z)||mB(x,z+2)||mB(x,z-2))return;const i=x/6|0,j=z/6|0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(const q of cell[(i+a)+','+(j+b)]||[])if(Math.hypot(q[0]-x,q[1]-z)<gap)return;plant(x,z,pine,s)};
 const k=small?1.45:1;
 /* The trees that make a gate recognisable go in first, with a dice of their own, so the rest of the campus keeps its trees. */
 for(const t of[...D.gates,cafe,D.street]){let q=11;const dice=()=>(q=q*16807%2147483647)/2147483647;t.trees?.forEach(([x,z,pine,s])=>plant(x,z,!!pine,s));
  t.groves?.forEach(({p,pine})=>{const xs=p.map(v=>v[0]),zs=p.map(v=>v[1]),st=5.4*k;for(let x=Math.min(...xs);x<=Math.max(...xs);x+=st)for(let z=Math.min(...zs);z<=Math.max(...zs);z+=st){const u=x+(dice()-.5)*3,v=z+(dice()-.5)*3,w=dice()<pine,s=1+dice()*.45;if(inside(u,v,p))put(u,v,w,s,3.8)}})}
 /* A road drawn anew keeps the line that its trees were laid out along, so the rest of the campus keeps its trees too. */
 for(const v of roads){if(v.plain)continue;const r=v.trees?{...v,...v.trees}:v,w=r.w>=5;if(!w&&!r.n.includes('百花川')&&r.k!=='footway')continue;for(let i=1,acc=0;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(acc+=L;acc>8.5*k;acc-=8.5*k){const t=1-(acc-8.5*k)/L,x=mix(a[0],b[0],t),z=mix(a[1],b[1],t);if(!onCampus(x,z))continue;for(const s of[-1,1])if(rnd()<.86){const o=(r.w/2+3+rnd())*s/L;put(x+(b[1]-a[1])*o,z-(b[0]-a[0])*o,rnd()<.62,.8+rnd()*.45)}}}}
 for(const s of streams)if(s.canal)for(let i=1;i<s.p.length;i++){const a=s.p[i-1],b=s.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let d=0;d<L;d+=7*k)for(const e of[-1,1]){const o=(5+rnd()*5)*e/L;put(mix(a[0],b[0],d/L)+(b[1]-a[1])*o,mix(a[1],b[1],d/L)-(b[0]-a[0])*o,rnd()<.75,.85+rnd()*.4)}}
 for(const w of[...ponds,...areas.filter(a=>a.k==='scrub')])for(let i=0;i<w.p.length;i++){const a=w.p[i],b=w.p[(i+1)%w.p.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let d=0;d<L;d+=9*k)for(const e of[-1,1]){const o=(5+rnd()*3)*e/L;put(mix(a[0],b[0],d/L)+(b[1]-a[1])*o,mix(a[1],b[1],d/L)-(b[0]-a[0])*o,false,.8+rnd()*.4)}}
 for(const a of areas)if(a.k==='wood'){const xs=a.p.map(q=>q[0]),zs=a.p.map(q=>q[1]),st=6.6*k;for(let x=Math.min(...xs);x<Math.max(...xs);x+=st)for(let z=Math.min(...zs);z<Math.max(...zs);z+=st){const u=x+(rnd()-.5)*st,v=z+(rnd()-.5)*st;if(inside(u,v,a.p))put(u,v,rnd()<.25,.85+rnd()*.6,3.8)}}
 for(let i=0;i<1500/k;i++){const x=-740+rnd()*1180,z=-340+rnd()*720;if(onCampus(x,z)&&rnd()<.75)put(x,z,rnd()<.45,.75+rnd()*.5,6)}
 for(let i=0;i<2600/k;i++){const x=-1150+rnd()*2300,z=-1100+rnd()*2200;if(!onCampus(x,z))put(x,z,rnd()<.08,.7+rnd()*.7,6)}
 const near5={value:new THREE.Vector3(0,0,0)},grp={},leafM=FINE=>{const tM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
 /* Leaves: light and dark clumps through the crown, and a tree shrinks aside when the camera would pass through it. */
 tM.onBeforeCompile=s=>{s.uniforms.near5=near5;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform vec3 near5;varying vec3 lp;varying float lk;').replace('#include <begin_vertex>',`#include <begin_vertex>\nvec4 o4=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);lp=position+o4.xyz*.37;lk=color.g>color.r*1.02?1.:0.;float d5=distance(o4.xz,near5.xy);transformed*=smoothstep(3.2,6.5,distance(o4.xyz,cameraPosition))*(${FINE}?step(d5,near5.z):step(near5.z,d5));`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 lp;varying float lk;${NOISE}\nfloat v3(vec3 p){return (vn(p.xy+p.z*.7)+vn(p.zy*1.03+p.x*.6+4.))*.5;}`).replace('#include <color_fragment>',`#include <color_fragment>\n{float px=length(fwidth(lp)),a=v3(lp*2.1),b=v3(lp*7.3),c=v3(lp*19.);float m=.70+.55*a+.42*(b-.5)*(1.-smoothstep(.1,.5,px))+.5*(c-.5)*(1.-smoothstep(.03,.16,px));diffuseColor.rgb*=mix(1.,m,lk);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.18,1.08,.7),lk*smoothstep(.55,.8,a)*.5);}`)};tM.customProgramCacheKey=()=>'tree'+FINE;return tM},tM=leafM(false);
 list.forEach(l=>(grp[+l[2]+'|'+Math.floor(l[0]/320)+'|'+Math.floor(l[1]/320)]??=[]).push(l));
 for(const g of Object.values(grp))inst(g[0][2]?pineG:leafG,tM,g,(m,l,i)=>{const s=l[3];M4.compose(V3(l[0],hAt(l[0],l[1])-.15,l[1]),Q4.setFromAxisAngle(UP,rnd()*6.28),V3(s*(.9+rnd()*.2),s,s*(.9+rnd()*.2)));m.setMatrixAt(i,l.m=M4.clone());const v=.82+rnd()*.34;m.setColorAt(i,l.c=new THREE.Color(v*(.94+rnd()*.14),v,v*(.88+rnd()*.12)))});
 for(const p of[0,1]){const g=LM.trees.filter(t=>t[2]===p);inst(p?pineG:leafG,tM,g,(m,t,i)=>{const [x,z,,s]=t;M4.compose(V3(x,landAt(x,z)-.2,z),Q4.setFromAxisAngle(UP,h01(x)*6.28),V3(s,s,s));m.setMatrixAt(i,t.m=M4.clone());m.setColorAt(i,t.c=new THREE.Color().setScalar(.85+h01(z)*.25))});list.push(...g)}
 if(!small){const R0=55,CAP=360,{pine,leaf}=crowns(rich),fineM=leafM(true),set=[leaf,pine].map(g=>{const m=new THREE.InstancedMesh(g,fineM,CAP);m.count=0;m.receiveShadow=true;m.frustumCulled=false;m.visible=false;m.setColorAt(0,C);S.add(m);return m});let at=null;
  nearTrees=on=>{if(!on){if(at){at=null;near5.value.z=0;set.forEach(m=>m.visible=false)}return}
   near5.value.set(W.x,W.z,R0);if(at&&Math.hypot(at[0]-W.x,at[1]-W.z)<12)return;at=[W.x,W.z];const n=[0,0];
   for(const l of list)if(l[3]&&Math.abs(l[0]-W.x)<R0+13&&Math.abs(l[1]-W.z)<R0+13){const k=l[2]?1:0;if(n[k]<CAP){set[k].setMatrixAt(n[k],l.m);set[k].setColorAt(n[k]++,l.c)}}
   set.forEach((m,k)=>{m.count=n[k];m.visible=n[k]>0;m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true})}}
}

/* ---------- landmarks ---------- */
buildLandmarks(LM,parts,{scene:S,ground:hAt,small},baseOf,landAt);

{const t=areas.find(a=>a.k==='track');if(t){const [x,z]=mid(t.p),posts=[];for(const s of[-1,1])posts.push([x-3.66,1.22,z+s*49.5,.12,2.44],[x+3.66,1.22,z+s*49.5,.12,2.44],[x,2.44,z+s*49.5,7.44,.12]);
 inst(new THREE.BoxGeometry(1,1,.12),new THREE.MeshStandardMaterial({color:0xf4f4f0,roughness:.5}),posts,(m,l,i)=>m.setMatrixAt(i,M4.makeScale(l[3],l[4],1).setPosition(l[0],hAt(x,l[2])+l[1],l[2])))}}

const gates=buildGates(D.gates,{scene:S,ground:hAt,house:n=>blds.find(b=>b.name===n),calm,small}),streets=buildStreets(D.street,{scene:S,ground:hAt,small},i=>blds[i]),waffles=buildCafe(cafe,{scene:S,ground:hAt},{map:lampT,...CORE});
/** Where feet stand: on the deck and its steps, on an island or the bridge, otherwise on the ground. */
const timberAt=cafeFloor(cafe,hAt),standAt=(x,z)=>timberAt(x,z)??landAt(x,z);
const lines=roadLines([...town],roads.filter(r=>!FOOT.has(r.k)),hAt,(x,z)=>D.gates.some(t=>inside(x,z,t.apron))||mB(x,z),{map:lampT,...CORE},D.street.lines,D.street.paint);S.add(lines.mesh);

/* ---------- time of day ---------- */
const torch=new THREE.PointLight(0xffd9a8,0,16,1.6);torch.position.set(.6,3.4,1.6);
const KEY=[[-14,'#050a18','#132038','#8fa6d8',.35,'#5b70a0',.7],[-7,'#0d1a3a','#46425e','#8fa6d8',.3,'#7078a0',.95],[-2,'#2b4a80','#e09468','#ff9a5a',.4,'#a9a4bb',1.5],[3,'#4675b0','#f0b988','#ffa865',2.8,'#c2c3d2',1.6],[10,'#4a88c6','#e8d6bb','#ffcf9a',4.1,'#cfd8e4',1.55],[20,'#3d82c8','#b9d6e6','#fff0d8',4.5,'#cbdcec',1.5],[60,'#3278c4','#aed0e6','#fff8ec',4.6,'#d2e2f0',1.6]].map(k=>[k[0],new THREE.Color(k[1]),new THREE.Color(k[2]),new THREE.Color(k[3]),k[4],new THREE.Color(k[5]),k[6]]);
const today=new Date(),doy=Math.floor((today-new Date(today.getFullYear(),0,0))/864e5),shadow={x:-80,z:0,r:680};
let hour=15.6;
function setShadow(x,z,r){Object.assign(shadow,{x,z,r});const c=sun.shadow.camera;c.left=c.bottom=-r;c.right=c.top=r;c.near=10;c.far=3200;c.updateProjectionMatrix();sun.shadow.normalBias=r>300?.6:.12;const y=hAt(x,z);sun.target.position.set(x,y,z);sun.position.copy(U.sunDir.value).multiplyScalar(1500).add(sun.target.position);sun.target.updateMatrixWorld();R.shadowMap.needsUpdate=true}
const {eot,dec,lat}=(B=>({eot:9.87*Math.sin(2*B)-7.53*Math.cos(B)-1.5*Math.sin(B),dec:.4093*Math.sin(2*Math.PI*(doy-81)/365),lat:.4358}))(2*Math.PI*(doy-81)/364);
/* The time bar is painted with today's sky: its colours change at the real sunrise and sunset. */
{const noon=12-eot/60-(121.1925-120)/15,half=Math.acos((Math.sin(-.0145)-Math.sin(lat)*Math.sin(dec))/(Math.cos(lat)*Math.cos(dec)))*12/Math.PI,bar=$('time'),at=h=>((h-bar.min)/(bar.max-bar.min)).toFixed(4);bar.style.setProperty('--rise',at(noon-half));bar.style.setProperty('--set',at(noon+half))}
function setTime(t){hour=t;const H=(t+eot/60+(121.1925-120)/15-12)*Math.PI/12;
 const up=Math.sin(dec)*Math.sin(lat)+Math.cos(dec)*Math.cos(H)*Math.cos(lat),e=-Math.cos(dec)*Math.sin(H),n=Math.sin(dec)*Math.cos(lat)-Math.cos(dec)*Math.cos(H)*Math.sin(lat),alt=Math.asin(up)*57.3;
 let i=0;while(i<KEY.length-2&&alt>KEY[i+1][0])i++;const a=KEY[i],b=KEY[i+1],f=clamp((alt-a[0])/(b[0]-a[0]));
 U.zen.value.copy(a[1]).lerp(b[1],f);U.hor.value.copy(a[2]).lerp(b[2],f);sun.color.copy(a[3]).lerp(b[3],f);sun.intensity=mix(a[4],b[4],f);hemi.color.copy(a[5]).lerp(b[5],f);hemi.intensity=mix(a[6],b[6],f);hemi.groundColor.set(0x8b8468).multiplyScalar(1-.75*sst(3,-6,alt));
 const night=U.night.value=sst(3,-6,alt)*1;U.sunCol.value.copy(sun.color).multiplyScalar(1-sst(-3,-9,alt)*.96);
 if(alt>-3)U.sunDir.value.set(e,Math.max(up,.035),-n).normalize();else U.sunDir.value.set(-.45,.72,.4).normalize();
 torch.intensity=night*9;gates.night(night);streets.night(night);waffles.night(night);lines.night(night);S.fog.color.copy(U.hor.value);bulbM.color.setRGB(mix(.75,5,night),mix(.75,3.4,night),mix(.72,1.7,night));R.toneMappingExposure=mix(1.14,1.3,night);setShadow(shadow.x,shadow.z,shadow.r);
 const m=Math.round(t*60),text=String(m/60|0).padStart(2,'0')+':'+String(m%60).padStart(2,'0');$('clock').textContent=text;$('time').setAttribute('aria-valuetext',text);$('bar').classList.toggle('night',alt<-.83)}
$('time').oninput=e=>setTime(+e.target.value);

/* ---------- walker ---------- */
const me=new THREE.Group(),limb={};{const m=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.85}),add=(g,c,x,y,z,p=me)=>{const o=new THREE.Mesh(g,m(c));o.position.set(x,y,z);p.add(o);return o};
 add(new THREE.CapsuleGeometry(.2,.36,4,10),0xf3f1ea,0,1.14,0).scale.z=.75;add(new THREE.SphereGeometry(.145,14,10),0xe3b48f,0,1.61,0);const h=add(new THREE.SphereGeometry(.162,14,10,0,7,0,1.75),0x231c1a,0,1.635,.018);h.rotation.x=.25;
 for(const [k,x,y,l,c,r] of[['la',-.27,1.36,.5,0xf3f1ea,.058],['ra',.27,1.36,.5,0xf3f1ea,.058],['ll',-.1,.84,.68,0x2d3b57,.082],['rl',.1,.84,.68,0x2d3b57,.082]]){const g=new THREE.Group();g.position.set(x,y,0);me.add(g);add(new THREE.CapsuleGeometry(r,l-.1,3,8),c,0,-l/2,0,g);if(k[1]==='l')add(new THREE.BoxGeometry(.13,.09,.27),0xf1efe9,0,-.79,-.05,g);else add(new THREE.SphereGeometry(.06,8,6),0xe3b48f,0,-l+.0,0,g);limb[k]=g}
 const b=new THREE.Mesh(new THREE.CircleGeometry(.36,20),new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:.3,depthWrite:false}));b.rotation.x=-Math.PI/2;b.position.y=.04;me.add(b);me.add(torch);me.visible=false;S.add(me)}
const W={x:80.5,z:-40,yaw:0,pitch:.13,face:0,ph:0,v:0},keys={};let mode='air',fwd='';
/** What the finger on the walk buttons asks for: '', 'walk' or 'run'. */
const pace=p=>{fwd=p;for(const b of $('fwd').children)b.classList.toggle('on',b.dataset.pace===p)};
const blocked=landmarkStops(LM),[ba,bb]=LM.bridge.p,bl=Math.hypot(bb[0]-ba[0],bb[1]-ba[1]),dry=(x,z)=>{const t=((x-ba[0])*(bb[0]-ba[0])+(z-ba[1])*(bb[1]-ba[1]))/bl,o=Math.abs((x-ba[0])*(bb[1]-ba[1])-(z-ba[1])*(bb[0]-ba[0]))/bl;return t>-1.5&&t<bl+1.5&&o<LM.bridge.w/2-.25||LM.isles.some(i=>inside(x,z,i.p)&&reach(i.p,x,z)<.93)};
const free=(x,z)=>!mS(x,z)&&(!mW(x,z)||dry(x,z))&&!blocked.some(q=>Math.hypot(q[0]-x,q[1]-z)<q[2])&&Math.abs(x)<1000&&z>-800&&z<960;

/* ---------- camera ---------- */
const ctl=new MapControls(cam,R.domElement);Object.assign(ctl,{enableDamping:true,dampingFactor:.08,minDistance:45,maxDistance:1700,maxPolarAngle:1.42,autoRotate:!calm,autoRotateSpeed:.22,enabled:false});
ctl.target.set(70,hAt(70,0),5);cam.position.set(610,300,440);ctl.addEventListener('start',()=>{ctl.autoRotate=false;fly=null;spin=false});
let fly=null,spin=false;
const glow=new THREE.Group(),glowM=new THREE.MeshBasicMaterial({color:0xf0542c,transparent:true,opacity:.42,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});S.add(glow);
const laneM=glowM.clone();laneM.side=THREE.DoubleSide;laneM.opacity=.7;
function flyTo(x,z,y,dist=190,from){ctl.autoRotate=spin=false;const d=cam.position.clone().sub(ctl.target);d.y=Math.max(d.y,Math.hypot(d.x,d.z)*.55);if(from)d.set(from[0],1,from[1]);d.setLength(dist);const t=V3(x,y,z);fly={a:cam.position.clone(),b:t.clone().add(d),c:ctl.target.clone(),d:t,t:calm?1:0}}
function setMode(m){mode=m;spin=false;$('air').setAttribute('aria-pressed',m==='air');$('walk').setAttribute('aria-pressed',m==='walk');ctl.enabled=m==='air';me.visible=m==='walk';glow.visible=m==='air';rise=0;endBrowse();if(m==='air')light([]);pace('');$('fwd').hidden=!(small&&m==='walk');$('card').hidden=true;$('list').hidden=true;fly=null;cam.near=m==='walk'?.15:1;
 if(m==='walk'){W.y=undefined;ctl.autoRotate=false;$('tip').hidden=false;$('tip').textContent=small?'按住「走」或「跑」，拖曳畫面轉方向':'W A S D 或方向鍵走路，按住 Shift 跑步，拖曳滑鼠轉方向';clearTimeout(setMode.t);setMode.t=setTimeout(()=>$('tip').hidden=true,9000);setShadow(W.x,W.z,150);$('view').focus()}
 else{$('tip').hidden=true;setShadow(-80,0,680);const y=hAt(W.x,W.z);ctl.target.set(W.x,y,W.z);cam.position.set(W.x+Math.sin(W.yaw)*210,y+170,W.z+Math.cos(W.yaw)*210)}cam.updateProjectionMatrix()}
$('air').onclick=()=>mode!=='air'&&setMode('air');$('walk').onclick=()=>mode!=='walk'&&setMode('walk');
function walkTo(x,z,stand){let q=stand,best=null;for(let r=0;r<130&&!q;r+=2)for(let a=0;a<6.28;a+=.35){const u=x+Math.cos(a)*r,v=z+Math.sin(a)*r;if(free(u,v)&&free(u+3,v)&&free(u-3,v)&&free(u,v+3)&&free(u,v-3)){q=[u,v];for(let k=4;k<=30;k+=2){const m=u+Math.cos(a)*k,o=v+Math.sin(a)*k;if(!free(m,o))break;q=[m,o]}if(Math.hypot(q[0]-u,q[1]-v)<14&&a<5.9&&r<100){best??=q;q=null;continue}break}}q??=best;if(!q)return;W.x=q[0];W.z=q[1];if(Math.hypot(q[0]-x,q[1]-z)>3)W.yaw=Math.atan2(q[0]-x,q[1]-z);W.face=W.yaw;setMode('walk')}
let live=false,drag=null,down=[0,0];const cv=R.domElement;cv.addEventListener('pointerdown',e=>{if(!live)return;down=[e.clientX,e.clientY];if(mode==='walk'){drag=[e.pointerId,e.clientX,e.clientY];cv.setPointerCapture(e.pointerId)}$('list').hidden=true;$('q').blur()});cv.addEventListener('pointermove',e=>{if(drag&&drag[0]===e.pointerId){spin=false;W.yaw-=(e.clientX-drag[1])*.0052;W.pitch=clamp(W.pitch+(e.clientY-drag[2])*.0035,-.42,1.1);drag[1]=e.clientX;drag[2]=e.clientY}});for(const n of['pointerup','pointercancel'])cv.addEventListener(n,()=>drag=null);
cv.addEventListener('click',e=>{if(!live||mode!=='air'||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;const b=under(e.clientX,e.clientY);if(b&&(b.inn||b.name))pick(places.find(p=>p.b&&p.b.name===b.name&&b.name)||{n:b.name||'名稱還沒確認的建築',x:b.cx,z:b.cz,y:b.top+4,b})});
/** The building seen at a point of the screen. */
function under(X,Y){const o=cam.position,d=V3(X/innerWidth*2-1,1-Y/innerHeight*2,.5).unproject(cam).sub(o).normalize();for(let t=2;t<2600;t+=1){const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;if(y<hAt(x,z))return;if(y<130&&mB(x,z)){const b=blds.find(b=>y<b.top+1&&inside(x,z,b.p)&&!b.holes.some(h=>inside(x,z,h)));if(b)return b}}}
addEventListener('keydown',e=>{if(!live||e.target===$('q'))return;keys[e.code]=true;if(mode==='walk'&&/^Arrow|Space/.test(e.code)&&e.target!==$('time'))e.preventDefault()});addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>{for(const k in keys)keys[k]=false;pace('')});
{const f=$('fwd'),at=e=>{const r=f.getBoundingClientRect();pace(e.clientY<r.top+r.height/2?'run':'walk')};
 f.addEventListener('pointerdown',e=>{f.setPointerCapture(e.pointerId);at(e)});f.addEventListener('pointermove',e=>{if(f.hasPointerCapture(e.pointerId))at(e)});for(const n of['pointerup','pointercancel','lostpointercapture'])f.addEventListener(n,()=>pace(''))}$('fwd').oncontextmenu=e=>e.preventDefault();
function stepWalk(dt){const sl=document.activeElement===$('time'),K=(a,b)=>keys[a]||(!sl&&keys[b])?1:0,f=K('KeyW','ArrowUp')-K('KeyS','ArrowDown')+(fwd?1:0),s=K('KeyD','ArrowRight')-K('KeyA','ArrowLeft'),mv=f||s,sp=keys.ShiftLeft||keys.ShiftRight||fwd==='run'?13:5;W.v=mix(W.v,mv?sp:0,1-Math.exp(-dt*9));
 if(mv){const a=W.yaw+Math.atan2(-s,f);let d=a-W.face;d=Math.atan2(Math.sin(d),Math.cos(d));W.face+=d*(1-Math.exp(-dt*11))}
 if(W.v>.05){const dx=-Math.sin(W.face)*W.v*dt,dz=-Math.cos(W.face)*W.v*dt;if(free(W.x+dx,W.z+dz)){W.x+=dx;W.z+=dz}else if(free(W.x+dx,W.z))W.x+=dx;else if(free(W.x,W.z+dz))W.z+=dz;W.ph+=W.v*dt*(W.v>8?1.15:1.75)}
 const y=W.y=mix(W.y??standAt(W.x,W.z),standAt(W.x,W.z),1-Math.exp(-dt*16)),am=clamp(W.v/5)*(W.v>8?.95:.6),q=Math.sin(W.ph)*am;me.position.set(W.x,y+Math.abs(Math.cos(W.ph))*.05*am,W.z);me.rotation.y=W.face;limb.ll.rotation.x=q;limb.rl.rotation.x=-q;limb.la.rotation.x=-q*.8;limb.ra.rotation.x=q*.8;
 const ex=W.x,ey=y+1.75,ez=W.z,cp=Math.cos(W.pitch);let L=6.4;for(let d=.6;d<=6.4;d+=.3)if(mS(ex+Math.sin(W.yaw)*cp*d,ez+Math.cos(W.yaw)*cp*d)){L=Math.max(.8,d-.5);break}W.L=mix(W.L??L,L,L<(W.L??L)?1:1-Math.exp(-dt*4));
 const cx=ex+Math.sin(W.yaw)*cp*W.L,cz=ez+Math.cos(W.yaw)*cp*W.L;cam.position.set(cx,Math.max(ey+Math.sin(W.pitch)*W.L+.25,standAt(cx,cz)+.35),cz);cam.lookAt(ex-Math.sin(W.yaw)*3,ey,ez-Math.cos(W.yaw)*3);if(Math.hypot(W.x-shadow.x,W.z-shadow.z)>45)setShadow(W.x,W.z,150)}

/* ---------- places, labels, search ---------- */
const MARK=[['百花川',86,60],['中大湖',-128,-262],['湖心亭',-97.4,-246.4],['大草坪',-15,-95],['操場（田徑場）',-257,18],['太極銅雕',110,-89.6],['宵夜街',110,372,[110.6,340]],['荷花池',30,212],['烏龜池',284,-224]];
const TOP=['總圖書館','行政大樓','大禮堂','依仁堂','男九舍','管理二館','工程五館','文學一館','中正圖書館（舊圖）','曦望居','女十四舍','中大國民運動中心','工程一館','志希館','健雄館','客家學院大樓','教學研究綜合大樓','男十三舍'];
/* Shops outside the campus have no label here; the food page of the menu shows them. On foot the sign on the wall says it already. */
const signed=new Set(D.street.signs.map(s=>s[0]));
const places=[...[...D.gates,cafe].map(t=>({n:t.name,aliases:t.aliases,note:t.note,stand:t.stand,dist:t.dist,from:t.from,x:t.x,z:t.z,y:hAt(t.x,t.z)+7,g:'地標',mark:1,pr:0})),...D.street.lots.map(l=>({n:l.name,aliases:l.aliases,note:l.note,stand:l.stand,dist:70,from:l.from,x:l.x,z:l.z,y:hAt(l.x,l.z)+3,g:'停車場',pr:2})),...MARK.map(([n,x,z,stand])=>({n,x,z,stand,y:hAt(x,z)+5,g:'地標',mark:1,pr:0})),...blds.filter(b=>b.show&&b.inn).map(b=>({n:b.name,x:b.cx,z:b.cz,y:b.top+4,g:b.st===1||b.name.endsWith('新村')?'宿舍':'系館與建築',b,pr:TOP.includes(b.name)?1+TOP.indexOf(b.name)*.01:2})),...D.shops.filter(([,x,z])=>onCampus(x,z)).map(([n,x,z])=>({n,x,z,y:hAt(x,z)+3.4,shop:1,sign:signed.has(n),pr:3}))].sort((a,b)=>a.pr-b.pr);
/* What the menu shows on the map instead of the usual labels: '', 'rent' or 'food', its entries, and the one that is open. */
let browse='',lane=null,lanes=[];const sets={rent:[],food:[]};let cur=null,order=places,college=null,rise=0,risen=0;const card=$('card'),part=q=>card.querySelector(q);
/** Tint these buildings and keep their labels in front. */
function light(names){const lit=new Set(names);glow.children.forEach(m=>m.geometry.dispose());glow.clear();
 for(const b of blds)if(b.name&&lit.has(b.name)){const path=(P,r)=>{r.forEach((q,i)=>i?P.lineTo(q[0],-q[1]):P.moveTo(q[0],-q[1]));return P},s=path(new THREE.Shape(),b.p);s.holes=b.holes.map(h=>path(new THREE.Path(),h));const m=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:b.top-b.y0+3.4,bevelEnabled:false}).rotateX(-Math.PI/2),glowM);m.position.y=b.y0-2;m.renderOrder=5;glow.add(m)}
 places.forEach(p=>{p.hot=!!p.b&&lit.has(p.n);p.e?.classList.toggle('hot',p.hot)});order=browse?lanes:lit.size?[...places].sort((a,b)=>b.hot-a.hot||a.pr-b.pr):places}
const spot=name=>places.find(p=>p.b&&p.n===name);
/** Shows the card for a place; in walk mode it goes there instead. */
function show(p,title,text,go,dist){if(!p?.lane)endBrowse();cur={p,go};$('list').hidden=true;$('q').blur();if(mode==='walk'){part('.go').click();return}
 if(p)flyTo(p.x,p.z,p.y-6,dist??(p.b?Math.max(150,Math.sqrt(p.b.area)*3.4):170),p.from);part('h2').textContent=title;part('p').textContent=text;part('.go').textContent='走到這裡';part('.in').replaceChildren();part('.site').hidden=true;card.classList.toggle('rent',!!p?.lane);card.classList.remove('bare');card.hidden=false}
/** On a phone the card covers the lower half, so the picture moves up to keep the building in sight. */
const makeRoom=()=>{rise=innerWidth<720&&!card.hidden?card.offsetHeight/2:0};
function pick(p){light(p.b?.name?[p.n]:[]);show(p,p.n,p.note??describe(p.b),p.n,p.dist);if(mode==='walk')return;const u=p.b?.name?unitsIn(units.colleges,p.n):[];if(u.length){const h=document.createElement('b');h.textContent='在這棟的單位';part('.in').append(h,...u.map(x=>row(x.name,(x.where??'').replace(/^.*系辦在 /,''),()=>pickUnit(x))))}makeRoom()}
function pickUnit(u){const c=units.colleges.find(c=>c.units.includes(u)),o=u.at.length?u:officeOf(c);light(o?o.at:[]);show(o&&spot(o.at[0]),u.name,describeUnit(u,c),o&&`${o.name}在${placeOf(o)}`);if(mode==='walk')return;if(!u.at.length)part('.go').textContent='走到學院辦公室';part('.go').hidden=!o;const a=part('.site');a.href=u.url;a.hidden=false;makeRoom()}
part('.go').onclick=()=>{if(!cur?.p)return;const {p,go}=cur;walkTo(p.x,p.z,p.stand);if(go!==p.n)$('tip').textContent=`${go}。${$('tip').textContent}`};part('.x').onclick=()=>{card.hidden=true;endBrowse();light([]);makeRoom()};
for(const p of places){const e=document.createElement('button');e.textContent=p.n;e.className=p.shop?'shop':p.mark?'mark':'';e.style.display='none';if(p.shop)e.tabIndex=-1;else e.onclick=()=>pick(p);$('labels').append(e);p.e=e;p.on=false}
places.forEach(p=>{p.e.style.display='';p.w=p.e.offsetWidth||p.n.length*15+18;p.e.style.display='none'});
function row(text,side,fn){const e=document.createElement('button'),s=document.createElement('span');s.textContent=text;e.append(s);if(side){const c=document.createElement('i');c.textContent=side;e.append(c)}e.onclick=fn;return e}
function list(){const q=$('q').value.trim(),L=$('list'),head=t=>{const b=document.createElement('b');b.textContent=t;L.append(b)};L.replaceChildren();L.scrollTop=0;L.hidden=false;
 const where=u=>u.at[0]||'還沒確認';if(q)college=null;
 if(college){L.append(row('‹ 全部學院','',()=>{college=null;light([]);list()}));head(college.name);college.units.forEach(u=>L.append(row(u.name,where(u),()=>pickUnit(u))));return}
 if(q){const f=units.colleges.flatMap(c=>c.units).filter(u=>matchesUnit(u,q));if(f.length){head('系所');f.forEach(u=>L.append(row(u.name,where(u),()=>pickUnit(u))))}}
 else{head('學院與系所');units.colleges.forEach(c=>L.append(row(c.name,`${c.units.length} 個單位 ›`,()=>openCollege(c))))}
 for(const g of['地標','系館與建築','宿舍','停車場']){const a=places.filter(p=>p.g===g&&matches(p,q));if(a.length)head(g);a.forEach(p=>L.append(row(p.n,p.b?.code,()=>pick(p))))}
 if(!L.children.length)head('找不到，換個名字試試')}
/** Lists a college and shows all of its buildings at once. */
function openCollege(c){endBrowse();college=c;list();const at=[...new Set(c.units.flatMap(u=>u.at))],P=at.map(spot).filter(Boolean);card.hidden=true;makeRoom();light(at);if(mode!=='air'||!P.length)return;
 const lo=[Math.min(...P.map(p=>p.x)),Math.min(...P.map(p=>p.z))],hi=[Math.max(...P.map(p=>p.x)),Math.max(...P.map(p=>p.z))],x=(lo[0]+hi[0])/2,z=(lo[1]+hi[1])/2;flyTo(x,z,hAt(x,z),Math.max(300,Math.hypot(hi[0]-lo[0],hi[1]-lo[1])*1.5+160))}
$('q').onfocus=$('q').oninput=list;/* While a Chinese input method is still open, Enter and Escape belong to the word being typed. Safari tells only by key code 229. */
$('q').onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Enter'&&$('q').value.trim())$('list').querySelector('button')?.click();if(e.key==='Escape'){$('list').hidden=true;e.target.blur()}};
const pv=V3();function labels(){const w=innerWidth,h=innerHeight,box=[],air=mode==='air',cd=cam.position.distanceTo(ctl.target);for(const p of order){let ok=false,X,Y;const d=Math.hypot(p.x-cam.position.x,p.z-cam.position.z,p.y-cam.position.y);
  if(air?(p.hot||p.shop?p.hot||cd<260&&d<320:p.pr<2||cd<560):(p.shop?!p.sign&&d<42:d<(p.mark?130:p.pr<2?230:120))&&d>6){pv.set(p.x,air||p.shop?p.y:Math.min(p.y,cam.position.y+d*.33),p.z).project(cam);if(pv.z<1&&Math.abs(pv.x)<1.05&&Math.abs(pv.y)<1){X=(pv.x*.5+.5)*w-6;Y=(-pv.y*.5+.5)*h-26;if(p.pin&&p.hot)X=Math.min(X,w-p.w-4);const g=p.pin?1:5;/* Houses and lanes stand closer than their labels are wide: a label without room moves up. The name of a shop only a little, or it would seem to belong to another house; it comes up nearer by. */for(let up=0;up<(p.pin&&p.lane.what?2:p.lane?6:1)&&!ok;up++){if(up)Y-=30;ok=!keep.some(b=>X<b.right+6&&X+p.w>b.left-6&&Y<b.bottom+4&&Y+25>b.top-4)&&!box.some(b=>X<b[0]+b[2]+g&&X+p.w+g>b[0]&&Math.abs(Y-b[1])<29)}}}
  if(ok){box.push([X,Y,p.w]);p.e.style.transform=`translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`}if(ok!==p.on){p.on=ok;p.e.style.display=ok?'':'none'}}}

/* ---------- rentals and shops: one label per lane, and nothing else on the map meanwhile ---------- */
/** An entry is one lane, or a part of a long road: then `road` names the road and `box` says which part. */
const roadsOf=l=>[l.road??l.name].flat(),addr=(l,h)=>roadsOf(l)[0]+h.no;
/** Whether a road belongs to an entry; the alleys (弄) of a lane count as the lane. */
const onLane=(l,n)=>!!n&&roadsOf(l).some(r=>n.startsWith(r)&&/^(\d+弄)?$/.test(n.slice(r.length)));
/** What stands on the door plate, short enough for the map: 145之3號 is 145-3. */
const plate=h=>h.no.match(/^\d+(之\d+)?/)[0].replace('之','-');
/** Houses in an entry; one house can have two landlords, each with a line of their own. */
const countOf=l=>l.what?l.homes.length:new Set(l.homes.map(h=>h.no)).size;
/** Closest point on the middle of these roads, and with `out` only of what a wall facing that way looks at. */
function nearRoad(at,ok,out){let best=null;for(const r of roads)if(ok(r))for(let i=1;i<r.p.length;i++){const[a,b]=[r.p[i-1],r.p[i]],t=clamp(((at[0]-a[0])*(b[0]-a[0])+(at[1]-a[1])*(b[1]-a[1]))/((b[0]-a[0])**2+(b[1]-a[1])**2)),q=[mix(a[0],b[0],t),mix(a[1],b[1],t)],d=Math.hypot(q[0]-at[0],q[1]-at[1]);if((!best||d<best[2])&&(!out||(q[0]-at[0])*out[0]+(q[1]-at[1])*out[1]>d*.5))best=[...q,d]}return best}
/** Tints one house of a row: its own width, ten metres deep, as high as the block it stands in. */
function paintHome(p){const[x,z,w]=p.pin.at;if(!w)return;/* Only its gate is known. */const [ux,uz]=p.into,at=(s,d)=>[x-uz*s+ux*d,z+ux*s+uz*d],b=blds.find(b=>inside(...at(0,5),b.p)),y=b?.y0??hAt(x,z),s=new THREE.Shape();[at(-w/2,0),at(w/2,0),at(w/2,11),at(-w/2,11)].forEach((q,i)=>i?s.lineTo(q[0],-q[1]):s.moveTo(q[0],-q[1]));
 const m=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:(b?b.top-b.y0:9)+3.4,bevelEnabled:false}).rotateX(-Math.PI/2),glowM);m.position.y=y-2;m.renderOrder=5;glow.add(m)}
const only=l=>{for(const p of[...places,...[...sets.rent,...sets.food].flatMap(p=>[p,...p.pins])]){p.on=false;p.e.style.display='none'}order=l};
/** Where to stand to read the sign of a shop: a few steps along the street from q, on the side with more room behind for the camera. */
function facing(at,q,out){let best=null;for(const s of[6,-6,4,-4,0]){const p=[q[0]-out[1]*s,q[1]+out[0]*s],d=Math.hypot(p[0]-at[0],p[1]-at[1])||1;let room=0;while(room<7&&free(p[0]+(p[0]-at[0])/d*room,p[1]+(p[1]-at[1])/d*room))room+=.5;if(!best||room>best[2])best=[...p,room]}return best.slice(0,2)}
/** Puts an entry on the map: its own label, and one for each of its houses or shops whose place is known. */
function addLane(set,l,n){const p={n,x:l.at[0],z:l.at[1],y:hAt(...l.at)+12,stand:l.at,from:l.from,dist:l.dist,pr:0,lane:l,set,pins:[],on:false},label=(q,name,fn)=>{const e=document.createElement('button');e.className=name;e.onclick=fn;$('labels').append(e);q.e=e;return e};
 label(p,'lane',()=>pickLane(p)).textContent=n;p.w=p.e.offsetWidth||n.length*15+24;p.e.style.display='none';sets[set].push(p);
 for(const h of l.homes){if(!h.at)continue;const q=h.from??nearRoad(h.at,h.ok??(r=>roadsOf(l).includes(r.n)),h.out)??l.at,d=Math.hypot(h.at[0]-q[0],h.at[1]-q[1])||1,pin={n:h.name||addr(l,h),x:h.at[0],z:h.at[1],y:hAt(h.at[0],h.at[1])+5,stand:h.out?facing(h.at,q,h.out):[mix(q[0],h.at[0],.2),mix(q[1],h.at[1],.2)],into:h.out?.map(v=>-v)??[(h.at[0]-q[0])/d,(h.at[1]-q[1])/d],pr:0,lane:l,pin:h,on:false},b=label(pin,'pin',()=>pickHome(h));
  pin.short=l.what?h.name:plate(h);b.textContent=pin.short;b.title=`${h.name} ${h.no??''}`.trim();b.setAttribute('aria-label',b.title);pin.w=b.offsetWidth||30;b.style.display='none';p.pins.push(pin)}}
for(const l of D.rent?.lanes??[])addLane('rent',l,`${l.name}・${countOf(l)} 間`);
/* A shop stands where its sign hangs; one without a sign faces the nearest road. */
const DRIVE=['secondary','tertiary','unclassified','residential','service','living_street','pedestrian'];
for(const{吃的,商店,...a}of D.food?.areas??[])for(const[what,shops]of Object.entries({吃的,商店})){if(!shops?.length)continue;
 const homes=shops.map(([name,kind,x,z,sign=name])=>{const s=D.street.signs.filter(s=>s[0]===sign&&Math.hypot(s[1]-x,s[2]-z)<16).sort((a,b)=>Math.hypot(a[1]-x,a[2]-z)-Math.hypot(b[1]-x,b[2]-z))[0];return{name,kind,at:s?[s[1],s[2],Math.max(3,s[5])]:[x,z,4],out:s&&[s[3],s[4]],ok:r=>DRIVE.includes(r.k)}});
 addLane('food',{...a,what,homes},`${a.name}・${what} ${shops.length} 家`)}
$('rent-sum').textContent=`目前約 ${sets.rent.reduce((n,p)=>n+countOf(p.lane),0)} 間，點巷子看有哪些。`;
const laneRow=p=>{const e=row(p.lane.name,`${countOf(p.lane)} ${p.lane.what?'家':'間'} ›`,()=>pickLane(p));e.className='row';return e};$('rent-lanes').replaceChildren(...sets.rent.map(laneRow));
$('food-lanes').replaceChildren(...['吃的','商店'].flatMap(k=>[Object.assign(document.createElement('h3'),{textContent:k}),...sets.food.filter(p=>p.lane.what===k).map(laneRow)]));
$('rent-report').querySelector('button').onclick=()=>openReport();
/* What to eat: the wheel knows every place to eat, and leads to the door of the one that comes up. */
const meals=sets.food.filter(p=>p.lane.what==='吃的').flatMap(p=>p.lane.homes.map(h=>{const pin=p.pins.find(q=>q.pin===h);return{name:h.name,kind:h.kind,street:p.lane.name,x:pin.x,z:pin.z,go(){cur={p:pin,go:`${h.name}在${p.lane.name}`};part('.go').click()}}}));
const wheel=meals.length&&D.food.wheel?makeWheel(meals,D.food.wheel,calm):null;$('food-wheel').hidden=!wheel;$('food-wheel').onclick=()=>wheel.open();
function startBrowse(what){if(mode!=='air')setMode('air');browse=what;lanes=sets[what];lane=null;card.hidden=true;$('list').hidden=true;light([]);makeRoom();only(lanes);if(!lanes.length)return;
 const X=lanes.map(p=>p.x),Z=lanes.map(p=>p.z),lo=[Math.min(...X),Math.min(...Z)],hi=[Math.max(...X),Math.max(...Z)],x=(lo[0]+hi[0])/2,z=(lo[1]+hi[1])/2;flyTo(x,z,hAt(x,z),Math.max(520,Math.hypot(hi[0]-lo[0],hi[1]-lo[1])*.9+160))}
function endBrowse(){if(!browse)return;browse='';lane=null;only(places)}
/** Paints the lane itself, or the part of the road an entry covers. */
function paintLane(l){const[x0,z0,x1,z1]=l.box??[-1e9,-1e9,1e9,1e9];for(const r of roads){if(!onLane(l,r.n))continue;const v=[],w=r.w/2+.8;
 for(let i=1;i<r.p.length;i++){const[a,b]=[r.p[i-1],r.p[i]],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=-(b[1]-a[1])/L*w,nz=(b[0]-a[0])/L*w,k=Math.ceil(L/4),at=(t,s)=>{const x=mix(a[0],b[0],t)+nx*s,z=mix(a[1],b[1],t)+nz*s;return[x,hAt(x,z)+.6,z]};
  for(let j=0;j<k;j++){const p=at(j/k,1),q=at(j/k,-1),u=at((j+1)/k,1),o=at((j+1)/k,-1);if(p[0]<x0||p[0]>x1||p[2]<z0||p[2]>z1)continue;v.push(...p,...u,...q,...q,...u,...o)}}
 if(!v.length)continue;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));const m=new THREE.Mesh(g,laneM);m.renderOrder=5;glow.add(m)}}
/** Rents by year and notes by month from rent-notes.json, newest first: [when, lines][]. */
const notesOf=(l,h,k)=>Object.entries(D.rentNotes?.[addr(l,h)]?.[k]??{}).sort((a,b)=>b[0].localeCompare(a[0]));
const homeName=h=>h.name||addr(lane.lane,h);
/** Flies to the middle of a lane's houses, far enough back to see every number clear of the card and the bars. */
function frameLane(p){const mid=k=>{const v=p.pins.map(q=>q[k]);return v.length?(Math.min(...v)+Math.max(...v))/2:p[k]},t=V3(mid('x'),p.y-6,mid('z')),c=cam.clone(),w=innerWidth,h=innerHeight,over=[...keep,card.getBoundingClientRect()];c.setViewOffset(w,h,0,rise,w,h);let d=p.dist;
 for(;d<800;d*=1.05){c.position.copy(t).add(V3(p.from[0],1,p.from[1]).setLength(d));c.lookAt(t);c.updateMatrixWorld();
  if(p.pins.every(q=>{pv.set(q.x,q.y,q.z).project(c);const X=(pv.x*.5+.5)*w,Y=(-pv.y*.5+.5)*h;return X>22&&X<w-22&&Y>30&&Y<h&&!over.some(b=>X>b.left-22&&X<b.right+22&&Y>b.top-6&&Y<b.bottom+32)}))break}
 flyTo(t.x,t.z,t.y,d,p.from)}
function pickLane(p){if(browse!==p.set)startBrowse(p.set);lane=p;const l=p.lane;show(p,l.name,l.what?`${countOf(l)} 家${l.what}`:`${countOf(l)} 間租屋處`,p.n,p.dist);light([]);paintLane(l);showPins(p);part('.in').append(...l.homes.map(h=>row(...(l.what?[h.name,h.kind]:[h.no,h.name]),()=>pickHome(h))));makeRoom();if(mode==='air')frameLane(p)}
function showPins(p,h){for(const q of p.pins){q.hot=q.pin===h;q.e.classList.toggle('hot',q.hot);q.e.textContent=q.hot?q.n:q.short;q.e.style.display='';q.w=q.e.offsetWidth||30}only([...[...p.pins].sort((a,b)=>!!b.hot-!!a.hot),...lanes.filter(q=>q!==p)])}
function pickHome(h){const p=lane,l=p.lane,pin=p.pins.find(q=>q.pin===h);light([]);paintLane(l);if(pin){paintHome(pin);flyTo(pin.x,pin.z,pin.y,95,[-pin.into[0],-pin.into[1]])}showPins(p,h);const foot=document.createElement('div');foot.className='foot';foot.append(row('‹ 返回','',()=>pickLane(p)));
 if(l.what){cur={p:pin,go:`${h.name}在${l.name}`};part('h2').textContent=h.name;part('p').textContent=h.kind;part('.in').replaceChildren(foot);makeRoom();return}
 cur={p:pin??p,go:h.name?`${h.name}在${addr(l,h)}`:pin?pin.n:`${homeName(h)}在這條巷子裡`};part('h2').textContent=homeName(h);
 const tel=h.tel.map(n=>Object.assign(document.createElement('a'),{href:`tel:${n.replace(/-/g,'')}`,textContent:n}));
 /* Address; landlord and phones. Without a name the address is the title, and the phones come right below it. */
 card.classList.toggle('bare',!h.name);
 const lines=[h.name&&[addr(l,h)],[h.host,...tel.flatMap(a=>[' / ',a])],[h.old&&'資料較舊，請先打電話確認'],[!pin&&'還沒確認是哪一棟']].filter(a=>a&&a[0]);
 part('p').replaceChildren(...lines.flatMap((a,i)=>i?['\n',...a]:a));foot.append(row('回報租金 ›','',()=>openReport([addr(l,h),h.name].filter(Boolean).join('・'),[addr(l,h),h.name,h.host].filter(Boolean).join(' '))));
 /* Under a line each: what it costs, and what else people told. */
 const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text}),section=(kind,...a)=>{const box=document.createElement('div');box.className=kind;box.append(...a);return box},more=notesOf(l,h,'其他');
 part('.in').replaceChildren(...notesOf(l,h,'租金').map(([year,t])=>{const p=el('p','');p.append(...t.flatMap((x,i)=>i?[' / ',el('span',x)]:[el('span',x)]));return section('part',el('b',`租金（${year}）`),p)}),...(more.length?[section('part more',el('b','其他'),...more.flatMap(([when,t])=>[el('small',when),...t.map(x=>el('p',x))]))]:[]),foot);makeRoom()}

/* ---------- compass ---------- */
const north=()=>mode==='walk'?W.yaw:Math.atan2(cam.position.x-ctl.target.x,cam.position.z-ctl.target.z);
function turnNorth(dt){let a=north();a=Math.atan2(Math.sin(a),Math.cos(a));const end=calm||Math.abs(a)<.004,s=end?a:a*(1-Math.exp(-dt*6));if(mode==='walk')W.yaw=end?0:a-s;else cam.position.sub(ctl.target).applyAxisAngle(V3(0,1,0),-s).add(ctl.target);if(end)spin=false}

/* ---------- view ---------- */
const ui=document.getElementById('campus-ui');let keep=[],n=0;setTime(hour);
return {scene:S,camera:cam,
 enter(arriving){live=true;R.toneMapping=THREE.ACESFilmicToneMapping;R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;R.shadowMap.autoUpdate=false;setTime(hour);if(mode!=='air')setMode('air');ctl.enabled=true;ctl.autoRotate=!calm;
  ctl.target.set(70,hAt(70,0),5);const end=V3(610,300,440);cam.position.copy(end);if(arriving&&!calm){cam.position.set(420,1150,560);fly={a:cam.position.clone(),b:end,c:ctl.target.clone(),d:ctl.target.clone(),t:0,s:2.4}}},
 leave(){live=false;ctl.enabled=false;fly=null;for(const k in keys)keys[k]=false;pace('');$('list').hidden=true;$('card').hidden=true;closeReport();wheel?.close();endBrowse();light([]);rise=risen=0;cam.clearViewOffset()},
 resize(w,h){keep=['#find','#bar','#back','#north','#menu'].map(q=>document.querySelector(q).getBoundingClientRect());cam.clearViewOffset();risen=0;makeRoom();cam.aspect=w/h;cam.fov=cam.aspect<.8?60:46;cam.updateProjectionMatrix()},
 browse(what){if(what)startBrowse(what);else if(!lane)endBrowse()},
 north,faceNorth(){ctl.autoRotate=false;fly=null;spin=true},
 update(dt){U.time.value+=dt;if(spin)turnNorth(dt);
  nearTrees(mode==='walk');if(gates.update(dt,mode==='walk'?W:null))R.shadowMap.needsUpdate=true;if(mode==='walk')stepWalk(dt);else{if(fly){fly.t=Math.min(1,fly.t+dt/(fly.s??1.5));const e=sst(0,1,fly.t);cam.position.lerpVectors(fly.a,fly.b,e);ctl.target.lerpVectors(fly.c,fly.d,e);if(fly.t>=1)fly=null}ctl.update(dt);const g=hAt(cam.position.x,cam.position.z)+4;if(cam.position.y<g)cam.position.y=g}
  if(Math.abs(rise-risen)>.5){risen=calm?rise:mix(risen,rise,1-Math.exp(-dt*7));if(Math.abs(rise-risen)<=.5)risen=rise;risen?cam.setViewOffset(innerWidth,innerHeight,0,risen,innerWidth,innerHeight):cam.clearViewOffset()}
  cam.updateMatrixWorld();if(n++%2===0)labels()},
 debug:{places,pick,pickUnit,openCollege,under,units,setMode,setTime,walkTo,W,blds,free}};
}
