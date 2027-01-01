# The Long Way to Sleep: bedroom rain → night train → cabin fire → boat under the stars.
from kit import *
m=Mix(300); t=m.t
V=dict(a1=2.5,a2=7,a3=16,a4=23.5,a5=33,a6=45,a7=57,b1=70.5,b2=80.5,b3=89.5,b4=101.5,b5=113,b6=124,b7=137.5,c1=155,c2=167.5,c3=181,c4=196,c5=208,d1=221,d2=229.5,d3=240.5,d4=250.5,d5=259.5,d6=268.5,d7=276.5)
# --- 1 rain on the bedroom window, heard from the pillow
L=82; q=np.arange(L*SR)/SR
def track(d): # how loud the wheels are at this point along the rail: two pairs of knocks
    return sum(np.exp(-((d%1)-o)**2/(2*.012**2)) for o in (.10,.19,.50,.59))
PER=2.15 # seconds for one rail length at full speed
pulse=1-.0*q+ (smooth(54,72,q)*1.6)*np.minimum(track(q/PER),1)
m.bed(source("rain",L,2,160,2300),0,-33,3,17,shape=pulse)
m.bed(source("rain",L,9,2000,7500),0,-46,3,22)
p=.6
while p<74:
    k=smooth(50,70,p); # drops on the glass, sliding into the beat of the wheels
    if rng.random()<k: p2=np.ceil(p/PER)*PER-PER+PER*rng.choice([.10,.19,.50,.59]); at=p2 if p2>p-PER else p
    else: at=p
    n=int(.09*SR); w=np.arange(n)/SR; f=rng.uniform(700,2300); d=np.sin(2*np.pi*f*w)*np.exp(-w*rng.uniform(70,130))*np.minimum(w*3000,1)
    m.add(d,max(at,0),-44+rng.uniform(-9,3),rng.uniform(-.7,.7),send=-10); p+=rng.exponential(.3)
# --- 2 the night train
A,B=56,153; L=B-A; q=np.arange(L*SR)/SR; speed=1-smooth(131-A,150-A,q)*.995; dist=np.cumsum(speed)/SR/PER+A/PER
on=smooth(0,18,q)*(.15+.85*speed)*(1-smooth(L-4,L,q))
m.add(noise(L,45,190)*(on*(1+.25*np.sin(dist*2*np.pi)))[:,None],A,-34)
m.add(noise(L,190,800)*(on*speed)[:,None],A,-42)
for o,g in ((.10,1),(.19,.8),(.50,.75),(.59,.6)):
    c=np.floor(dist-o); hits=np.where(np.diff(c)>0)[0]
    for h in hits:
        n=int(.3*SR); w=np.arange(n)/SR; s=speed[h]
        k=(unit(band(rng.standard_normal(n),90,420,1))*np.exp(-w*24)*1.1+unit(band(rng.standard_normal(n),500,1500,1))*np.exp(-w*60)*.22+np.sin(2*np.pi*72*w)*np.exp(-w*16)*.7)*np.minimum(w*700,1)
        m.add(k,A+h/SR,-31+20*np.log10(g*on[h]*(.35+.65*s)+1e-4),.1*np.sign(.3-o),send=-14)
for at,d in ((99,-1),(118.5,1),(130,-1)): # a light goes by
    q2=np.arange(5*SR)/SR; m.add(pan(noise(5,300,1500),d*(1-2*smooth(1,4,q2)))*(np.exp(-((q2-2.4)/.8)**2))[:,None],at,-41)
q2=np.arange(4*SR)/SR; m.add(noise(4,900,4500)*(np.minimum(q2*3,1)*np.exp(-q2*1.5))[:,None],149.6,-45,send=-12) # it stops
# --- 3 the forest, then the cabin
m.bed(source("wind",90,3,90,900),140,-40,10,25)
for i,at in enumerate((151.4,152.3,153.3,154.3)): m.add(step("leaves"),at,-38,(-1)**i*.12,send=-12)
def crickets(sec):
    q=np.arange(int(sec*SR))/SR; o=np.zeros((len(q),2))
    for f,r,ph,pn in ((4180,.83,0,-.6),(4420,.71,1.7,.5),(3950,.57,3,.1)): o+=pan(np.sin(2*np.pi*f*q)*np.clip(np.sin(2*np.pi*r*q+ph),0,1)**3*(.5+.5*np.sin(2*np.pi*27*q))**2,pn)
    return o
m.bed(crickets(40),142,-53,8,22)
L=82; q=np.arange(L*SR)/SR; burn=smooth(0,9,q)*(1-smooth(52,76,q)) # the fire, 157 to 239
m.add(noise(L,60,330)*(burn*wander(L,1.7,.5,1.2))[:,None],157,-36); m.add(noise(L,400,1800)*(burn*wander(L,4,.2,1.1))[:,None],157,-47)
p=0
while p<80:
    k=burn[int(p*SR)]
    if rng.random()<k:
        big=rng.random()<.1; n=int((.07 if big else .025)*SR); w=np.arange(n)/SR
        c=unit(band(rng.standard_normal(n),500 if big else 1200,3200 if big else 7000,1))*np.exp(-w*(60 if big else 220))*np.minimum(w*6000,1)
        m.add(c,157+p,(-33 if big else -42)+rng.uniform(-9,2),rng.uniform(-.5,.5),send=-9)
    p+=rng.exponential(.14)
# --- 4 a small boat on a still lake
L=84; q=np.arange(L*SR)/SR
m.bed(source("waves",L,5,110,520),216,-41,12,26,shape=.55+.45*np.sin(2*np.pi*q/9.5)); m.bed(crickets(70),226,-60,12,30)
p=222.
while p<284:
    n=int(.9*SR); w=np.arange(n)/SR; y=np.zeros(n) # water against the boat
    for _ in range(4):
        a=rng.uniform(0,.5); f=rng.uniform(260,520); u=np.clip(w-a,0,None); y+=np.sin(2*np.pi*(f*u+260*u*u))*np.exp(-u*17)*np.minimum(u*120,1)*rng.uniform(.4,1)
    m.add(y,p,-45-smooth(250,284,p)*8,rng.uniform(-.4,.4),send=-6); p+=rng.uniform(3.2,6)
# --- music. B is 481.5 Hz (half of 963) and is in every chord.
A4=481.5*2**(-2/12); N=dict(C=-9,Cs=-8,D=-7,Ds=-6,E=-5,F=-4,Fs=-3,G=-2,Gs=-1,A=0,As=1,B=2)
f=lambda s:A4*2**(N[s[:-1]]/12+int(s[-1])-4)
E9=["E2","B2","Gs3","B3","Fs4"];Cs7=["Cs3","Gs3","B3","E4"];A9=["A2","E3","B3","Cs4"];Bs=["B2","Fs3","B3","E4"]
for c,a,b,g in ((E9,4,28,-41),(Cs7,23,46,-41),(A9,41,64,-40),(E9,59,86,-39),(Cs7,81,103,-38),(A9,98,120,-38),(Bs,115,136,-39),(E9,131,158,-39),(A9,153,178,-38),(E9,173,198,-37),(Cs7,193,216,-38),(A9,211,236,-39),(E9,231,262,-40),(["E2","B2","E3","B3"],256,299,-42)): m.chord([f(x) for x in c],a,b,g,6,7,2.6)
for s,at,v in (("B4",5.5,.5),("Gs4",13,.5),("Fs4",21,.5),("E4",29,.6),("B4",39,.45),("A4",42,.45),("E4",51.5,.6),
 # the train: one small rising figure, in time with the wheels
 *[(x,76.25+i*PER*2+j*PER*.5,.42-.05*j) for i,ch in enumerate((("E3","B3","Gs4"),("E3","B3","Fs4"),("Cs3","Gs3","E4"),("Cs3","B3","E4"),("A2","E3","Cs4"),("A2","E3","B3"),("E3","B3","Gs4"),("Cs3","Gs3","E4"),("A2","E3","Cs4"),("B2","Fs3","E4"),("B2","Fs3","Ds4"),("E3","B3","E4"))) for j,x in enumerate(ch)],
 ("Gs4",146,.4),("E4",152,.45),("B3",162,.5),("Cs4",164.6,.5),("E4",174.5,.55),("Gs4",177,.45),("Fs4",189,.5),("E4",192,.5),("B3",203,.5),("A3",216,.5),
 ("B4",226,.45),("Gs4",235,.45),("Fs4",238,.38),("E4",246,.42),("B3",255,.4),("E4",264,.32),("B3",273,.28),("E3",282,.3)): m.note(f(s),at,v,rng.uniform(-.25,.25),7.5,-27)
m.finish("sleep","the-long-way-to-sleep",V,"lines-sleep.json",shape=dict(d3=.92,d4=.84,d5=.74,d6=.62,d7=.5),fade=(278,299))
