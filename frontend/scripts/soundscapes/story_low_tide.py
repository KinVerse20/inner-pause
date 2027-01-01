# Low Tide: voice, sea, tone and train in one file. Times are in seconds.
import json,subprocess
import numpy as np, scipy.io.wavfile as wav
from scipy.signal import butter,sosfiltfilt,sosfilt
SR=44100; TOTAL=196; N=SR*TOTAL; rng=np.random.default_rng(7); t=np.arange(N)/SR
VOICE={"a1":.6,"a2":5.4,"a3":11.8,"a4":18.2,"a5":21.6,
"b1":27,"b2":33.4,"b3":41,"b4":44.6,
"c1":50,"c2":56.6,"c3":61.8,"c4":67.2,
"d1":71.4,"d2":79,"d3":83,
"e1":90.4,"e2":92.4,"e3":100.4,
"f1":110.6,"f2":123.6,"f3":129,
"g1":133,"g2":138,"g3":146,"g4":149.6,
"h1":157.6,"h2":166.4,"h3":170.6,
"i1":176.8,"i2":182.8,"i3":188}
# start of the swell, crest, gone again, loudness, brightness 0-1, pan from, pan to
OPEN=[(-3,.9,12,.5,.5,-.1,.1),(11,15.6,25,.38,.35,.1,0)] # the sea already there
WAVES=[(26.5,32,47,1.0,1.0,-.15,.1),(58,64,76-5,.9,.85,.1,-.1),(70.5,77,90,.82,.7,-.1,.1),
(89.5,95.5,109,.72,.6,-.75,.75),(109,121.5,133,.64,.5,.2,-.1),(143.5,148.8,158,.42,.3,0,0),(158.5,162.6,169,.4,.35,.1,-.05)]
def band(x,lo=None,hi=None,o=2):
    if lo and hi: s=butter(o,[lo,hi],"band",fs=SR,output="sos")
    elif lo: s=butter(o,lo,"high",fs=SR,output="sos")
    else: s=butter(o,hi,"low",fs=SR,output="sos")
    return sosfiltfilt(s,x,axis=0)
def smooth(a,b,x): y=np.clip((x-a)/(b-a),0,1); return y*y*(3-2*y)
def pan(x,p):
    a=(np.asarray(p)+1)*np.pi/4
    return np.stack([x[:,0]*np.cos(a),x[:,1]*np.sin(a)],1)*1.414
def db(v): return 10**(v/20)
def noise(n): # soft sea-like noise, stereo
    w=rng.standard_normal((n,2)); f=np.fft.rfftfreq(n,1/SR); f[0]=1
    return np.fft.irfft(np.fft.rfft(w,axis=0)*(1/np.maximum(f,60)**.55)[:,None],n,axis=0)
nz=noise(N); nz/=nz.std()
_,sea=wav.read("waves.wav"); sea=sea/32768
def loop(x,n,xf=SR*3):
    out=np.zeros((n+len(x),2)); f=np.sin(np.linspace(0,np.pi/2,xf))[:,None]; y=x.copy(); y[:xf]*=f; y[-xf:]*=f[::-1]
    p=-SR*4
    while p<n:
        a=max(p,0); out[a:p+len(y)]+=y[a-p:]; p+=len(y)-xf
    return out[:n]
bed=loop(sea,N); bed/=bed.std()
# The sea underneath: near at the start, further off with every wave.
far=smooth(20,165,t)[:,None]
bedmix=(band(bed,70,5500)*(1-far)+band(bed,70,900)*far)*db(-27)*(1-.72*far)
mix=bedmix*(smooth(0,.25,t)*1)[:,None]
# The seven waves: real sea and soft noise together. They swell, break, then drain through the sand.
low=band(nz,90,500); mid=band(nz,250,2200); hi=band(nz,1800,9000); hiss=band(nz,3500,11000)
for x in (low,mid,hi,hiss): x/=x.std()
rs=band(np.roll(bed,SR*11,axis=0),120,7000); rs/=rs.std()
fizz=1+.35*band(rng.standard_normal(N),2,9)/band(rng.standard_normal(N),2,9).std()
for s,c,e,g,br,p0,p1 in OPEN+WAVES:
    up=np.clip((t-s)/(c-s),0,1)**2.4; down=np.where(t>c,np.exp(-(t-c)/((e-c)*.27)),1); tail=1-smooth(e-3,e,t)
    env=up*down*tail
    late=np.clip((t-c)/((e-c)*.35),0,1)*np.exp(-np.clip(t-c,0,None)/((e-c)*.42))*tail*(t>s)
    crest=np.clip(up,0,1)**2.5*np.where(t>c,np.exp(-(t-c)/((e-c)*.16)),1)
    w=(low*.5+mid*.55+rs*.6)*env[:,None]+hi*(.42*br*crest)[:,None]+hiss*(.16*(.4+.6*br)*late*np.clip(fizz,.2,2))[:,None]
    mix+=pan(w,p0+(p1-p0)*smooth(s,e-3,t))*g*db(-23)
# The 396 Hz tone and two soft notes below it.
tone=sum(a*np.sin(2*np.pi*f*t+ph)*(1+.25*np.sin(2*np.pi*t/per)) for f,a,ph,per in [(396,.5,0,17),(396.35,.3,1,23),(198,.75,.4,29),(297,.28,2,19),(99,.6,1.2,31)])
tone*=db(-37)*(.55+.45*smooth(15,75,t))*smooth(0,3,t)*(1-smooth(183,194,t))
mix+=tone[:,None]
n3=np.sin(2*np.pi*132*t)+.5*np.sin(2*np.pi*198*t)+.3*np.sin(2*np.pi*264.3*t)
mix+=(n3*db(-35)*smooth(72,78,t)*(1-smooth(82,92,t)))[:,None]
# Writing in the sand, faint, before the second wave.
scr=band(nz,1500,6000); scr/=scr.std(); se=np.zeros(N); p=55.2
while p<60.6:
    d=rng.uniform(.1,.3); i=int(p*SR); m=int(d*SR); se[i:i+m]+=np.hanning(m)*rng.uniform(.4,1); p+=d*rng.uniform(.7,1.5)
mix+=pan(scr*se[:,None],.35)*db(-43)
# Drops after the last wave.
for at in (165.1,166.0,167.9,169.9,173.4):
    m=int(.22*SR); q=np.arange(m)/SR; f0=rng.uniform(700,1150); d=np.sin(2*np.pi*(f0*q+900*q*q))*np.exp(-q*26)*np.minimum(q*400,1)
    i=int(at*SR); mix[i:i+m]+=np.stack([d,d],1)*[[rng.uniform(.5,1),rng.uniform(.5,1)]]*db(-37)
# The train behind the dunes: a low rumble, wheels over joints, one far horn.
rum=band(nz,60,260); rum/=rum.std(); tr=np.zeros((N,2)); ev=smooth(178,186.5,t)*(1-smooth(187,195,t))
tr+=rum*ev[:,None]*.5
p=179.
while p<194:
    for o in (0,.19,.62,.81):
        i=int((p+o)*SR); m=int(.13*SR)
        if i+m<N: tr[i:i+m]+=(band(rng.standard_normal((m,2)),150,700,1)*np.exp(-np.arange(m)/SR*34)[:,None])*3*ev[i]
    p+=1.55
h=sum(np.sin(2*np.pi*f*t+k) for k,f in enumerate((277.2,329.6,415.3,493.9)))+.3*np.sin(2*np.pi*554*t)
he=smooth(180.1,180.6,t)*(1-smooth(181.0,182.2,t))+1.0*smooth(186.1,186.5,t)*(1-smooth(187.0,188.4,t))
tr+=(h*he*.16)[:,None]
def reverb(x,sec,damp):
    m=int(sec*SR); ir=rng.standard_normal((m,2))*np.exp(-np.arange(m)/SR*6.9/sec)[:,None]; ir=band(ir,120,damp); ir/=np.sqrt((ir**2).sum(0)); L=len(x)+m
    return np.fft.irfft(np.fft.rfft(x,L,axis=0)*np.fft.rfft(ir,L,axis=0),L,axis=0)[:len(x)]
tr=band(tr*.35+reverb(tr,3.2,1500),90,1400)
mix+=pan(tr,-.6+1.2*smooth(178,195,t))*db(-36)
# Voice: close and dry, with a touch of air. The sea steps back a little under it.
v=np.zeros(N); times=[]; text=dict(json.load(open("lines.json")))
for k,at in VOICE.items():
    _,x=wav.read(f"voice/{k}.wav"); x=x/32768; x=x/np.sqrt((x[abs(x)>.01]**2).mean())*db(-20)
    i=int(at*SR); v[i:i+len(x)]+=x; times.append({"at":at,"end":round(at+len(x)/SR,2),"text":text[k]})
for a,b in zip(times,times[1:]): assert a["end"]+.25<b["at"],(a,b)
v=band(v,75,11000)
vs=np.stack([v,v],1)*.95+reverb(np.stack([v,v],1),1.3,3500)*.11
duck=sosfiltfilt(butter(1,1.2,fs=SR,output="sos"),(abs(v)>.004).astype(float)); duck=np.clip(duck*1.3,0,1)
mix=mix*(1-.36*duck)[:,None]; mix*=(1-smooth(191,195.5,t))[:,None]; bg=mix.copy(); mix=mix*(1+0*duck)[:,None]+vs
mix*=(1-smooth(191,195.5,t))[:,None]
pk=abs(mix).max(); mix=np.tanh(mix*1.0/.95)*.95 if pk>.9 else mix
wav.write("low-tide.wav",SR,(np.clip(mix,-1,1)*32767).astype(np.int16)); print("peak",round(20*np.log10(pk),1))
subprocess.run("ffmpeg -y -loglevel error -i low-tide.wav -c:a aac -b:a 128k -movflags +faststart low-tide.m4a",shell=True,check=True)
json.dump({"total":TOTAL,"lines":times,"waves":[w[:4] for w in WAVES]},open("timeline.json","w"),indent=1)
def rms(a,b): q=bg[int(a*SR):int(b*SR)]; return round(20*np.log10(np.sqrt((q**2).mean())+1e-9),1)
print("voice",round(20*np.log10(np.sqrt((v[abs(v)>.01]**2).mean())),1))
for i,w in enumerate(WAVES): print("wave",i+1,"before",rms(w[0]-1,w[0]),"crest",rms(w[1]-.5,w[1]+.5),"drain",rms((w[1]+w[2])/2,(w[1]+w[2])/2+1))
print("open",rms(0,.6),"gap",rms(15.9,18),"train",rms(186,187.8),"end",rms(194.5,195.5))
