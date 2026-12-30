// Averages many passes with jittered camera and lights: soft shadows, ambient occlusion, depth of field, anti-aliasing.
import * as THREE from 'three'
const quadVS='varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}'
export function halton(i,b){let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b)}return r}
export function envFrom(renderer,panels,base='#151210'){const s=new THREE.Scene();s.background=new THREE.Color(base);for(const p of panels){const m=new THREE.Mesh(new THREE.PlaneGeometry(p.w,p.h),new THREE.MeshBasicMaterial({color:new THREE.Color(p.color).multiplyScalar(p.i),side:2}));m.position.set(...p.pos);m.lookAt(0,0,0);s.add(m)}const g=new THREE.PMREMGenerator(renderer);return g.fromScene(s,.02,.1,100).texture}
export async function renderAccum(o){
 const {scene,camera,w,h,samples=32,lights=[],dome,exposure=1,aperture=0,focus=5,env,envI=.35,shadow=2048,extent=6,center=[0,0,0]}=o
 const cv=o.canvas||document.createElement('canvas');const R=new THREE.WebGLRenderer({canvas:cv,antialias:false,preserveDrawingBuffer:true,alpha:!!o.alpha,premultipliedAlpha:false});R.setPixelRatio(1);R.setSize(w,h,false)
 R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;R.toneMapping=THREE.NoToneMapping;R.outputColorSpace=THREE.LinearSRGBColorSpace
 if(env){scene.environment=envFrom(R,env.panels,env.base);scene.environmentIntensity=envI}
 const L=lights.map(l=>{const s=new THREE.SpotLight(l.color,l.i*(l.size!==undefined?1:1),0,l.angle||.9,l.pen??.6,2);s.castShadow=l.shadow!==false;s.shadow.mapSize.set(shadow,shadow);s.shadow.bias=-.0006;s.shadow.normalBias=.012;s.shadow.camera.near=.5;s.shadow.camera.far=30;s.target.position.set(...l.target);scene.add(s,s.target);return[s,l]})
 let D=null;if(dome){D=new THREE.DirectionalLight('#fff',1);D.castShadow=true;D.shadow.mapSize.set(shadow,shadow);D.shadow.bias=-.0008;D.shadow.normalBias=.015;const c=D.shadow.camera;c.left=c.bottom=-extent;c.right=c.top=extent;c.near=.1;c.far=extent*4;D.target.position.set(...center);scene.add(D,D.target)}
 const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:0}),acc=new THREE.WebGLRenderTarget(w,h,{type:THREE.FloatType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter})
 const qs=new THREE.Scene(),qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);const addM=new THREE.ShaderMaterial({uniforms:{t:{value:rt.texture},k:{value:1/samples}},vertexShader:quadVS,fragmentShader:'uniform sampler2D t;uniform float k;varying vec2 u;void main(){vec4 c=texture2D(t,u);c.rgb=min(c.rgb,vec3(12.));gl_FragColor=c*k;}',blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,depthTest:false,depthWrite:false})
 const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),addM);q.frustumCulled=false;qs.add(q)
 R.setRenderTarget(acc);R.setClearColor(0,0);R.clear();R.autoClear=true
 const P0=camera.position.clone(),X=new THREE.Vector3(),Y=new THREE.Vector3(),Z=new THREE.Vector3();camera.updateMatrixWorld();camera.matrixWorld.extractBasis(X,Y,Z);const F=P0.clone().addScaledVector(Z,-focus),Q=camera.quaternion.clone(),up=Y.clone()
 for(let i=0;i<samples;i++){const a=halton(i+1,2),b=halton(i+1,3),c=halton(i+1,5),d=halton(i+1,7),e=halton(i+1,11),f=halton(i+1,13)
  for(const[s,l]of L){const r=(l.size||0)*Math.sqrt(a),t=b*Math.PI*2;s.position.set(l.pos[0]+r*Math.cos(t),l.pos[1]+(l.vert?r*Math.sin(t):0),l.pos[2]+(l.vert?0:r*Math.sin(t)))}
  if(D){const y=dome.full?1-1.55*c:Math.sqrt(c*.98+.02),t=d*Math.PI*2,r=Math.sqrt(Math.max(0,1-y*y));const v=new THREE.Vector3(r*Math.cos(t),y,r*Math.sin(t));D.position.set(...center).addScaledVector(v,extent*2);const col=dome.fn(v);D.color.setRGB(...col);D.intensity=dome.i}
  camera.position.copy(P0);if(aperture){const r=aperture*Math.sqrt(e),t=f*Math.PI*2;camera.position.addScaledVector(X,r*Math.cos(t)).addScaledVector(Y,r*Math.sin(t));camera.up.copy(up);camera.lookAt(F)}
  camera.setViewOffset(w,h,halton(i+1,2)-.5,halton(i+1,3)-.5,w,h);camera.updateMatrixWorld()
  R.setRenderTarget(rt);R.setClearColor(o.bg||'#000',o.alpha?0:1);R.clear();R.render(scene,camera)
  R.autoClear=false;R.setRenderTarget(acc);R.render(qs,qc);R.autoClear=true
  if(i%4===3)await new Promise(r=>setTimeout(r))}
 camera.position.copy(P0);camera.quaternion.copy(Q);camera.clearViewOffset();camera.updateMatrixWorld()
 const out=new THREE.ShaderMaterial({uniforms:{t:{value:acc.texture},e:{value:exposure},v:{value:o.vignette??.0},sat:{value:o.sat??1.06},px:{value:new THREE.Vector2(1/w,1/h)},bl:{value:o.bloom??0},al:{value:o.alpha?1:0}},vertexShader:quadVS,fragmentShader:`uniform sampler2D t;uniform float e,v,sat,bl,al;uniform vec2 px;varying vec2 u;
 vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 void main(){vec4 s=texture2D(t,u);vec3 c=s.rgb;if(bl>0.){vec3 b=vec3(0.);float W=0.;for(int i=0;i<60;i++){float a=float(i)*2.39996;float r=sqrt(float(i)/60.);vec2 o=vec2(cos(a),sin(a))*r*70.*px*(1./(px.y*1600.));vec3 k=texture2D(t,u+o).rgb;float w=1.-r*.8;b+=max(k-1.5,0.)*w;W+=w;}c+=b/W*bl;}
 if(al>0.&&s.a>0.)c/=s.a;c*=e;vec2 d=(u-.5)*vec2(1.,.85);c*=1.-v*smoothstep(.2,.75,length(d));c=aces(c*.72);float g=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(g),c,sat);c=pow(max(c,0.),vec3(1./2.2));gl_FragColor=vec4(c,al>0.?s.a:1.);}`,depthTest:false,depthWrite:false,blending:THREE.NoBlending})
 q.material=out;R.setRenderTarget(null);R.render(qs,qc);return cv}
