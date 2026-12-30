// The nine tour cities as flat, layered shapes on a 1000 x 640 sheet, ground line at y 520.
// Drawn for the picked mock-up (docs/picks/2026-12-30-new-design/src/cities.js), one green for each layer.
export interface Palette {
  sky: readonly [string, string]
  sun: string
  far: string
  mid: string
  near: string
  acc: string
  acc2: string
  hi: string
  light: string
  water: string
  roof: string
  sh: string
}

export const DAY: Palette = {
  sky: ['#e4efe8', '#cfe3d6'],
  sun: '#fbfbfa',
  far: '#b5d3c1',
  mid: '#7fb397',
  near: '#0b5a38',
  acc: '#0b7a4b',
  acc2: '#0b7a4b',
  hi: '#f2f7f3',
  light: '#e4efe8',
  water: '#5f9f7d',
  roof: '#2f8a5f',
  sh: '#9cc4ad',
}
export const NIGHT: Palette = {
  sky: ['#18231e', '#22382d'],
  sun: '#cfe3d6',
  far: '#294a3a',
  mid: '#34694f',
  near: '#0c1f16',
  acc: '#3a9a6d',
  acc2: '#2c7d57',
  hi: '#a9cdb8',
  light: '#d9e8c4',
  water: '#1d3a2d',
  roof: '#41805f',
  sh: '#6f9c85',
}

let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647}
const poly=(p:string,f:string,x='')=>`<path d="${p}" fill="${f}" ${x}/>`
const win=(x:number,y:number,w:number,h:number,p:Palette,dx=11,dy=14,pr=.45,s=[4,6])=>{let o='';for(let j=y+8;j<y+h-8;j+=dy)for(let i=x+6;i<x+w-6;i+=dx)if(rnd()<pr)o+=`<rect x="${i.toFixed(1)}" y="${j.toFixed(1)}" width="${s[0]}" height="${s[1]}"/>`;return`<g fill="${p.light}" opacity=".9">${o}</g>`}
const blocks=(x0:number,x1:number,b:number,lo:number,hi:number,f:string,p:Palette,pr=.35)=>{let x=x0,o='';while(x<x1){const w=26+rnd()*38,h=lo+rnd()*(hi-lo);o+=poly(`M${x} ${b}V${b-h}H${x+w}V${b}Z`,f)+(pr?win(x,b-h,w,h,p,11,15,pr):'');x+=w-(rnd()<.3?0:1)}return o}
const palm=(x:number,y:number,h:number,f:string)=>{let o=`<path d="M${x} ${y}Q${x+h*.06} ${y-h*.5} ${x+h*.02} ${y-h}" stroke="${f}" stroke-width="${h*.045}" fill="none"/>`;for(const a of[-165,-135,-100,-70,-40,-12,15]){const r=a*Math.PI/180,L=h*.42;const ex=x+Math.cos(r)*L,ey=y-h+Math.sin(r)*L*.75+h*.12;o+=`<path d="M${x+h*.02} ${y-h}Q${x+Math.cos(r)*L*.6} ${y-h+Math.sin(r)*L*.9} ${ex} ${ey}Q${x+Math.cos(r)*L*.45} ${y-h+Math.sin(r)*L*.5} ${x+h*.02} ${y-h}Z" fill="${f}"/>`}return o}
const waves=(y:number,f:string,n=26)=>{let o='';for(let i=0;i<n;i++){const X=rnd()*1000,Y=y+8+rnd()*(640-y-14),w=20+rnd()*90;o+=`<rect x="${X}" y="${Y}" width="${w}" height="2.500" rx="1.200"/>`}return`<g fill="${f}" opacity=".5">${o}</g>`}
const gable=(x:number,b:number,w:number,h:number,r:number,wall:string,roof:string,p:Palette)=>poly(`M${x} ${b}V${b-h}H${x+w}V${b}Z`,wall)+poly(`M${x-4} ${b-h}L${x+w/2} ${b-h-r}L${x+w+4} ${b-h}Z`,roof)+win(x,b-h,w,h,p,15,20,.55,[6,9])
const ART:Record<string,(p:Palette)=>string>={
 lisbon:p=>{let o=poly('M0 520V400Q150 300 330 350T640 330T1000 380V520Z',p.far);
  // castle on the hill
  o+=poly('M150 335V282h14v-10h10v10h10v-10h10v10h26v-26h10v-10h9v10h9v-10h9v10h10v26h30v-10h10v10h10v-10h10v10h10v60Z',p.far);
  // suspension bridge
  o+=`<g stroke="${p.acc}" fill="none" stroke-width="5"><path d="M560 470H1000"/><path d="M660 520V300M680 520V300M660 330H680M660 370H680M660 420H680M880 520V300M900 520V300M880 330H900M880 370H900M880 420H900"/><path d="M560 460Q620 440 670 302Q780 560 890 302Q950 430 1000 455" stroke-width="3.500"/>${Array.from({length:19},(_,i)=>{const t=i/18,x=690+t*180,u=(x-670)/220,y=302*(1-u)*(1-u)+2*560*u*(1-u)+302*u*u;return`<path d="M${x} ${y}V470" stroke-width="1.500"/>`}).join('')}</g>`;
  for(const[x,b,w,h]of[[20,470,54,60],[80,455,46,70],[132,470,60,58],[200,450,50,66],[256,465,58,80],[320,455,48,60],[374,470,60,74],[440,470,50,54]])o+=gable(x,b+40,w,h+30,20,p.mid,p.roof,p);
  // tram
  o+=poly('M0 520H1000V640H0Z',p.near);o+=`<g transform="translate(400 470)"><rect x="0" y="8" width="150" height="56" rx="8" fill="${p.acc2}"/><rect x="6" y="0" width="138" height="12" rx="6" fill="${p.hi}"/>${[14,44,74,104].map(x=>`<rect x="${x}" y="18" width="24" height="20" rx="3" fill="${p.light}"/>`).join('')}<rect x="0" y="44" width="150" height="5" fill="${p.hi}"/><circle cx="36" cy="66" r="8" fill="${p.near}"/><circle cx="114" cy="66" r="8" fill="${p.near}"/><path d="M75 0L96-26" stroke="${p.hi}" stroke-width="3"/></g><path d="M0 443H480" stroke="${p.hi}" stroke-width="1" opacity=".4"/>`;return o},
 prague:p=>{const spire=(x:number,b:number,w:number,h:number,s:number,f:string)=>poly(`M${x} ${b}V${b-h}H${x+w}V${b}Z`,f)+poly(`M${x-3} ${b-h}L${x+w/2} ${b-h-s}L${x+w+3} ${b-h}Z`,f)+`<circle cx="${x+w/2}" cy="${b-h-s}" r="3.500" fill="${p.acc}"/>`+[-.5,w-.5].map(k=>poly(`M${x+k-4} ${b-h}l4-${s*.35} 4 ${s*.35}Z`,f)).join('');
  let o=poly('M0 520V430Q200 330 420 360T800 400L1000 420V520Z',p.far);
  o+=poly('M210 372V322H560V372Z',p.far)+spire(330,330,30,60,110,p.far)+spire(372,330,30,60,110,p.far)+spire(436,330,26,80,90,p.far)+win(215,322,330,46,p,16,20,.6,[6,9]);
  for(const[x,b,w,h]of[[600,500,60,70],[664,500,52,90],[720,500,64,66],[850,500,56,84],[910,500,70,70],[20,500,60,60],[84,500,54,80]])o+=gable(x,b+20,w,h,34,p.mid,p.roof,p);
  o+=spire(786,520,54,150,120,p.mid)+win(786,370,54,120,p,16,24,.6,[7,12]);
  o+=poly('M0 520H1000V640H0Z',p.water)+waves(560,p.hi);
  let br='M0 500H1000V560';for(let i=6;i>=0;i--){const x=i*150+20;br+=`H${x+130}Q${x+65} 480 ${x} 560`}br+='H0Z';o+=poly(br,p.near)+spire(120,500,58,110,80,p.near)+win(120,390,58,90,p,18,26,.8,[8,14]);
  for(const x of[260,400,540,680,820,960])o+=`<path d="M${x} 500v-22" stroke="${p.near}" stroke-width="10"/><circle cx="${x}" cy="471" r="6" fill="${p.near}"/><circle cx="${x+70}" cy="478" r="5" fill="${p.light||p.acc}"/><path d="M${x+70} 480V500" stroke="${p.near}" stroke-width="3"/>`;return o},
 'cape-town':p=>{let o=poly('M0 520V420L70 380 150 300 190 210 214 176H640L668 196 700 260 740 330 800 380 840 330 872 290 905 330 1000 420V520Z',p.far);
  o+=`<g stroke="${p.mid}" stroke-width="5" opacity=".55" fill="none">${Array.from({length:17},(_,i)=>`<path d="M${226+i*25} ${184+(i%3)*8}L${216+i*27+(i%4)*6} ${270+(i*13%40)}"/>`).join('')}</g>`;
  o+=`<path d="M200 178Q240 150 300 164T420 158T540 160T650 178Q690 190 676 214 640 190 600 196T480 188T360 196T240 194Q200 214 194 196Z" fill="${p.hi}" opacity=".9"/>`;
  o+=poly('M0 520V450Q180 400 380 430T720 420T1000 440V520Z',p.mid)+blocks(180,430,500,26,90,p.near,p,.4)+blocks(560,860,500,24,80,p.near,p,.4);
  o+=`<path d="M430 500Q440 450 500 446T572 500Z" fill="${p.hi}"/><path d="M440 478Q500 456 562 478" stroke="${p.acc}" stroke-width="4" fill="none"/>`;
  o+=poly('M0 498H1000V640H0Z',p.water)+waves(510,p.hi);for(const[x,s]of[[250,1],[700,1.3],[830,.8]])o+=`<g transform="translate(${x} 560) scale(${s})"><path d="M0 0H60L50 14H10Z" fill="${p.acc}"/><path d="M28-4V-66L4-4ZM33-4V-54L56-4Z" fill="${p.hi}"/></g>`;return o},
 'buenos-aires':p=>{let o=blocks(0,1000,520,90,190,p.far,p,.3);
  o+=blocks(0,330,520,110,200,p.mid,p,.45)+blocks(690,1000,520,110,210,p.mid,p,.45);
  // domed corner building
  const dome=(x:number,s:number)=>`<g transform="translate(${x} 520) scale(${s})">${poly('M-70 0V-190H70V0Z',p.near)}${win(-70,-186,140,180,p,22,30,.75,[10,16])}${poly('M-78-190H78V-200H-78Z',p.hi)}${poly('M-44-200V-226H44V-200Z',p.near)}${poly('M-46-226C-46-282-14-296 0-304 14-296 46-282 46-226Z',p.roof)}${poly('M-9-300V-322H9V-300Z',p.near)}${poly('M-9-322L0-352 9-322Z',p.roof)}</g>`;
  o+=dome(250,1)+dome(780,1.12);
  // obelisk
  o+=poly('M474 520L484 156 500 116 516 156 526 520Z',p.hi)+poly('M500 116L516 156 526 520H500Z',p.sh,'opacity=".45"')+`<rect x="494" y="170" width="12" height="16" rx="2" fill="${p.near}"/>`;
  o+=poly('M0 520H1000V640H0Z',p.near)+poly('M440 640L486 520H514L560 640Z',p.mid);
  for(const x of[60,150,360,410,590,640,880,950])o+=`<path d="M${x} 522v-26" stroke="${p.near}" stroke-width="6"/><ellipse cx="${x}" cy="476" rx="30" ry="25" fill="${p.acc2}"/><circle cx="${x-13}" cy="486" r="13" fill="${p.acc2}"/><circle cx="${x+15}" cy="484" r="14" fill="${p.acc2}"/>`;
  for(let i=0;i<9;i++){o+=`<g fill="${p.light}"><circle cx="${452-i*52}" cy="${560+i*9}" r="${3+i*.5}"/><circle cx="${548+i*52}" cy="${560+i*9}" r="${3+i*.5}"/></g>`}return o},
 macau:p=>{let o=poly('M0 520V440Q300 380 560 430T1000 410V520Z',p.far)+blocks(20,980,520,80,210,p.far,p,.3);
  // lotus tower, ring tower, needle
  o+=`<g transform="translate(330 520)">${poly('M-34 0L-24-190H24L34 0Z',p.mid)}${win(-24,-186,48,180,p,12,15,.7)}${[-64,-34,0,34,64].map(a=>`<path d="M0-170C${-26}-230 -16-290 0-330 16-290 26-230 0-170Z" fill="${p.acc}" transform="rotate(${a*.7} 0 -180)" opacity="${a?.86:1}"/>`).join('')}</g>`;
  o+=`<g transform="translate(720 520)">${poly('M-6 0L-4-300 0-390 4-300 6 0Z',p.hi)}${poly('M-34-258Q0-300 34-258L24-240H-24Z',p.acc)}${poly('M-10 0L-5-250H5L10 0Z',p.hi)}<rect x="-30" y="-256" width="60" height="6" fill="${p.light}"/></g>`;
  o+=blocks(60,280,520,90,190,p.mid,p,.6)+blocks(420,660,520,90,170,p.mid,p,.6)+blocks(790,980,520,110,200,p.mid,p,.6);
  o+=poly('M0 520H1000V640H0Z',p.water)+waves(520,p.light,40);for(const x of[120,250,380,510,640,770,900])o+=`<g transform="translate(${x} 0)"><path d="M0 0V54" stroke="${p.near}" stroke-width="2"/><ellipse cx="0" cy="76" rx="26" ry="22" fill="${p.acc}"/><path d="M-10 56h20M-10 96h20" stroke="${p.light}" stroke-width="5"/><path d="M0 98v18" stroke="${p.light}" stroke-width="3"/></g>`;return o},
 'monte-carlo':p=>{let o=poly('M0 520V300Q120 190 260 240T470 180T700 250T1000 170V520Z',p.far);
  for(let r=0;r<3;r++)for(let i=0;i<17;i++){const x=i*60+r*22-10,h=34+rnd()*46,b=360+r*62+Math.sin(i*.8+r)*18;o+=poly(`M${x} ${b+70}V${b-h+30}H${x+46}V${b+70}Z`,r%2?p.mid:p.hi,`opacity="${r%2?1:.85}"`)+poly(`M${x-3} ${b-h+30}L${x+23} ${b-h+14}L${x+49} ${b-h+30}Z`,p.roof)+win(x,b-h+30,46,50,p,13,17,.6,[5,8])}
  // casino palace
  o+=`<g transform="translate(500 520)">${poly('M-170 0V-120H170V0Z',p.near)}${poly('M-150-120V-210H-90V-120ZM90-120V-210H150V-120Z',p.near)}${poly('M-154-210C-154-240-130-246-120-268-110-246-86-240-86-210ZM86-210C86-240 110-246 120-268 130-246 154-240 154-210Z',p.acc)}${poly('M-70-120Q0-200 70-120Z',p.acc)}${[-140,-100,-60,-20,20,60,100].map(x=>`<path d="M${x+4} 0V-60Q${x+20}-86 ${x+36}-60V0Z" fill="${p.light}"/>`).join('')}<circle cx="0" cy="-138" r="11" fill="${p.light}"/></g>`;
  o+=poly('M0 518H1000V640H0Z',p.water)+waves(528,p.hi);for(const[x,s]of[[120,1.2],[430,1],[720,1.5]])o+=`<g transform="translate(${x} 580) scale(${s})"><path d="M0-6H130L112 18H14Z" fill="${p.hi}"/><path d="M26-6L40-24H88L98-6ZM46-24L54-36H78L84-24Z" fill="${p.hi}"/><path d="M36-12H92" stroke="${p.near}" stroke-width="4"/></g>`;return o+palm(70,560,150,p.near)+palm(930,560,170,p.near)},
 singapore:p=>{let o=blocks(0,1000,520,110,260,p.far,p,.35);
  o+=`<g transform="translate(610 520)">${[0,110,220].map(x=>poly(`M${x} 0Q${x+18}-150 ${x+22}-270H${x+66}Q${x+70}-120 ${x+80} 0Z`,p.mid)+win(x+18,-262,52,250,p,12,15,.6)).join('')}<path d="M-20-272Q150-296 340-292 352-280 330-272Q150-262-6-262Z" fill="${p.hi}"/>${[20,60,100,150,200,250,290].map(x=>`<circle cx="${x}" cy="-292" r="8" fill="${p.acc2}"/>`).join('')}</g>`;
  for(const[x,h]of[[90,190],[210,250],[330,170],[440,215]])o+=`<g transform="translate(${x} 520)"><path d="M-9 0Q-5-${h*.6} -16-${h}H16Q5-${h*.6} 9 0Z" fill="${p.acc}"/>${Array.from({length:13},(_,i)=>{const a=(-90+(i-6)*12.500)*Math.PI/180;return`<path d="M0-${h-10}L${Math.cos(a)*h*.42} ${-h+10+Math.sin(a)*h*.24}" stroke="${p.acc}" stroke-width="4"/>`}).join('')}<path d="M-${h*.41}-${h+2}Q0-${h*1.4} ${h*.41}-${h+2}" stroke="${p.light}" stroke-width="3" fill="none"/></g>`;
  return o+poly('M0 520H1000V640H0Z',p.water)+waves(526,p.light,44)},
 'las-vegas':p=>{let o=poly('M0 520V420L120 340 210 390 330 320 470 400 610 330 760 400 880 330 1000 400V520Z',p.far);
  o+=`<g stroke="${p.acc}" fill="none" transform="translate(230 330)"><circle r="140" stroke-width="8"/>${Array.from({length:16},(_,i)=>`<path d="M0 0L${140*Math.cos(i*Math.PI/8)} ${140*Math.sin(i*Math.PI/8)}" stroke-width="2"/><circle cx="${152*Math.cos(i*Math.PI/8)}" cy="${152*Math.sin(i*Math.PI/8)}" r="8" fill="${p.light}" stroke="none"/>`).join('')}<path d="M0 0L-60 190M0 0L60 190" stroke-width="9"/></g>`;
  o+=blocks(420,1000,520,120,250,p.mid,p,.7)+blocks(0,120,520,90,170,p.mid,p,.7);o+=poly('M600 520L720 250 840 520Z',p.near)+`<path d="M720 250L720 0" stroke="${p.light}" stroke-width="5" opacity=".55"/><path d="M720 250L600 520M720 250L840 520" stroke="${p.light}" stroke-width="4"/>`;
  o+=`<g transform="translate(480 520)"><path d="M-10 0V-250H10V0Z" fill="${p.near}"/><path d="M-82-250H82L98-205 82-160H-82L-98-205Z" fill="${p.acc2}" stroke="${p.light}" stroke-width="5"/><path d="M0-330L12-296 48-296 20-276 30-242 0-262-30-242-20-276-48-296-12-296Z" fill="${p.light}"/>${Array.from({length:7},(_,i)=>`<circle cx="${-60+i*20}" cy="-205" r="6.500" fill="${p.hi}"/>`).join('')}</g>`;
  o+=poly('M0 520H1000V640H0Z',p.near)+poly('M380 640L480 520H520L620 640Z',p.mid);return o+palm(60,540,170,p.near)+palm(330,545,130,p.near)+palm(910,545,180,p.near)},
 sydney:p=>{let o=poly('M0 526V452Q240 420 560 450V526Z',p.far)+blocks(560,1000,520,100,260,p.far,p,.4)+poly('M860 520V240H872V210H888V240H900V520Z',p.far)+poly('M846 236H914L904 206H856Z',p.acc);
  o+=`<g stroke="${p.mid}" fill="none"><path d="M-40 500Q240 120 520 500" stroke-width="13"/><path d="M-40 468Q240 190 520 468" stroke-width="7"/>${Array.from({length:21},(_,i)=>{const t=(i+1)/22,x=-40+560*t,y1=500*(1-t)*(1-t)+240*t*(1-t)+500*t*t,y2=468*(1-t)*(1-t)+380*t*(1-t)+468*t*t;return`<path d="M${x} ${y1}V${Math.max(y2,430)}" stroke-width="3"/><path d="M${x} ${y1}L${x+24} ${y2}" stroke-width="2.500"/>`}).join('')}<path d="M-40 432H540" stroke-width="12"/></g>`+poly('M-10 520V390H34V520ZM470 520V390H514V520Z',p.mid);
  const sh=(x:number,s:number,m=1)=>`<g transform="translate(${x} 508) scale(${s*m} ${s})"><path d="M0 0C6-70 44-120 100-138 92-80 96-36 116 0Z" fill="${p.hi}"/><path d="M100-138C92-80 96-36 116 0H78C70-50 78-100 100-138Z" fill="${p.sh}" opacity=".45"/></g>`;
  o+=sh(560,1.15)+sh(630,1)+sh(695,.8)+sh(880,.95,-1)+sh(820,.75,-1)+poly('M520 508H920L900 532H540Z',p.near);
  return o+poly('M0 524H1000V640H0Z',p.water)+waves(530,p.hi)+`<g transform="translate(330 575)"><path d="M0 0H130L116 20H14Z" fill="${p.acc2}"/><rect x="18" y="-22" width="92" height="22" fill="${p.hi}"/>${[26,46,66,86].map(x=>`<rect x="${x}" y="-16" width="12" height="9" fill="${p.near}"/>`).join('')}</g>`},
}

/** Which part of the sheet to show: `tall` for the side panel, `wide` for the strip on a phone. */
interface Crop {
  tall: string
  wide: string
  sun: readonly [number, number, number]
}
const CROPS: Record<string, Crop> = {
  lisbon: { tall: '330 0 400 640', wide: '100 200 800 400', sun: [560, 160, 50] },
  prague: { tall: '230 0 400 640', wide: '100 180 800 400', sun: [540, 130, 50] },
  'cape-town': { tall: '300 0 400 640', wide: '100 170 800 400', sun: [560, 90, 46] },
  'buenos-aires': { tall: '262 0 400 640', wide: '100 150 800 400', sun: [590, 170, 50] },
  macau: { tall: '200 0 400 640', wide: '150 180 800 400', sun: [480, 130, 50] },
  'monte-carlo': { tall: '300 0 400 640', wide: '100 200 800 400', sun: [600, 120, 50] },
  singapore: { tall: '570 0 400 640', wide: '150 180 800 400', sun: [700, 130, 50] },
  'las-vegas': { tall: '330 0 400 640', wide: '100 160 800 400', sun: [600, 110, 46] },
  sydney: { tall: '520 0 400 640', wide: '150 200 800 400', sun: [640, 160, 50] },
}

/** Is there a picture of this city? */
export const hasCityArt = (id: string) => id in ART && id in CROPS

export function cityArt(id: string, p: Palette, shape: 'tall' | 'wide'): string {
  seed = 77
  const crop = CROPS[id]
  const [sx, sunY, sr] = crop.sun
  // The phone's strip starts lower down; keep the whole sun in it.
  const sy = shape === 'wide' ? Math.max(sunY, Number(crop.wide.split(' ')[1]) + sr + 28) : sunY
  const sky = `sky-${id}-${shape}`
  return (
    `<svg viewBox="${crop[shape]}" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">` +
    `<defs><linearGradient id="${sky}" x2="0" y2="1"><stop stop-color="${p.sky[0]}"/><stop offset=".85" stop-color="${p.sky[1]}"/></linearGradient></defs>` +
    `<rect x="-600" y="-1200" width="2200" height="1900" fill="url(#${sky})"/>` +
    `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="${p.sun}"/>${ART[id](p)}</svg>`
  )
}
