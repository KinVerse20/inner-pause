# Shared sound tools for the soundscapes. Times are in seconds.
import json,subprocess
import numpy as np, scipy.io.wavfile as wav
from scipy.signal import butter,sosfiltfilt,fftconvolve
SR=44100
rng=np.random.default_rng(7)
def db(v): return 10**(v/20)
def smooth(a,b,x): y=np.clip((x-a)/(b-a),0,1); return y*y*(3-2*y)
def band(x,lo=None,hi=None,o=2):
    if lo and hi: s=butter(o,[lo,hi],"band",fs=SR,output="sos")
    elif lo: s=butter(o,lo,"high",fs=SR,output="sos")
    else: s=butter(o,hi,"low",fs=SR,output="sos")
    return sosfiltfilt(s,x,axis=0)
def pan(x,p):
    if x.ndim==1: x=np.stack([x,x],1)
    a=(np.asarray(p)+1)*np.pi/4; return np.stack([x[:,0]*np.cos(a),x[:,1]*np.sin(a)],1)*1.414
def unit(x): return x/(x.std()+1e-12)
def noise(sec,lo,hi,ch=2): return unit(band(rng.standard_normal((int(sec*SR),ch)),lo,hi))
def wander(sec,rate,lo=0.,hi=1.): # slow random drift between lo and hi
    n=int(sec*SR); k=max(4,int(sec*rate)+4); p=rng.random(k); x=np.linspace(0,k-1.001,n); i=x.astype(int); f=x-i; f=f*f*(3-2*f)
    return lo+(hi-lo)*(p[i]*(1-f)+p[i+1]*f)
def source(name,sec,offset=0,lo=None,hi=None,xf=3.):
    _,s=wav.read(f"src/{name}.wav"); s=s/32768; n=int(sec*SR); k=int(xf*SR); f=np.sin(np.linspace(0,np.pi/2,k))[:,None]
    y=s.copy(); y[:k]*=f; y[-k:]*=f[::-1]; out=np.zeros((n+len(y)*2,2)); p=0
    while p<n+len(y): out[p:p+len(y)]+=y[:len(out)-p]; p+=len(y)-k
    o=int(offset*SR)+k; out=out[o:o+n]; return unit(band(out,lo,hi) if lo or hi else out)
def reverb(x,sec,damp,low=140):
    if x.ndim==1: x=np.stack([x,x],1)
    m=int(sec*SR); ir=rng.standard_normal((m,2))*np.exp(-np.arange(m)/SR*6.9/sec)[:,None]; ir=band(ir,low,damp); ir/=np.sqrt((ir**2).sum(0))
    return np.stack([fftconvolve(x[:,c],ir[:,c])[:len(x)] for c in (0,1)],1)
class Mix:
    def __init__(s,total): s.T=total; s.n=int(total*SR); s.t=np.arange(s.n)/SR; s.x=np.zeros((s.n,2)); s.wet=np.zeros((s.n,2)); s.music=np.zeros((s.n,2))
    def add(s,x,at,gain=0.,p=None,send=None,bus="x"):
        if p is not None or x.ndim==1: x=pan(x,0 if p is None else p)
        i=int(at*SR); a=max(0,-i); i=max(i,0); x=x[a:a+s.n-i]; getattr(s,bus)[i:i+len(x)]+=x*db(gain)
        if send is not None: s.wet[i:i+len(x)]+=x*db(gain+send)
    def bed(s,x,at,gain,fin,fout,p=None,shape=None):
        q=np.arange(len(x))/SR; L=len(x)/SR; e=smooth(0,fin,q)*(1-smooth(L-fout,L,q))
        if shape is not None: e=e*shape
        s.add(x*e[:,None],at,gain,p)
    # A soft felt piano note.
    def note(s,f,at,vel=1.,p=0.,hold=5.,gain=-27):
        q=np.arange(int(hold*1.3*SR))/SR; y=0
        for k in range(1,8):
            fk=f*k*np.sqrt(1+.0004*k*k)
            if fk>6000: break
            y=y+(np.sin(2*np.pi*fk*q)+.7*np.sin(2*np.pi*fk*1.0009*q+1))*(k**-1.9)*np.exp(-q*(1.1+.75*k)*2.6/hold)
        y*=np.minimum(q/.012,1)*(1-smooth(hold*1.1,hold*1.3,q))*vel*.6; s.add(y,at,gain,p,bus="music")
    # A warm held chord.
    def chord(s,fs,a,b,gain=-36,fin=5.,fout=6.,bright=3.):
        q=np.arange(int((b-a)*SR))/SR; y=np.zeros((len(q),2))
        for j,f in enumerate(fs):
            for d,c in ((-.0016,0),(.0014,1),(.0003,None)):
                v=sum(np.sin(2*np.pi*f*(1+d)*k*q+j*2.1+k+.35*np.sin(2*np.pi*(.11+.03*j)*q+j))*k**-1.5*np.exp(-k/bright) for k in range(1,7) if f*k<5000)*(1+.22*np.sin(2*np.pi*q/(9+2.3*j)+j))
                if c is None: y+=v[:,None]*.6
                else: y[:,c]+=v
        y*=(smooth(0,fin,q)*(1-smooth(b-a-fout,b-a,q)))[:,None]/len(fs)**.6; s.add(y,a,gain+4,bus="music")
    def finish(s,name,out,voice,lines,shape=None,duck=.34,verb=(2.6,3000),fade=(0,0),lift=4):
        t=s.t; m=s.x+reverb(s.wet,*verb)+s.music*1.1+reverb(s.music,3.6,3800,90)*.75
        v=np.zeros(s.n); times=[]; text=dict(json.load(open(lines)))
        for k,at in voice.items():
            _,x=wav.read(f"voice-{name}/{k}.wav"); x=x/32768; x=x/np.sqrt((x[abs(x)>.01]**2).mean())*db(-20)*(shape or {}).get(k,1)
            i=int(at*SR); v[i:i+len(x)]+=x; times.append({"at":at,"end":round(at+len(x)/SR,2),"text":text[k]})
        for a,b in zip(times,times[1:]): assert a["end"]+.25<b["at"],(a,b)
        assert set(text)==set(voice)
        v=band(v,75,11000); g=np.clip(sosfiltfilt(butter(1,1.2,fs=SR,output="sos"),(abs(v)>.003).astype(float))*1.3,0,1)
        f=(1-smooth(*fade,t))[:,None]; bg=db(lift)*m*(1-duck*g)[:,None]*f*smooth(0,.3,t)[:,None]
        x=bg+pan(v,0)*.95+reverb(v,1.3,3500)*.11; pk=abs(x).max(); x=x*min(1,.93/pk)
        wav.write(f"{out}.wav",SR,(x*32767).astype(np.int16))
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{out}.wav","-c:a","aac","-b:a","128k","-movflags","+faststart",f"{out}.m4a"],check=True)
        json.dump({"total":s.T,"lines":times},open(f"{out}.json","w"),indent=1)
        r=lambda a,b:round(20*np.log10(np.sqrt((bg[int(a*SR):int(b*SR)]**2).mean())+1e-9)); print(out,"peak",round(20*np.log10(pk),1),"\n all  ",[r(a,a+10) for a in range(0,int(s.T),10)],"\n music",[round(lift+20*np.log10(np.sqrt((s.music[a*SR:(a+10)*SR]**2).mean())+1e-9)) for a in range(0,int(s.T),10)])
def step(kind):
    n=int(.34*SR); q=np.arange(n)/SR; w=rng.standard_normal(n); j=rng.uniform(.92,1.08)
    def hit(at,lo,hi,dec,g): e=np.where(q>=at,np.exp(-(q-at)*dec)*np.minimum((q-at)*900,1),0); return unit(band(w,lo*j,hi*j,1))*e*g
    if kind=="stone": return hit(0,180,700,55,.9)+hit(.005,1400,3600,90,.28)+hit(.12,900,3200,38,.16)
    if kind=="wood": return hit(0,80,300,26,1.2)+np.sin(2*np.pi*118*j*q)*np.exp(-q*24)*.9+hit(.13,200,900,40,.3)
    return hit(0,120,500,40,.45)+hit(.02,900,5200,17,.24)+hit(.12,1200,6000,22,.2) # leaves
