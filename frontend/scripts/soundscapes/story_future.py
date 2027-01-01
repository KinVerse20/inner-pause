# One Step of Light: foggy street → bridge over a loud river → forest before dawn → hilltop at sunrise.
from kit import *
m=Mix(300); t=m.t
V=dict(a1=2.5,a2=9,a3=18.5,a4=25,a5=32.5,a6=38,a7=46.5,a8=57,b1=74.5,b2=84.5,b3=95.5,b4=103,b5=113.5,b6=120,b7=134.5,c1=146.5,c2=155,c3=170,c4=185.5,c5=205.5,d1=222,d2=234,d3=238.5,d4=252,d5=262.5,d6=269.5,d7=279.5)
def walk(kind,a,b,per,g,send=-12):
    p=a;i=0
    while p<b: m.add(step(kind),p,g+rng.uniform(-2,1),(-1)**i*.13,send=send); p+=per*rng.uniform(.97,1.03); i+=1
# --- 1 a foggy street
m.bed(source("wind",84,4,90,700),0,-38,3,14); m.bed(noise(84,45,170),0,-45,3,14)
p=3.
while p<74: # water dripping somewhere
    n=int(.12*SR); w=np.arange(n)/SR; fr=rng.uniform(900,1700); m.add(np.sin(2*np.pi*(fr*w+1500*w*w))*np.exp(-w*48)*np.minimum(w*2000,1),p,-47,rng.uniform(-.8,.8),send=0); p+=rng.exponential(4)+1.5
def bell(at,f0,g,p):
    q=np.arange(8*SR)/SR; y=sum(a*np.sin(2*np.pi*f0*r*q+i)*np.exp(-q*d) for i,(r,a,d) in enumerate(((.5,.5,.5),(1,1,.6),(1.19,.5,.9),(1.5,.35,1.1),(2,.5,1.4),(2.74,.2,2.2),(3.76,.1,3))))
    m.add(band(y*np.minimum(q*200,1),100,1500),at,g,p,send=4)
bell(14.6,198,-50,-.5); bell(43,198,-52,-.5)
for i,at in enumerate((34.3,35.7)): m.add(step("stone"),at,-33,(-1)**i*.13,send=-8)
walk("stone",41.6,45.5,1.35,-37,-8); walk("stone",52,73,1.42,-36,-8)
# --- 2 the bridge, and the river underneath
L=98; q=np.arange(L*SR)/SR
near=smooth(4,18,q)*(1-.86*smooth(55,74,q))*(1-smooth(74,L-2,q)); # loud from 84, behind you from 130
for lo,hi,g,r in ((60,220,-33,.8),(220,700,-33,1.9),(700,2200,-38,3.1),(2200,6500,-46,4.3)):
    far=1 if hi<800 else (1-.9*smooth(50,70,q)); m.add(pan(noise(L,lo,hi),.25*np.sin(q/7))*(near*far*wander(L,r,.55,1.25))[:,None],68,g)
m.bed(source("waves",70,12,300,2600),72,-37,12,20)
walk("wood",73.6,83.5,1.45,-34,-10); m.add(step("wood"),116.3,-31,-.12,send=-8); m.add(step("wood"),122.6,-31,.12,send=-8); walk("wood",124.3,143,1.5,-35,-10)
# --- 3 the forest before dawn
m.bed(source("wind",108,9,120,1400),136,-39,12,22); m.bed(source("forest",100,2,300,7000),140,-46,14,20)
walk("leaves",143.8,184,1.55,-38,-16); walk("leaves",195,221,1.6,-39,-16)
def bird(at,g,p,low=1.,send=3):
    o=[]; k=rng.integers(3,7)
    for _ in range(k):
        d=rng.uniform(.07,.2); w=np.arange(int(d*SR))/SR; f0=rng.uniform(1900,3100)*low; f1=f0*rng.uniform(.75,1.3)
        fr=f0+(f1-f0)*w/d+rng.choice([0,90])*np.sin(2*np.pi*rng.uniform(22,34)*w); ph=2*np.pi*np.cumsum(fr)/SR
        o+=[(np.sin(ph)+.12*np.sin(2*ph))*np.sin(np.pi*w/d)**.7*rng.uniform(.5,1),np.zeros(int(rng.uniform(.04,.16)*SR))]
    m.add(np.concatenate(o),at,g,p,send=send)
for at in (182.8,194.2,198.8): bird(at,-45,.45)
p=201.5
while p<292:
    k=smooth(198,222,p)*(1-.55*smooth(236,285,p)); bird(p,-52+6*k+rng.uniform(-5,1),rng.uniform(-.85,.85),rng.choice([1,1.25,1.5])); p+=rng.exponential(2.9-1.7*k)+.5
m.bed(source("rainforest",80,3,2200,9000),206,-52,16,26)
# --- 4 the hilltop
m.bed(source("wind",84,1,150,1100),216,-40,8,18)
# --- music. G is 396 Hz and is in every chord: E minor in the fog, G major at sunrise.
A4=396*2**(2/12); N=dict(C=-9,Cs=-8,D=-7,Ds=-6,E=-5,F=-4,Fs=-3,G=-2,Gs=-1,A=0,As=1,B=2)
f=lambda s:A4*2**(N[s[:-1]]/12+int(s[-1])-4)
Em=["E2","B2","G3","B3"];C=["C3","G3","B3","E4"];Am=["A2","E3","G3","C4"];Dsus=["D3","A3","G3","D4"];G=["G2","D3","G3","B3","D4"];G9=["G2","D3","A3","B3","G4"];Cadd=["C3","G3","D4","E4","G4"];Ds=["D3","A3","D4","G4"]
for c,a,b,g,br in ((Em,1,30,-42,1.8),(C,24,50,-41,2),(Em,44,70,-41,2),(Am,64,86,-40,2),(Em,80,104,-38,2),(Am,99,121,-38,2),(C,116,136,-38,2.3),(Dsus,131,152,-39,2.3),
 (Em,147,170,-41,2.2),(C,165,187,-40,2.5),(Am,182,203,-40,2.6),(Dsus,198,223,-38,3),(G,218,240,-34,4),(Cadd,235,253,-34,4),(Em,248,262,-35,3.5),(Ds,257,268,-35,4),(G9,263,283,-34,4),(G,278,300,-36,3.2)): m.chord([f(x) for x in c],a,b,g,5,6,br)
for s,at,v in (("E3",5.6,.5),("G4",7,.35),("B3",15,.4),("G4",21.3,.6),("E4",22.6,.4),("G4",29.2,.55),("G4",34.3,.6),("B4",35.7,.5),("G4",42,.5),("B4",43.4,.5),("E4",52.5,.45),("G4",54.5,.5),("B3",63,.45),("E4",65,.5),("G4",68,.5),
 *[(x,78+i*3.1,.34) for i,x in enumerate(("E2","B2","E2","B2","E2","B2","E2","A2","E2","A2","E2","A2"))],("B3",91,.5),("C4",93,.5),("B3",98.5,.45),("G4",109.5,.5),("A4",111.2,.45),("G4",116.3,.55),("B4",122.6,.6),("A4",125.5,.5),("G4",128,.5),("D4",131,.5),("E4",140,.5),("G4",142,.5),
 *[(x,150.5+i*1.55,.34+.0035*i) for i,x in enumerate("E3 B3 G4 B3 E3 B3 G4 B3 E3 B3 G4 B3 C3 G3 E4 G3 C3 G3 E4 B3 C3 G3 E4 G3 A2 E3 C4 E3 A2 E3 G4 E3 A2 E3 C4 E3 D3 A3 G4 A3 D3 A3 G4 A3 D3 A3".split())],
 # the whole view: the same little tune as in the street, now in a major key and answered
 ("G3",221.5,.7),("D4",221.5,.5),("B4",228.3,.75),("A4",229.8,.6),("G4",231.3,.7),("D5",235.6,.75),("B4",237,.6),("G4",246.8,.7),("B4",248.2,.7),("D5",249.6,.8),("E5",251,.55),("D5",258.6,.6),("B4",260,.6),("A4",261.3,.5),("G4",264.4,.85),("D4",264.4,.5),("B4",267,.55),("G4",275,.5),("A4",276.6,.5),("B4",278,.55),("G4",285,.55),("D4",287,.4),("G3",290,.45)): m.note(f(s),at,v,rng.uniform(-.25,.25),7,-26)
for s,a,b in (("G5",226,246),("B5",238,258),("D5",262,290)): m.chord([f(s)],a,b,-47,6,8,1.5)
m.finish("future","one-step-of-light",V,"lines-future.json",duck=.38,fade=(287,299.5))
