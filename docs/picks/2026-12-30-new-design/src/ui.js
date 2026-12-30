// Shared helpers for the mock-up pages. Every page takes ?s=tour|fp|top|end|ph
export const S=new URLSearchParams(location.search).get('s')||'fp'
export const PH=S==='ph'
export const $=(q,r=document)=>r.querySelector(q)
export const fmt=n=>n.toLocaleString('en-US')
document.documentElement.dataset.s=S
// The one hand every direction shows.
export const G={
  board:['Qh','9s','4c','7s'],river:'3s',you:['Ks','Qs'],mona:['9h','9d'],pot:1165,call:400,min:800,raise:1200,max:3180,win:2965,
  seats:[['you','You',3180,5045],['tomas','Tomas',2130,2130],['lina','Lina',3730,3730],['jax','Jax',2070,2070],['mona','Mona',3645,2945],['bea','Bea',2080,2080]]}
export function show(html){document.body.innerHTML=html;ready()}
export async function ready(){await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(e=>console.error('img '+i.src))))
  await Promise.all([...document.fonts].map(f=>f.status==='error'&&console.error('font '+f.family)));requestAnimationFrame(()=>setTimeout(()=>document.title='done',80))}
export const eye='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
export const over='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="12" rx="6.500" ry="4.500"/><path d="M12 2.500v1M12 20.500v1M4.300 5.500l.8.700M19.700 5.500l-.8.700M4.300 18.500l.8-.7M19.700 18.500l-.8-.7"/></svg>'
export const lock='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/></svg>'
export const chev='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>'
export const cup='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 5.500H4c0 3 1.200 4.500 3.300 4.700M17 5.500h3c0 3-1.200 4.500-3.300 4.700M12 14v3.500M8.500 20h7"/></svg>'
// Round (or any shape) crop of a drawn character's head. z = how much of the picture the crop shows.
const HEAD={mona:[505,322],mona_ear:[515,322],mona_lost:[525,335],bea:[495,300],jax:[495,340],jax_end:[490,340],lina:[508,352],tomas:[500,330]}
export function face(id,px,bg,o={}){const[x,y]=HEAD[id],z=(o.z||560),k=px/z;return`<span class="face ${o.cls||''}" style="width:${px}px;height:${px}px;background:url(img/p_${id}.webp) ${(-(x-z/2)*k).toFixed(1)}px ${(-(y-z/2+(o.dy||0))*k).toFixed(1)}px/${(1000*k).toFixed(1)}px auto no-repeat ${bg||'#ddd'};${o.css||''}"></span>`}
