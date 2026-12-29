// Five invented players, sculpted from signed-distance shapes. 1 unit = one head height.
import * as THREE from 'three'
import {L,clamp,mix,smooth,ell,sph,cap,box,smin,smax,noise,rot,mesh,rgb,mix3} from './sdf.js'
const sabs=(x,k=.01)=>Math.sqrt(x*x+k*k)
export const CAST={
 tomas:{skin:"#dcab8c",lip:'#b06a58',eye:'#4d7f96',hair:'#b9b5ad',jaw:.29,chin:.115,nose:1.15,brow:.034,lid:.62,age:1,cloth:'#33475a',shirt:'#e9e3d6',style:'jacket',beard:1,glasses:'round',shoulders:.66,smile:.1},
 lina:{skin:'#eec3a4',lip:'#b8383f',eye:'#5b4028',hair:'#1c1517',jaw:.245,chin:.085,nose:.82,brow:.02,lid:.78,cloth:'#1f5f56',shirt:'#1f5f56',style:'turtle',shoulders:.52,smile:.25,fem:1},
 jax:{skin:"#b98363",lip:'#96594a',eye:'#3a2417',hair:'#20160f',jaw:.27,chin:.105,nose:1,brow:.032,lid:.55,cloth:'#c9862b',shirt:'#c9862b',style:'hoodie',beanie:'#27324a',stubble:1,shoulders:.66,smile:.5},
 mona:{skin:'#7a4a32',lip:'#8e2f3a',eye:'#2c1a10',hair:'#17100e',jaw:.255,chin:.09,nose:.95,brow:.022,lid:.74,cloth:'#a3222f',shirt:'#a3222f',style:'vneck',earrings:1,shoulders:.53,smile:.05,fem:1},
 bea:{skin:'#efc6ad',lip:'#c0575b',eye:'#5d7f5b',hair:'#e6e1da',jaw:.265,chin:.09,nose:.95,brow:.018,lid:.66,age:1,cloth:'#6a4b86',shirt:'#f3ead9',style:'cardigan',glasses:'cat',pearls:1,shoulders:.53,smile:.6,fem:1},
}
export const EY=.03,EX=.142,EZ=.262,ER=.092
function headSkin(c,m){const {jaw,chin,nose:n,smile}=c,open=c.lid*.7*(m.lid??1)
 return (x,y,z)=>{const X=sabs(x,.012),s=X
  let d=ell(x,y,z,0,.13,-.05,.355,.385,.42)
  d=smin(d,ell(x,y,z,0,-.14,.07,jaw,.33,.3),.14)
  d=smin(d,sph(x,y,z,0,-.4,.215,chin),.13)
  d=smin(d,sph(s,y,z,.175,-.1,.215,.115+.02*Math.max(smile,0)),.11)
  d=smin(d,cap(s,y,z,.05,.125,.325,.21,.13,.26,.036),.07)
  d=smax(d,-ell(s,y,z,EX,EY,.40,.1,.062,.085),.07)
  if(c.age)d+=.004*Math.sin((y-.2)*95)*smooth(.2,.27,y)*smooth(.4,.33,y)*smooth(.25,.1,s)*smooth(.1,.3,z)
  // lids
  const e=L(s-EX,y-EY,z-EZ),up=EY+ER*(.10+.56*open)-1.3*(s-EX)*(s-EX)*4,lo=EY-ER*(.36+.14*open)+1.2*(s-EX)*(s-EX)*4
  const slit=Math.max(y-up,lo-y)
  const lid=smax(e-(ER+.0135),-slit,.012)
  const cut=Math.max(e-(ER+.03),slit);if(z>EZ)d=smax(d,-cut,.014)
  if(z>.18)d=smin(d,Math.max(lid,EZ-.01-z),.02)
  // nose
  let N=cap(x,y,z,0,.08,.335,0,-.085,.425*Math.min(1.02,.96+.04*n),.026,.046*n)
  N=smin(N,sph(x,y,z,0,-.1,.425,.05*n),.03);N=smin(N,ell(s,y,z,.046*n,-.115,.385,.031*n,.027,.036),.03)
  N=smax(N,-ell(s,y,z,.026*n,-.143,.412,.013,.014,.02),.012)
  d=smin(d,N,.045)
  // mouth
  const my=-.262+smile*s*s*2.2+(m.smirk||0)*x*.25,mz=.348-s*s*1.9
  const w=.098+.022*smile
  d=smin(d,ell(x,y,z,0,-.262,.27,.135,.09,.1),.06)
  const up2=Math.max(cap(s,y,z,.0,my+.017,mz+.012,w,my+.002,mz-.012,.018,.008))
  const lo2=cap(s,y,z,.0,my-.024,mz+.012,w*.8,my-.007,mz-.008,.023,.008)
  d=smin(d,up2,.014);d=smin(d,lo2,.014)
  d=smax(d,-cap(s,y,z,0,my-.002,mz+.036,w+.012,my,mz+.004,.0065,.006),.012)
  // ears
  const ex=(x>0?1:-1);const E=ell(s*.96+z*.28,y-z*.1,z*.96-s*.28,.34,-.0,-.155,.035,.105,.072)
  let e2=smax(E,-ell(s*.96+z*.28,y,z*.96-s*.28,.372,.01,-.14,.022,.07,.043),.02);d=smin(d,e2,.03)
  return d}}
function skinColor(c,m){const base=rgb(c.skin),lip=rgb(c.lip),red=mix3(base,rgb('#c4422e'),.33),dark=mix3(base,rgb('#2a1712'),.5),st=mix3(base,rgb(c.beanie?'#2c211b':'#888'),.42)
 return(x,y,z)=>{const s=Math.abs(x);let k=base.slice()
  const bl=(cx,cy,cz,r)=>smooth(r,0,L(s-cx,y-cy,z-cz))
  k=mix3(k,red,.5*bl(.2,-.1,.3,.17)+.45*bl(0,-.1,.45,.1)+.35*bl(.38,0,-.05,.12))
  k=mix3(k,dark,.35*bl(EX,EY,.34,.12)*(c.fem?.8:1))
  if(c.fem&&y>EY+.0)k=mix3(k,dark,.55*smooth(.118,.095,L(s-EX,(y-EY)*1.0,z-EZ))*smooth(.05,.075,y-EY+.02))
  const my=-.262+c.smile*s*s*2.2,mz=.348-s*s*1.9
  const l=Math.min(cap(s,y,z,0,my+.016,mz+.014,.098,my,mz-.012,.021,.009),cap(s,y,z,0,my-.025,mz+.014,.08,my-.007,mz-.006,.026,.01))
  if(c.stubble){const j=smooth(-.12,-.24,y+.4*s*s-.2*smooth(.2,.33,s))*smooth(-.1,.12,z);k=mix3(k,st,j*.7)}
  const W=.108+.022*c.smile,t=clamp(s/W,0,1),dn=my-.052*Math.sqrt(1-t*t),tp=my+.038*(1-t*t)-.007*smooth(.02,0,s),inl=Math.min(y-dn,tp-y,(W-s)*.5)
  if(z>.2)k=mix3(k,lip,smooth(-.003,.006,inl)*(c.fem?.95:.6))
  if(z>.2&&s<W+.012)k=mix3(k,dark,.75*smooth(.011,.0,Math.abs(y-my+.002)))
  const g=1+.035*noise(x*22,y*22,z*22);return[k[0]*g,k[1]*g,k[2]*g]}}
// hair, per person: distance in head space
const strands=(a,b,amp)=>amp*(Math.sin(a*46+2.2*Math.sin(b*7))*.6+Math.sin(a*93+3*Math.sin(b*5+1))*.4)
const HAIR={
 tomas(x,y,z){const s=Math.abs(x);let d=ell(x,y,z,0,.15,-.07,.385,.405,.445);const hl=.31-.75*Math.max(0,s-.17)-.05*smooth(.1,0,s)
  d=smax(d,-(smooth(-.1,.15,z)*(y<hl?-(y-hl):-(y-hl))),.03);const cut=z>-.03?hl-y:(-.2-y);d=smax(d,cut*.8,.05)
  const side=smax(ell(s,y,z,.315,.06,-.03,.045,.17,.19),z-.1,.03);d=smin(d,smax(side,-.12-y,.03),.04)
  let q=ell(x,y,z,.03,.44,.1,.27,.1,.3);d=smin(d,q,.07);return d+strands(Math.atan2(x,y+.4)*1.6,z,.006)},
 lina(x,y,z){const s=Math.abs(x);let d=ell(x,y,z,0,.15,-.07,.41,.415,.45)
  const fall=smin(cap(s,y,z,.33,.12,-.06,.37,-.42,.0,.115,.1),cap(s,y,z,.2,0,-.3,.25,-.4,-.25,.2,.17),.1)
  d=smin(d,fall,.1);d=smax(d,-.53-y+.05*Math.sin(x*9),.03)
  // face opening
  const o=ell(x,y,z,0,-.16,.42,.265+.02*smooth(0,-.4,y),.42,.42);d=smax(d,-o,.03)
  const fr=smax(ell(x,y,z,.0,.23,.255,.27,.11,.13),-(y-.135-.16*(x+.1)*(x+.1)),.03);d=smin(d,fr,.05)
  return d+strands(Math.atan2(x,z+.05)*1.5+(z>.15&&y>.1?x*.6:0),y,.0045)},
 jax(x,y,z){const s=Math.abs(x);let d=ell(x,y,z,0,.13,-.08,.375,.39,.43);d=smax(d,(z>.05?.3:-.2)-y,.05);const sb=smax(ell(s,y,z,.335,-.02,.03,.03,.16,.055),y-.15,.02);return smin(d,sb,.02)+.003*noise(x*60,y*60,z*60)},
 mona(x,y,z){let d=ell(x,y,z,0,.23,-.14,.56,.5,.5);d=smin(d,ell(x,y,z,0,-.1,-.24,.52,.38,.36),.15)
  const o=ell(x,y,z,0,-.14,.42,.285,.46,.5);d=smax(d,-o,.05)
  const w=x*13,v=y*13,u=z*13;const c=noise(w+3*noise(v*.5,u*.5,3),v+3*noise(w*.5,u*.5,9),u);const r=Math.abs(noise(w*1.1,v*1.1,u*1.1+20))
  return d+.045*c-.05*r+.012*Math.sin(w*3.2+4*c)},
 bea(x,y,z){const s=Math.abs(x);let d=ell(x,y,z,0,.16,-.07,.39,.42,.455);const hl=.29-.5*Math.max(0,s-.12);const cut=z>0?hl-y+.0:(-.12-y);d=smax(d,cut*.85,.05)
  d=smin(d,smax(ell(s,y,z,.33,.03,.02,.05,.17,.12),-.1-y,.03),.05);d=smin(d,ell(x,y,z,0,.6,-.2,.19,.165,.19),.045)
  const a=y>.52?Math.atan2(x,z+.2)*1.2+(y-.6)*3:Math.atan2(x,.75-y)*2.2;return d+strands(a,z*.7+y*.4,.0065)},
}
// ---- hands. local: +x fingers, +y back of hand, z sideways
function hand(p,q,mir){// p: pose
 const F={rest:[.12,.28,.0],curl:[.55,1.25,.1],hold:[.35,.95,.06],flat:[.03,.08,0],fist:[1.35,1.75,.0]}[p]||[.12,.3,0]
 const zs=[-.135,-.047,.043,.128],ln=[.285,.325,.305,.235],r=.05,seg=[]
 zs.forEach((z0,i)=>{let a=F[0]*(1+.12*i),x=.33-(i===3?.03:0)-(i===0?.012:0),y=.0,z=z0,sp=(i-1.5)*.05;let l=ln[i];const st=[.44,.32,.24];let A=a
  st.forEach((k,j)=>{const nx=x+Math.cos(A)*l*k,ny=y-Math.sin(A)*l*k,nz=z+sp*l*k*2;seg.push([x,y,z,nx,ny,nz,r-(j*.0045)-(i===3?.006:0),r-(j+1)*.0045-(i===3?.006:0),i]);x=nx;y=ny;z=nz;A+=F[1]*(j?.55:.5)})})
 return(x,y,z)=>{let d=box(x,y,z,.18,-.005,0,.17,.055,.17,.052);d=smin(d,ell(x,y,z,.13,-.03,-.13,.13,.06,.07),.06);d=smin(d,cap(x,y,z,-.12,0,0,.05,0,0,.085,.1),.1)
  let f=1e9;for(const s of seg)f=Math.min(f,cap(x,y,z,...s));d=smin(d,f,.035)
  const t=p==='fist'?[.16,-.05,-.19,.3,-.12,-.13]:[.15,-.03,-.18,.33,-.06,-.27];d=smin(d,cap(x,y,z,.06,-.02,-.12,t[0],t[1],t[2],.06,.055),.05);d=smin(d,cap(x,y,z,...t,.053,.043),.02)
  d+=.0025*smooth(.06,.02,Math.abs(x-.33))*Math.sin(z*70);return d}}
function frame(from,dir,up){const X=new THREE.Vector3(...dir).normalize(),Y=new THREE.Vector3(...up);const Z=new THREE.Vector3().crossVectors(X,Y).normalize();Y.crossVectors(Z,X).normalize();return new THREE.Matrix4().makeBasis(X,Y,Z).setPosition(...from)}
// arms: per side {el:[..], wr:[..], dir:[..], up:[..], pose}
export const TABLE_Y=-1.62
const REST={el:[.86,-1.45,.28],wr:[.46,-1.5,.93],dir:[-.65,-.06,.75],up:[0,1,.05],pose:'rest'}
export const ARMS={rest:REST,
 cards:{el:[.86,-1.48,.3],wr:[.38,-1.45,1.0],dir:[-.8,-.18,.6],up:[.1,1,.25],pose:'hold'},
 chin:{el:[.5,-1.5,.88],wr:[.24,-.84,.5],dir:[-.3,.86,-.12],up:[.35,.05,1],pose:'curl'},
 cheek:{el:[.62,-1.5,.85],wr:[.42,-.72,.42],dir:[-.12,.95,-.12],up:[.75,.1,.65],pose:'curl'},
 ear:{el:[.78,-1.15,.62],wr:[.55,-.36,.34],dir:[-.42,.85,-.35],up:[.75,.3,.55],pose:'hold'},
 cross:{el:[.8,-1.5,.35],wr:[.1,-1.44,.82],dir:[-1,.0,.12],up:[0,1,.12],pose:'rest'},
 cross2:{el:[.8,-1.48,.35],wr:[.12,-1.36,.98],dir:[-1,-.06,-.05],up:[0,1,.2],pose:'rest'},
 chips:{el:[.88,-1.4,.35],wr:[.52,-1.34,1.05],dir:[-.45,-.42,.8],up:[0,.9,.45],pose:'curl'},
}
function body(c,A,B){const sh=c.shoulders
 const arm=(x,y,z,a,sg,g)=>{const X=x*sg;const u=cap(X,y,z,sh+.02,-1.0,-.1,a.el[0],a.el[1],a.el[2],.2,.155),f=cap(X,y,z,a.el[0],a.el[1],a.el[2],a.wr[0]-a.dir[0]*.05,a.wr[1]-a.dir[1]*.05,a.wr[2]-a.dir[2]*.05,.155,.118);return smin(u,f,.06)}
 return(x,y,z)=>{const s=sabs(x,.03);let d=cap(s,y,z,.0,-.93,-.12,sh,-1.02,-.12,.2,.2);d=smin(d,ell(x,y,z,0,-1.35,-.08,sh+.06,.72,.34),.18)
  if(c.fem)d=smin(d,ell(s,y,z,.2,-1.36,.18,.2,.21,.16),.13)
  d=smin(d,cap(x,y,z,0,-.6,-.1,0,-.95,-.12,.13,.24),.16)
  d=smin(d,arm(x,y,z,A,1),.07);d=smin(d,arm(x,y,z,B,-1),.07)
  const fold=.012*Math.sin(y*17+x*6+5*noise(x*2.2,y*2.2,z*2.2))*smooth(.2,.5,s)+.016*noise(x*4.5,y*7,z*4.5);return d+fold*.9}}
const M=(o)=>new THREE.MeshPhysicalMaterial({roughness:.55,...o})
export function buildPerson(id,o={}){
 const c={...CAST[id],...(o.over||{})},res=o.res||1,m=o.face||{},A={...ARMS[o.right||'rest']},B={...ARMS[o.left||'rest']}
 const G=new THREE.Group(),H=new THREE.Group();G.add(H)
 const hd=o.head||[0,0,0];const pivot=new THREE.Vector3(0,-.42,-.1);const R=rot(hd[0],hd[1],hd[2]);const HM=new THREE.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z)).multiply(new THREE.Matrix4().makeTranslation(0,-.13,.05))
 H.matrixAutoUpdate=false;H.matrix.copy(HM);const I=HM.clone().invert().elements
 const skinMat=M({vertexColors:true,roughness:.52,sheen:.35,sheenRoughness:.5,sheenColor:new THREE.Color(c.skin).lerp(new THREE.Color('#ff6a4a'),.35),clearcoat:.12,clearcoatRoughness:.45})
 const add=(g,mat,par=G,tag)=>{const k=new THREE.Mesh(g,mat);k.castShadow=k.receiveShadow=true;k.userData.tag=tag;par.add(k);return k}
 // skin: head + neck, meshed in head space
 const hs=headSkin(c,m),F=HM.elements
 const neck=(x,y,z)=>{const X=F[0]*x+F[4]*y+F[8]*z+F[12],Y=F[1]*x+F[5]*y+F[9]*z+F[13],Z=F[2]*x+F[6]*y+F[10]*z+F[14];const r=c.fem?.135:.17;let d=cap(X,Y,Z,0,-.35,-.06,0,-.86,-.12,r,r+.02);d=smin(d,cap(X,Y,Z,0,-.9,-.1,0,-1.1,-.0,.24,.2),.16);d=smin(d,cap(sabs(X,.02),Y,Z,.13,-.45,-.1,.035,-.86,.05,.03),.06);d=smin(d,ell(X,Y,Z,0,-1.0,-.06,.36,.13,c.fem?.17:.15),.1);return d}
 add(mesh((x,y,z)=>smin(hs(x,y,z),neck(x,y,z),.06),[-.62,-1.3,-.6],[.62,.6,.62],.0085/res,skinColor(c,m)),skinMat,H,'skin')
 // eyes
 const g=m.gaze||[0,0]
 for(const sg of[-1,1]){const e=new THREE.Group();e.position.set(sg*EX,EY,EZ);e.rotation.set(-g[1],g[0],0,'YXZ')
  const cv=document.createElement('canvas');cv.width=512;cv.height=256;const x=cv.getContext('2d');x.fillStyle='#efe9e2';x.fillRect(0,0,512,256);const ir=new THREE.Color(c.eye)
  // sphere u=.25 faces +z after rotation; draw around v=.5
  const cx=256,cy=128,r=41;x.save();x.translate(cx,cy);let gr=x.createRadialGradient(0,0,4,0,0,r);gr.addColorStop(0,'#'+ir.clone().offsetHSL(0,.05,.16).getHexString());gr.addColorStop(.75,'#'+ir.getHexString());gr.addColorStop(1,'#120c0a');x.fillStyle=gr;x.beginPath();x.arc(0,0,r,0,7);x.fill();x.fillStyle='#070505';x.beginPath();x.arc(0,0,19.5,0,7);x.fill();x.restore()
  const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8
  const sp=new THREE.SphereGeometry(ER,48,32);const em=add(sp,M({map:t,roughness:.12,clearcoat:1,clearcoatRoughness:.03}),e,'eye');em.rotation.y=-Math.PI/2;H.add(e)
  const gl=new THREE.Mesh(new THREE.SphereGeometry(.0105,12,12),new THREE.MeshBasicMaterial({color:'#fff'}));gl.position.set(-.024,.03,ER-.001);gl.userData.tag='glint';e.add(gl)
  // brow
  const br=(m.brow||0),bi=(m.browIn||0);const hc=rgb(c.age?'#a9a49c':c.hair);const bf=(X,Y,Z)=>{const s=X*sg;const t=clamp((s-.055)/.18,0,1);const y0=.142+br*.03+(1-t)*bi*.05+.03*Math.sin(t*2.6),z0=.366-.36*Math.pow(s,1.9)-.02;const w=c.brow*(1-.65*t*t)+.004;return ell(s,Y,Z,clamp(s,.055,.235),y0,z0,.02,w,.026)*.8+.0012*Math.sin(X*260+Y*120)}
  add(mesh(bf,sg>0?[.02,.04,.18]:[-.28,.04,.18],sg>0?[.28,.26,.44]:[-.02,.26,.44],.0065/res),M({color:c.age?'#a9a49c':c.hair,roughness:.8}),H,'hair')}
 // hair
 const hf=HAIR[id];const hm=M({color:c.hair,roughness:id==='mona'?.75:.42,sheen:.5,sheenRoughness:.4,sheenColor:new THREE.Color(c.hair).lerp(new THREE.Color('#c9a07a'),.35)})
 add(mesh(hf,[-.72,-.72,-.8],[.72,.88,.5],(id==='mona'?.011:.009)/res),hm,H,'hair')
 if(c.beard){const bf=(x,y,z)=>{const s=Math.abs(x);let d=hs(x,y,z)-.028-.018*smooth(-.3,-.5,y);const top=-.135-.0*s+.42*smooth(.17,.33,s);d=smax(d,y-top,.03);const mo=ell(x,y,z,0,-.272,.4,.075+.02*c.smile,.026,.09);d=smax(d,-mo,.02);d=smax(d,-(ell(x,y,z,0,-.06,.4,.2,.13,.16)),.03);d=smax(d,-.12-z,.03);d=smax(d,-.6-y,.05);return d+strands(x*1.3+.1*Math.sin(y*20),y,.0045)};add(mesh(bf,[-.44,-.66,-.2],[.44,.4,.54],.009/res),hm,H,'hair')}
 if(c.beanie){const kf=(x,y,z)=>{const a=Math.atan2(x,z+.08);let d=ell(x,y,z,0,.17,-.08,.405,.44,.46)+.005*Math.sin(a*62);const e=y-(.2+.10*(-z-.0)*.9);d=smax(d,-e,.02);const cu=Math.abs(e-.075)-.075;const cf=smax(ell(x,y,z,0,.17,-.08,.435,.47,.492)+.006*Math.sin(a*62),cu,.03);return smin(d,cf,.012)};add(mesh(kf,[-.5,-.05,-.62],[.5,.7,.5],.0085/res),M({color:c.beanie,roughness:.95,sheen:1,sheenColor:new THREE.Color('#6d7fa8'),sheenRoughness:.6}),H,'cloth')}
 if(c.glasses){const gm=M({color:c.glasses==='cat'?'#a3203a':'#2b2320',roughness:.25,clearcoat:1,metalness:.0});const rm=c.glasses==='round'?M({color:'#c59a4e',metalness:1,roughness:.25}):gm
  for(const sg of[-1,1]){const pts=[];for(let i=0;i<40;i++){const a=i/40*Math.PI*2;let rx=.112,ry=.1;let X=Math.cos(a)*rx,Y=Math.sin(a)*ry;if(c.glasses==='cat'){rx=.118;ry=.082;X=Math.cos(a)*rx;Y=Math.sin(a)*ry+(X>0.02?.6*(X-.02):0)*(Math.sin(a)>0?.75:.1)}pts.push(new THREE.Vector3(sg*(EX+.004+X),EY-.012+Y,.405-.35*Math.abs(X+.06)*Math.abs(X+.06)-.02*(X+.1)))}
   add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,true),80,c.glasses==='cat'?.0125:.0075,10,true),rm,H,'glasses')
   const t=new THREE.CatmullRomCurve3([new THREE.Vector3(sg*(EX+.116),EY+.02,.38),new THREE.Vector3(sg*.375,EY+.035,.2),new THREE.Vector3(sg*.4,EY+.03,-.02),new THREE.Vector3(sg*.38,EY-.05,-.12)]);add(new THREE.TubeGeometry(t,30,.009,8),rm,H,'glasses')}
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-.035,EY+.01,.402),new THREE.Vector3(0,EY+.03,.425),new THREE.Vector3(.035,EY+.01,.402)]),12,.009,8),rm,H,'glasses')}
 const gold=M({color:'#e0a94a',metalness:1,roughness:.18})
 if(c.earrings)for(const sg of[-1,1]){const t=add(new THREE.TorusGeometry(.085,.0125,14,48),gold,H,'gold');t.position.set(sg*.362,-.2,.045);t.rotation.y=sg*.9}
 // clothes
 const bd=body(c,A,B),cut=(x,y,z)=>c.style==='vneck'?ell(x,y,z,0,-.86,.2,.16+.0*y,.36,.32):c.style==='turtle'?1:ell(x,y,z,0,-.72,.05,.245,.2,.3)
 const lo=[-1.25,-2.0,-.6],hi=[1.25,-.3,1.35],h=.015/res
 const cm=(col,o={})=>M({color:col,roughness:.9,sheen:.7,sheenRoughness:.55,sheenColor:new THREE.Color(col).lerp(new THREE.Color('#fff'),.35),...o})
 if(c.style==='turtle'){add(mesh((x,y,z)=>{let d=bd(x,y,z);const a=Math.atan2(x,z+.1);d=smin(d,smax(cap(x,y,z,0,-.5,-.085,0,-.9,-.11,.17,.205)+.004*Math.sin(a*44),y+.56,.05),.04);return smax(d,-cap(x,y,z,0,-.4,-.07,0,-.6,-.09,.125),.02)},lo,hi,h),cm(c.cloth),G,'cloth')
  const p=add(new THREE.TorusGeometry(.2,.006,8,60),gold,G,'gold');p.scale.set(1.12,1.55,1);p.position.set(0,-.99,.09);p.rotation.x=-.32}
 else if(c.style==='hoodie'){add(mesh((x,y,z)=>{let d=smax(bd(x,y,z)-.015,-ell(x,y,z,0,-.7,.06,.2,.24,.28),.03);const s=Math.abs(x);const hood=smin(cap(s,y,z,.23,-.74,.02,.09,-.99,.2,.085,.07),cap(s,y,z,.0,-.68,-.34,.24,-.72,-.02,.13,.095),.08);d=smin(d,hood,.03);return d},lo,hi,h),cm(c.cloth),G,'cloth')
  for(const sg of[-1,1])add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sg*.09,-.98,.27),new THREE.Vector3(sg*.1,-1.12,.31),new THREE.Vector3(sg*.085,-1.34,.31+sg*.01)]),20,.0125,8),cm('#f0e6d2'),G,'cloth')
  add(mesh((x,y,z)=>smax(bd(x,y,z)+.02,-ell(x,y,z,0,-.7,.06,.17,.16,.28),.02),[-.4,-1.3,-.4],[.4,-.5,.4],h),cm('#ece6da'),G,'cloth')}
 else if(c.style==='vneck'){add(mesh((x,y,z)=>smax(bd(x,y,z),-Math.min(cut(x,y,z),ell(x,y,z,0,-.68,.02,.27,.22,.3)),.02),lo,hi,h),cm(c.cloth,{roughness:.55,sheen:1}),G,'cloth')
  const p=add(new THREE.TorusGeometry(.19,.007,8,60),gold,G,'gold');p.scale.set(1,1.25,1);p.position.set(0,-.9,.09);p.rotation.x=-.45}
 else{// shirt under open jacket / cardigan
  add(mesh((x,y,z)=>{let d=smax(bd(x,y,z)+.004,-ell(x,y,z,0,-.7,-.05,.2,.24,.26),.02);const s=Math.abs(x);{const r=L(x,(z+.09)*.95,0)-(.232+.10*(-.72-y)),open=s*.75-(-.78-y)*-.55-.012;let co=smax(Math.abs(r)-.011,Math.max(y+.72-.12*Math.max(0,-z),-1.0-y),.008);co=smax(co,z>0?-(s-.02-.42*Math.max(0,y+.93)):-1,.008);d=smin(d,co,.012);const pl=smax(Math.abs(s)-.028,bd(x,y,z)-.006,.004);if(z>0&&y<-.94)d=smin(d,pl,.004);d=Math.min(d,1)}return d},[-.7,-2,-.5],[.7,-.5,.6],h),cm(c.shirt),G,'cloth')
  const V=(x,y,z)=>{const s=Math.abs(x);return(s-(.12+.0+.26*smooth(-1.65,-.75,y)))*.9}
  add(mesh((x,y,z)=>{let d=bd(x,y,z)-.018;const v=V(x,y,z);if(z>-.02)d=smax(d,-v,.02);d=smax(d,-ell(x,y,z,0,-.68,-.05,.225,.24,.235),.02);const lap=smax(bd(x,y,z)-.045,Math.abs(v-.055-.04*smooth(-1.6,-1.0,y))-.05-.035*smooth(-1.6,-1,y),.012);if(z>0)d=smin(d,smax(lap,y+.8,.03),.006);return d},lo,hi,h),cm(c.cloth,c.style==='cardigan'?{roughness:1}:{}),G,'cloth')}
 if(c.pearls){for(let i=0;i<34;i++){const a=i/34*Math.PI*2;const p=add(new THREE.SphereGeometry(.024,16,12),M({color:'#fbf3e8',roughness:.2,clearcoat:1,sheen:1,sheenColor:new THREE.Color('#ffd9e0')}),G,'pearl');p.position.set(Math.sin(a)*.245,-.86-.12*Math.cos(a),-.05+.335*Math.cos(a))}}
 // hands
 for(const[a,sg]of[[A,1],[B,-1]]){const hsdf=hand(a.pose);const f=frame([a.wr[0]*sg,a.wr[1],a.wr[2]],[a.dir[0]*sg,a.dir[1],a.dir[2]],[a.up[0]*sg,a.up[1],a.up[2]]);const base=rgb(c.skin),red=mix3(base,rgb('#c4422e'),.25)
  // thumb is at z<0: for the right-side arm (sg=1) thumb must point to body centre
  const fl=sg>0?-1:1;const k=add(mesh((x,y,z)=>hsdf(x,y,z*fl),[-.24,-.4,-.4],[.8,.2,.4],.0085/res,(x,y,z)=>mix3(base,red,smooth(.4,.7,x))),skinMat,G,'skin');k.applyMatrix4(f);k.scale.multiplyScalar(c.fem?.86:.95)}
 return G}
