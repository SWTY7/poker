# Turns our own rendered scenes into two-colour ink drawings (black, paper, one red).
import sys,numpy as np
from PIL import Image,ImageFilter
def bl(a,s): return np.asarray(Image.fromarray(a.astype('f4'),'F').filter(ImageFilter.GaussianBlur(s))) if False else gb(a,s)
def gb(a,s):
    r=max(1,int(s*3));k=np.exp(-np.arange(-r,r+1)**2/(2*s*s));k/=k.sum()
    p=np.pad(a,((r,r),(0,0)),'edge');n=1<<int(np.ceil(np.log2(p.shape[0]+2*r+1)))
    f=np.fft.irfft(np.fft.rfft(p,n,0)*np.fft.rfft(k,n)[:,None],n,0)[2*r:2*r+a.shape[0]]
    p=np.pad(f,((0,0),(r,r)),'edge');n=1<<int(np.ceil(np.log2(p.shape[1]+2*r+1)))
    return np.fft.irfft(np.fft.rfft(p,n,1)*np.fft.rfft(k,n)[None],n,1)[:,2*r:2*r+a.shape[1]]
def ss(x,a,b): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def ink(src,out,cell=7,lift=1.,dark=.30,mid=.60,line=1.2,crop=None,red=1,loc=90,w=None,abs_dark=0):
    im=Image.open(src).convert('RGBA')
    if crop: im=im.crop(crop)
    if w: im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
    A=np.asarray(im).astype('f8')/255;al=A[...,3];rgb=A[...,:3]*al[...,None]+(1-al[...,None])*.75
    L=(rgb@np.array([.3,.55,.15]))**.62
    m=gb(L,loc);v=np.sqrt(gb((L-m)**2,loc))+.07
    N=np.clip(.5*(L*lift)+.5*(.56+.24*(L-m)/v),0,1.2); N=np.where(L<.36,N*ss(L,.12,.40),N) if abs_dark else N; N=gb(N,1.1)
    H,W=N.shape;y,x=np.mgrid[:H,:W];u=(x+y)/cell*np.pi/1.4142;t=(x-y)/cell*np.pi/1.4142
    dot=.5+.25*(np.cos(u)+np.cos(t))
    tone=ss((N-dark)/(mid-dark)-(1-dot)*1.0+.0,-.12,.12); tone=np.where(N>mid,1,np.where(N<dark,0,tone))
    g=gb(L,line);d=g-gb(L,line*1.7)*.985; ln=ss(d,-.012,.004)
    e=np.minimum(tone,ln)
    r,gg,b=rgb[...,0],rgb[...,1],rgb[...,2]
    R=ss(r-1.9*np.maximum(gg,b),-.03,.03)*ss(r,.22,.32)*(gg<1.32*b+.01)*red; R=ss(gb(R,3.5),.40,.50)
    P=np.array([1.,.985,.95]);K=np.array([.055,.05,.06]);C=np.array([.86,.11,.12])
    shade=np.where(R>.5,np.minimum(ss(N,dark-.10,dark-.06),ln),e)[...,None]
    col=(P*(1-R[...,None])+C*R[...,None])*shade+K*(1-shade)
    o=np.dstack([col,al]);Image.fromarray((np.clip(o,0,1)*255).astype('u1'),'RGBA').save(out)
if __name__=='__main__':
    I='/home/user/poker/docs/picks/2026-12-30-new-design/src/img/'
    j=sys.argv[1]
    if j=='p':
        for p in sys.argv[2:]: ink(I+f'p_{p}.webp',f'ink/{p}.png',mid=.56,cell=8,line=1.8,loc=140)
    else: ink(I+j+'.jpg',f'ink/{j}.png',cell=7,line=1.1,loc=120,abs_dark=1)
