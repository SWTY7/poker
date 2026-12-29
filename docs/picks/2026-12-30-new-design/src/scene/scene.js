// The card room: table, chips, cards, window view and five seated players.
import * as THREE from 'three'
import {buildPerson,TABLE_Y} from './people.js'
import {card,back,chipTop,CHIP} from '../cards.js'
import {art,DUSK} from '../cities.js'
export const A=3.2,B=1.95,TOP=TABLE_Y,PS=1.1
const loader=(svg,w,h)=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(i,0,0,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;ok(t)};i.onerror=no;i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg.replace('<svg ',`<svg width="${w}" height="${h}" `))})
const cache={},tex=(k,f)=>cache[k]??=f()
const P=(o)=>new THREE.MeshPhysicalMaterial(o)
function rr(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s}
export const CW=.5,CH=.7
export async function cardMesh(k,w=CW){const h=w*1.4,g=new THREE.ShapeGeometry(rr(w,h,w*.065),6),p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5)
 const f=k==='back'?await tex('back',()=>loader(back(),500,700)):await tex(k,()=>loader(card(k),500,700)),b=await tex('back',()=>loader(back(),500,700))
 const G=new THREE.Group();const m=new THREE.Mesh(g,P({map:f,color:'#cfccc6',roughness:.75}));m.position.z=.006;const e=new THREE.Mesh(new THREE.ExtrudeGeometry(rr(w,h,w*.065),{depth:.009,bevelEnabled:false}),P({color:'#f4efe4',roughness:.6}));e.position.z=-.004
 const bk=new THREE.Mesh(g,P({map:b,roughness:.4}));bk.rotation.y=Math.PI;bk.position.z=-.006;for(const q of[m,e,bk])q.castShadow=q.receiveShadow=true;G.add(m,e,bk);G.userData.tag='card';return G}
function sideTex(v){return tex('s'+v,async()=>{const c=document.createElement('canvas');c.width=512;c.height=32;const x=c.getContext('2d'),[a,b]=CHIP[v];x.fillStyle=a;x.fillRect(0,0,512,32);x.fillStyle=b;for(let i=0;i<8;i++)x.fillRect(i*64+20,0,24,32);x.fillStyle='rgba(0,0,0,.28)';x.fillRect(0,0,512,2);x.fillRect(0,30,512,2);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t})}
export const CR=.155,CT=.047
let sd=5;const rnd=()=>{sd=sd*16807%2147483647;return sd/2147483647}
export async function chipColumn(vals){const G=new THREE.Group();const geo=cache.cg??=(()=>{const b=.006,p=[[0,0],[CR-b,0],[CR,b],[CR,CT-b],[CR-b,CT]].map(q=>new THREE.Vector2(...q));return{side:new THREE.CylinderGeometry(CR,CR,CT-.004,40,1,true),cap:new THREE.CircleGeometry(CR,40)}})()
 for(let i=0;i<vals.length;i++){const v=vals[i];const top=await tex('t'+v,()=>loader(chipTop(v),256,256)),sd2=await sideTex(v);const g=new THREE.Group();const s=new THREE.Mesh(geo.side,cache['ms'+v]??=P({map:sd2,roughness:.42,clearcoat:.4,clearcoatRoughness:.35}));s.position.y=CT/2;const c=new THREE.Mesh(geo.cap,cache['mt'+v]??=P({map:top,color:'#dedbd5',roughness:.7}));c.rotation.x=-Math.PI/2;c.position.y=CT-.002;for(const q of[s,c])q.castShadow=q.receiveShadow=true;g.add(s,c);g.position.set((rnd()-.5)*.012,i*CT,(rnd()-.5)*.012);g.rotation.y=rnd()*6;G.add(g)}return G}
// a believable stack that adds up exactly to n
export function breakdown(n){const c={};let r=n;const t=(v,up,extra)=>{let k=(r%up)/v;if(r-k*v>=extra*v&&r>=up*2)k+=extra;c[v]=k;r-=k*v};t(5,25,5);t(25,100,4);t(100,500,5);t(500,1000,2);c[1000]=r/1000;const sum=Object.entries(c).reduce((a,[v,k])=>a+v*k,0);if(sum!==n)throw Error('chips '+n+' '+sum);return c}
export async function chipPile(n,{cols=0,gap=2.12}={}){const c=breakdown(n),G=new THREE.Group();let columns=[];for(const v of[1000,500,100,25,5]){let k=c[v];while(k>0){const m=Math.min(k,12);columns.push(Array(m).fill(v));k-=m}}
 const place=[[0,0],[1,0],[-1,0],[.5,.87],[-.5,.87],[1.5,.87],[-1.5,.87]];for(let i=0;i<columns.length;i++){const col=await chipColumn(columns[i]);const[x,z]=place[i]||[i-3,1.7];col.position.set(x*CR*gap,0,z*CR*gap);G.add(col)}return G}
export async function chipBet(n,small){let r=n;const v=[];for(const d of[1000,500,100,25,5])while(r>=d){v.push(d);r-=d}return chipColumn(v)}
export function ellipse(t,k=1,off=0){const x=A*Math.sin(t),z=-B*Math.cos(t);const nx=Math.sin(t)/A,nz=-Math.cos(t)/B,l=Math.hypot(nx,nz);return[x*k+nx/l*off,z*k+nz/l*off]}
const D=Math.PI/180
export const SEAT={tomas:-80*D,lina:-42*D,jax:0,mona:42*D,bea:80*D}
function oval(a,b){const s=new THREE.Shape();s.absellipse(0,0,a,b,0,Math.PI*2);return s}
export async function buildTable(G,o){
 const felt=document.createElement('canvas');felt.width=felt.height=1024;const x=felt.getContext('2d');x.fillStyle=o.felt||'#1f6a4a';x.fillRect(0,0,1024,1024);for(let i=0;i<90000;i++){x.fillStyle=`rgba(${rnd()>.5?'255,255,255':'0,0,0'},${.02+rnd()*.045})`;x.fillRect(rnd()*1024,rnd()*1024,1.5+rnd()*2,1)}
 const ft=new THREE.CanvasTexture(felt);ft.colorSpace=THREE.SRGBColorSpace;ft.wrapS=ft.wrapT=THREE.RepeatWrapping;ft.repeat.set(.35,.35)
 const top=new THREE.Mesh(new THREE.ShapeGeometry(oval(A,B),96),P({map:ft,roughness:.97,sheen:1,sheenRoughness:.5,sheenColor:new THREE.Color(o.felt||'#1f6a4a').lerp(new THREE.Color('#fff'),.25)}));top.rotation.x=-Math.PI/2;top.position.y=TOP;top.receiveShadow=true;top.userData.tag='felt';G.add(top)
 // stitched line
 const ln=[];for(let i=0;i<200;i++){const t=i/200*Math.PI*2;ln.push(new THREE.Vector3((A-.72)*Math.sin(t),TOP+.002,(B-.62)*Math.cos(t)))}const st=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ln,true),400,.007,6,true),P({color:o.line||'#e4c887',roughness:.6}));st.receiveShadow=true;G.add(st)
 const ring=(ra,rb,r,mat,y,sy=1)=>{const p=[];for(let i=0;i<160;i++){const t=i/160*Math.PI*2;p.push(new THREE.Vector3(ra*Math.cos(t),0,rb*Math.sin(t)))}const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p,true),320,r,24,true),mat);m.position.y=y;m.scale.y=sy;m.castShadow=m.receiveShadow=true;G.add(m);return m}
 ring(A+.14,B+.14,.17,P({color:o.rail||'#4a2418',roughness:.42,clearcoat:.5,clearcoatRoughness:.35}),TOP+.0,.72).userData.tag='rail'
 ring(A-.02,B-.02,.022,P({color:'#d3a552',metalness:1,roughness:.25}),TOP+.01)
 const wood=new THREE.Mesh(new THREE.ExtrudeGeometry(oval(A+.3,B+.3),{depth:.5,bevelEnabled:false,curveSegments:96}),P({color:'#3a1f14',roughness:.35,clearcoat:.6}));wood.rotation.x=Math.PI/2;wood.position.y=TOP-.04;wood.castShadow=true;G.add(wood)}
export async function buildRoom(G,o){const W=o.wall||'#4b6f63';const z=-7.6,mk=P({color:W,roughness:.92});
 const wx=[-5.3,0,5.3],ww=1.95;const sh=new THREE.Shape();sh.moveTo(-14,-6);sh.lineTo(14,-6);sh.lineTo(14,7);sh.lineTo(-14,7);const y0=-1.6,y1=1.9;for(const c of wx){const h=new THREE.Path();h.moveTo(c-ww,y0);h.lineTo(c+ww,y0);h.lineTo(c+ww,y1);h.absarc(c,y1,ww,0,Math.PI,false);h.lineTo(c-ww,y0);sh.holes.push(h)}
 const wall=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:.5,bevelEnabled:false,curveSegments:40}),mk);wall.position.z=z;wall.receiveShadow=true;wall.userData.tag='wall';G.add(wall)
 const fr=P({color:o.frame||'#caa46a',roughness:.4,metalness:.55});for(const c of wx){const p=[];p.push(new THREE.Vector3(c-ww,y0,0),new THREE.Vector3(c-ww,y1,0));for(let i=1;i<20;i++){const a=Math.PI-i/20*Math.PI;p.push(new THREE.Vector3(c+ww*Math.cos(a),y1+ww*Math.sin(a),0))}p.push(new THREE.Vector3(c+ww,y1,0),new THREE.Vector3(c+ww,y0,0));const t=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p,false,'catmullrom',.01),160,.07,10),fr);t.position.z=z+.5;G.add(t);for(const q of[[c,y0+2.7,.05,5.4],[c-ww/2,y0+1.9,.03,3.9],[c+ww/2,y0+1.9,.03,3.9]]){const b=new THREE.Mesh(new THREE.BoxGeometry(q[2],q[3],.05),fr);b.position.set(q[0],q[1],z+.12);G.add(b)}const b=new THREE.Mesh(new THREE.BoxGeometry(ww*2,.05,.05),fr);b.position.set(c,y1,z+.12);G.add(b);const sill=new THREE.Mesh(new THREE.BoxGeometry(ww*2+.5,.12,.4),fr);sill.position.set(c,y0-.05,z+.6);G.add(sill)}
 const im=await loader(art(o.city||'buenos-aires',{...DUSK,far:'#94697a',mid:'#65496a',near:'#35294a',acc2:'#7d3f4a',roof:'#a5524a',water:'#5a4870',sky:['#4a4a78','#f2a873'],...(o.pal||{})},{vb:o.vb||'0 60 1000 520',...(o.artO||{})}),2000,1040);const cityW=o.cw||13.5;const m=new THREE.Mesh(new THREE.PlaneGeometry(cityW,cityW*.52),new THREE.MeshBasicMaterial({map:im,color:new THREE.Color(1,1,1).multiplyScalar(o.cityI||.95)}));m.position.set(o.cx??-1.35,o.cy??1.35,z-1.6);m.userData.tag='city';G.add(m)
 for(const s of[-1,1]){const m2=m.clone();m2.position.x=m.position.x+s*cityW*.995;m2.scale.x=-1;m2.material=m.material.clone();m2.material.side=2;G.add(m2)}
 const wains=new THREE.Mesh(new THREE.BoxGeometry(28,2.2,.12),P({color:new THREE.Color(W).multiplyScalar(.55),roughness:.6}));wains.position.set(0,-2.95,z+.56);G.add(wains)
 const fl=new THREE.Mesh(new THREE.PlaneGeometry(40,40),P({color:o.floor||'#3b2620',roughness:.7}));fl.rotation.x=-Math.PI/2;fl.position.y=-4.2;fl.receiveShadow=true;fl.userData.tag='floor';G.add(fl)
 // brass lamps
 for(const X of o.lamps||[-2.6,2.6]){const l=new THREE.Mesh(new THREE.SphereGeometry(.62,40,20,0,Math.PI*2,0,Math.PI/2),P({color:'#c08f45',metalness:1,roughness:.28,side:2}));l.scale.y=.75;l.position.set(X,2.35,-3.4);const b=new THREE.Mesh(new THREE.SphereGeometry(.24,20,14),new THREE.MeshBasicMaterial({color:new THREE.Color(2.2,1.7,1.1)}));b.position.set(X,2.38,-3.4);const c=new THREE.Mesh(new THREE.CylinderGeometry(.015,.015,5),P({color:'#222'}));c.position.set(X,5.2,-3.4);G.add(l,b,c)}}
export const CAST_TURN={
 tomas:{right:'cross',left:'cross2',head:[.18,.1,0],face:{gaze:[.25,-.12],lid:.8,brow:.2}},
 lina:{right:'cheek',left:'cross2',head:[.12,.02,-.06],face:{gaze:[.35,-.05],lid:.95,brow:.1}},
 jax:{right:'chips',left:'cards',head:[.3,.06,.03],face:{gaze:[.3,-.05],lid:.9,smirk:.25,brow:.2}},
 mona:{right:'cards',left:'cross',head:[-.06,.03,0],face:{gaze:[-.06,.0],lid:.88,brow:.1}},
 bea:{right:'chin',left:'cross2',head:[-.14,.05,.05],face:{gaze:[-.1,.0],lid:.95,brow:.5}}}
export const CAST_END={
 tomas:{right:'cross',left:'cross2',head:[.1,.02,.05],face:{gaze:[.1,-.02],lid:.95,brow:1}},
 lina:{right:'rest',left:'cross',head:[-.05,.0,-.08],face:{gaze:[-.1,-.02],lid:1.05,brow:.9},over:{smile:.8}},
 jax:{right:'ear',left:'cross2',head:[-.05,.02,.08],face:{gaze:[.0,.0],lid:1.1,brow:1.2},over:{smile:.9}},
 mona:{right:'cheek',left:'cross2',head:[-.12,.22,-.12],face:{gaze:[-.1,-.3],lid:.6,brow:-.1,browIn:-.5},over:{smile:-.5}},
 bea:{right:'rest',left:'rest',head:[-.12,.0,.06],face:{gaze:[-.1,.0],lid:1,brow:1},over:{smile:1.1}}}
export const HAND={stacks:{you:3180,tomas:2130,lina:3730,jax:2070,mona:3645,bea:2080},end:{you:2080,tomas:2130,lina:3730,jax:2070,mona:2945,bea:2080},board:['Qh','9s','4c','7s'],river:'3s',pot:765,bet:400,win:2965}
export function seatPos(id){const[x,z]=ellipse(SEAT[id],1,.72*PS);return[x,z]}
export async function build(o={}){const S=new THREE.Scene(),end=o.end;const res=o.res||.9
 S.background=new THREE.Color('#0d0b0c');if(o.room!==false)await buildRoom(S,o);await buildTable(S,o)
 const cast=o.cast||(end?CAST_END:CAST_TURN);const aim=o.aim||[0,1.7]
 S.userData.people={}
 for(const id of Object.keys(SEAT)){if(o.empty||o.only&&!o.only.includes(id))continue;const g=buildPerson(id,{res,...cast[id]});const[x,z]=seatPos(id);g.position.set(x,TOP-TABLE_Y*PS-.0,z);g.scale.setScalar(PS);g.rotation.y=Math.atan2(aim[0]-x,aim[1]-z);S.add(g);S.userData.people[id]=g;await new Promise(r=>setTimeout(r))}
 const put=async(m,x,z,ry=0,y=.004,rx=-Math.PI/2)=>{const h=new THREE.Group();m.rotation.x=rx;h.add(m);h.position.set(x,TOP+y,z);h.rotation.y=ry;S.add(h);return h}
 if(o.empty){const m=await cardMesh('back',.42);for(let i=0;i<14;i++){const k=await cardMesh('back',.42);await put(k,0+rnd()*.01,.15,.2+rnd()*.03,.006+i*.013)}for(const[n,x,z]of[[1800,-.75,.1],[2600,.75,.15]]){const c=await chipPile(n);c.position.set(x,TOP+.003,z);S.add(c)}return S}
 const cards=end?[...HAND.board,HAND.river]:HAND.board;const cw=o.cw2||.56,bz=o.bz??.12;
 for(let i=0;i<cards.length;i++)await put(await cardMesh(cards[i],cw),(i-2)*(cw+.07),bz,0,.012+(o.tilt?cw*.7*Math.sin(o.tilt):0),-Math.PI/2+(o.tilt||0))
 const st=end?HAND.end:HAND.stacks
 for(const id of Object.keys(SEAT)){const t=SEAT[id];const[x,z]=ellipse(t,1,-.5),r=-t;const s=await chipPile(st[id]);const off=id==='bea'||id==='mona'?-1:1;const tx=Math.cos(t),tz=Math.sin(t);const k=id==='jax'?-.86:id==='lina'?-.62:id==='mona'?(end?1.0:.66):id==='tomas'?-.62:.62;s.position.set(x+tx*k*(1),TOP+.003,z+tz*k);s.rotation.y=r;S.add(s)
  if(id==='mona'||(id==='jax'&&!end)){const[cx,cz]=ellipse(t,1,end?-.74:-.62);for(const q of[0,1]){const k=await cardMesh(end?['9h','9d'][q]:'back',end?.44:.42);await put(k,cx+tx*(q-.5)*(end?.48:.2),cz+tz*(q-.5)*(end?.48:.2),end?-t*.55:r+(q-.5)*.16,.01+q*.012)}}}
 if(!end){const[bx,bz2]=ellipse(SEAT.mona,1,-1.12);const b=await chipBet(HAND.bet);b.position.set(bx-.12,TOP+.003,bz2+.02);b.position.x+=.05;S.add(b)
  const b2=b;const pot=await chipPile(HAND.pot);pot.position.set(-.05,TOP+.003,bz-.95);S.add(pot)}
 else{const w=await chipPile(HAND.win);w.position.set(o.winX??-1.15,TOP+.003,o.winZ??1.05);S.add(w)}
 const bt=new THREE.Mesh(new THREE.CylinderGeometry(.17,.17,.05,40),P({color:'#fbf7ee',roughness:.35,clearcoat:.6}));bt.position.set(o.btnX??(end?-1.95:-1.35),TOP+.028,o.btnZ??(end?.6:1.12));bt.castShadow=bt.receiveShadow=true;S.add(bt)
 const dt=await loader(`<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="#fbf7ee"/><circle cx="50" cy="50" r="43" fill="none" stroke="#8c1d2b" stroke-width="3"/><text x="50" y="69" text-anchor="middle" font-family="Inter Display" font-weight="800" font-size="54" fill="#1d1a18">D</text></svg>`,256,256);const dm=new THREE.Mesh(new THREE.CircleGeometry(.168,40),P({map:dt,roughness:.35}));dm.rotation.x=-Math.PI/2;dm.position.copy(bt.position);dm.position.y+=.0265;dm.receiveShadow=true;S.add(dm)
 if(o.heroCards){for(const q of[0,1]){const k=await cardMesh(['Ks','Qs'][q],o.heroW||.62);await put(k,(q-.5)*((o.heroW||.62)+.05)+(o.heroX||0),o.heroZ??1.35,0,.01)}}
 const hs=await chipPile(st.you);hs.position.set(o.hsX??1.35,TOP+.003,o.hsZ??1.05);S.add(hs)
 return S}
export const LIGHT={lights:[{pos:[-2.6,5.2,-1.6],size:.7,target:[-1,TOP,-.8],color:'#ffd9a8',i:92,angle:1.05,pen:.9},{pos:[2.6,5.2,-1.2],size:.7,target:[1,TOP,-.8],color:'#ffd9a8',i:92,angle:1.05,pen:.9},{pos:[0,2.4,7.5],size:1.2,vert:1,target:[0,-.6,-2],color:'#ffe3c4',i:120,angle:.7,pen:.9},{pos:[-3,3,-7],size:.8,target:[0,-.5,-1.5],color:'#ff9f70',i:90,angle:1,pen:.9,shadow:false},{pos:[4,3,-7],size:.8,target:[0,-.5,-1.5],color:'#8fb0ff',i:80,angle:1,pen:.9,shadow:false}],
 dome:{full:1,i:1.0,fn:v=>[.95+.1*v.x,.85,.85-.1*v.x]},env:{panels:[{w:4,h:4,pos:[0,8,0],color:'#ffe0b8',i:6},{w:9,h:4,pos:[0,1,-9],color:'#ff9f70',i:1.6},{w:3,h:5,pos:[-8,2,4],color:'#cfe0ff',i:2}],base:'#1a1412'},envI:.45,exposure:1.05,extent:6,center:[0,-1,-.8],shadow:2048,vignette:.45,bloom:.0}
