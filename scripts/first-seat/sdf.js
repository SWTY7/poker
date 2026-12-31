// Small signed-distance toolkit + surface-nets mesher. Everything on screen is modelled from these.
import * as THREE from 'three'
export const L=(x,y,z)=>Math.sqrt(x*x+y*y+z*z)
export const clamp=(x,a,b)=>x<a?a:x>b?b:x
export const mix=(a,b,t)=>a+(b-a)*t
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
export const ell=(x,y,z,cx,cy,cz,rx,ry,rz)=>{const X=(x-cx)/rx,Y=(y-cy)/ry,Z=(z-cz)/rz;const k0=L(X,Y,Z);if(k0<1e-4)return -Math.min(rx,ry,rz);const k1=L(X/rx,Y/ry,Z/rz);return k0*(k0-1)/k1}
export const sph=(x,y,z,cx,cy,cz,r)=>L(x-cx,y-cy,z-cz)-r
export const cap=(x,y,z,ax,ay,az,bx,by,bz,ra,rb=ra)=>{const dx=bx-ax,dy=by-ay,dz=bz-az,px=x-ax,py=y-ay,pz=z-az;const t=clamp((px*dx+py*dy+pz*dz)/(dx*dx+dy*dy+dz*dz),0,1);return L(px-dx*t,py-dy*t,pz-dz*t)-mix(ra,rb,t)}
export const box=(x,y,z,cx,cy,cz,hx,hy,hz,r)=>{const X=Math.abs(x-cx)-hx+r,Y=Math.abs(y-cy)-hy+r,Z=Math.abs(z-cz)-hz+r;return L(Math.max(X,0),Math.max(Y,0),Math.max(Z,0))+Math.min(Math.max(X,Y,Z),0)-r}
export const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25}
export const smax=(a,b,k)=>-smin(-a,-b,k)
const hash=(x,y,z)=>{let h=(x*374761393+y*668265263+z*2147483647)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
export const noise=(x,y,z)=>{const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);let u=x-X,v=y-Y,w=z-Z;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);
 const l=(a,b,t)=>a+(b-a)*t;return l(l(l(hash(X,Y,Z),hash(X+1,Y,Z),u),l(hash(X,Y+1,Z),hash(X+1,Y+1,Z),u),v),l(l(hash(X,Y,Z+1),hash(X+1,Y,Z+1),u),l(hash(X,Y+1,Z+1),hash(X+1,Y+1,Z+1),u),v),w)*2-1}
export function rot(yaw,pitch,roll){const m=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch,yaw,roll,'YXZ'));return m}
// mesh f over box lo..hi with cell h
export function mesh(f,lo,hi,h,col){
 const B=8,nb=[0,1,2].map(i=>Math.ceil((hi[i]-lo[i])/h/B)),n=nb.map(v=>v*B+1)
 const D=new Float32Array(n[0]*n[1]*n[2]).fill(1),ix=(i,j,k)=>i+n[0]*(j+n[1]*k)
 const act=new Uint8Array(nb[0]*nb[1]*nb[2]),R=h*B*.87*1.6
 for(let c=0;c<nb[2];c++)for(let b=0;b<nb[1];b++)for(let a=0;a<nb[0];a++){
  const d=f(lo[0]+(a+.5)*B*h,lo[1]+(b+.5)*B*h,lo[2]+(c+.5)*B*h)
  const on=Math.abs(d)<R;act[a+nb[0]*(b+nb[1]*c)]=on?1:0
  for(let k=0;k<=B;k++)for(let j=0;j<=B;j++)for(let i=0;i<=B;i++){const q=ix(a*B+i,b*B+j,c*B+k);if(on){if(D[q]===1||true)D[q]=NaN}else if(D[q]===D[q])D[q]=d}}
 for(let k=0;k<n[2];k++)for(let j=0;j<n[1];j++)for(let i=0;i<n[0];i++){const q=ix(i,j,k);if(D[q]!==D[q])D[q]=f(lo[0]+i*h,lo[1]+j*h,lo[2]+k*h)}
 const V=new Map(),pos=[],idx=[]
 const vert=(i,j,k)=>{const key=ix(i,j,k);let v=V.get(key);if(v!==undefined)return v
  let sx=0,sy=0,sz=0,c=0
  const e=(i0,j0,k0,i1,j1,k1)=>{const a=D[ix(i+i0,j+j0,k+k0)],b=D[ix(i+i1,j+j1,k+k1)];if((a<0)!==(b<0)){const t=a/(a-b);sx+=i0+(i1-i0)*t;sy+=j0+(j1-j0)*t;sz+=k0+(k1-k0)*t;c++}}
  for(let a=0;a<2;a++)for(let b=0;b<2;b++){e(0,a,b,1,a,b);e(a,0,b,a,1,b);e(a,b,0,a,b,1)}
  if(!c)c=1
  v=pos.length/3;pos.push(lo[0]+(i+sx/c)*h,lo[1]+(j+sy/c)*h,lo[2]+(k+sz/c)*h);V.set(key,v);return v}
 for(let k=1;k<n[2]-1;k++)for(let j=1;j<n[1]-1;j++)for(let i=1;i<n[0]-1;i++){
  const d=D[ix(i,j,k)]
  const q=(a,b,c,e,fl)=>fl?idx.push(a,c,b,a,e,c):idx.push(a,b,c,a,c,e)
  if((d<0)!==(D[ix(i+1,j,k)]<0))q(vert(i,j-1,k-1),vert(i,j,k-1),vert(i,j,k),vert(i,j-1,k),d>=0)
  if((d<0)!==(D[ix(i,j+1,k)]<0))q(vert(i-1,j,k-1),vert(i-1,j,k),vert(i,j,k),vert(i,j,k-1),d>=0)
  if((d<0)!==(D[ix(i,j,k+1)]<0))q(vert(i-1,j-1,k),vert(i,j-1,k),vert(i,j,k),vert(i-1,j,k),d>=0)}
 const P=new Float32Array(pos),N=new Float32Array(pos.length),C=col?new Float32Array(pos.length):null,e=h*.6
 for(let v=0;v<P.length;v+=3){let x=P[v],y=P[v+1],z=P[v+2]
  for(let it=0;it<2;it++){const d=f(x,y,z);let a=f(x+e,y,z)-f(x-e,y,z),b=f(x,y+e,z)-f(x,y-e,z),c=f(x,y,z+e)-f(x,y,z-e);const l=L(a,b,c)||1;a/=l;b/=l;c/=l;const s=clamp(d,-h*.5,h*.5);if(it===0){x-=a*s;y-=b*s;z-=c*s}else{N[v]=a;N[v+1]=b;N[v+2]=c}}
  P[v]=x;P[v+1]=y;P[v+2]=z;if(C){const c=col(x,y,z);C[v]=c[0];C[v+1]=c[1];C[v+2]=c[2]}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(N,3));if(C)g.setAttribute('color',new THREE.BufferAttribute(C,3));g.setIndex(idx);return g}
export const rgb=h=>{const c=new THREE.Color(h);return[c.r,c.g,c.b]}
export const mix3=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
