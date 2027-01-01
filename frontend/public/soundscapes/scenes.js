// The moving pictures for the soundscapes page: one small WebGL shader per
// setting. Each scene gets the sound's own clock (t), how far through the
// setting it is (p, 0 to 1) and one value of its own (a), so picture and
// sound stay together. No fast flashes anywhere.
const COMMON = `precision highp float;uniform vec2 R;uniform float t,p,a,alpha,dark;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.));}
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
// A hand lantern: glass, flame, cap and handle. lit: how strongly it glows.
vec3 lantern(vec2 q,vec2 c,float lit,vec3 col){vec2 d=q-c;float fl=.93+.07*n(vec2(t*3.,1.));
 col+=vec3(1.,.62,.26)*lit*fl*(.040/(dot(d,d)*26.+.075)+.10*exp(-dot(d,d)*9.));
 float g=box(d,vec2(.040,.055),.012),f=length(d*vec2(1.5,.8)+vec2(.004*sin(t*2.3),.008));
 vec3 glass=mix(vec3(1.,.66,.28),vec3(1.,.93,.72),smoothstep(.035,.006,f))*(.45+.75*smoothstep(.06,.0,f));
 col=mix(col,mix(col,glass*(.35+.65*lit),.92),smoothstep(.003,-.003,g));
 float m=min(min(box(d-vec2(0,.066),vec2(.034,.012),.006),box(d+vec2(0,.064),vec2(.048,.010),.004)),min(abs(length((d-vec2(0,.085))*vec2(1.,.85))-.042)-.0028+step(d.y,.080)*9.,min(abs(abs(d.x)-.040)-.0028+step(.055,abs(d.y))*9.,9.)));
 return mix(col,vec3(.055,.045,.05)+vec3(.20,.11,.04)*lit*smoothstep(.02,-.05,d.y-.05),smoothstep(.0025,-.0015,m));}
vec3 scene(vec2 q);
void main(){vec2 q=(gl_FragCoord.xy-.5*R)/R.x;vec3 c=scene(q);c*=dark*(1.-.55*dot(q*vec2(1.,.55),q*vec2(1.,.55)));
 c+=(h1(gl_FragCoord.xy+fract(t))-.5)/200.;gl_FragColor=vec4(pow(max(c,0.),vec3(.95)),alpha);}
`;

export const SCENES = {
  // Rain on a bedroom window; street lights blur behind it. a: how far the lights have begun to slide (the train).
  rain: `
vec3 lights(vec2 q){vec3 c=mix(vec3(.050,.064,.115),vec3(.075,.090,.155),smoothstep(-.9,.9,q.y));q.x+=a;
 for(int i=0;i<20;i++){float f=float(i);vec2 h=vec2(h1(vec2(f,3.)),h1(vec2(f,8.)));vec2 o=vec2(mod(h.x*1.9+f*.37+q.x*0.,1.9)-.95,-.62+h.y*h.y*1.25);vec2 d=q-o;d.x=mod(d.x+.95,1.9)-.95;
  float r=.045+.075*h1(vec2(f,5.)),s=smoothstep(r,r*.72,length(d));float pick=h1(vec2(f,11.));
  vec3 k=pick<.55?vec3(1.,.66,.30):pick<.75?vec3(.95,.34,.25):vec3(.45,.68,.95);c+=k*s*(.22+.34*h1(vec2(f,2.)))*(.75+.25*smoothstep(0.,r,length(d)));}
 return c;}
float drops(vec2 q){float m=0.;
 vec2 g=q*26.,i=floor(g),f=fract(g)-.5;float h=h1(i);vec2 o=(vec2(h1(i+7.),h1(i+3.))-.5)*.6;float life=fract(t*.035+h);m+=smoothstep(.07+.22*h1(i+9.),.02,length(f-o))*smoothstep(1.,.55,life)*smoothstep(0.,.08,life)*step(.35,h);
 for(int k=0;k<2;k++){float fk=float(k),sc=5.5+fk*3.5;vec2 u=q*vec2(sc,sc*.36)+fk*3.7;float col=floor(u.x);u.y+=h1(vec2(col,fk))*9.+t*(.035+.022*h1(vec2(col,4.)));vec2 id=vec2(col,floor(u.y)),s=fract(u)-.5;
  float e=h1(id+1.3),x=(h1(id)-.5)*.55+.05*sin(s.y*11.+e*9.),ti=fract(t*.05+e),y=.38-.76*smoothstep(0.,1.,ti)*(.8+.2*sin(ti*20.));
  float d=length((s-vec2(x,y))*vec2(1.,2.8));m+=smoothstep(.17,.05,d)*step(.3,e);
  float tr=smoothstep(.055,.015,abs(s.x-x))*smoothstep(y,y+.04,s.y)*smoothstep(.5,y,s.y);float bead=smoothstep(.10,.02,length((vec2(s.x-x,fract(s.y*7.)-.5))*vec2(1.,.42)));m+=(tr*.25+bead*smoothstep(y,y+.05,s.y)*smoothstep(.5,y,s.y)*.7)*step(.3,e);}
 return m;}
vec3 scene(vec2 q){float e=.0035,m=drops(q);vec2 g=vec2(drops(q+vec2(e,0))-m,drops(q+vec2(0,e))-m);
 vec3 c=lights(q+g*.50);c+=vec3(.60,.70,.90)*max(0.,dot(g,vec2(-.5,.8)))*.34;c*=1.-.28*clamp(length(g),0.,1.);c*=.90+.16*fbm(q*5.);
 float bar=min(abs(q.x+.012),abs(q.y-.30));c=mix(c,vec3(.016,.018,.032)+vec3(.05,.05,.07)*smoothstep(.011,.017,bar),smoothstep(.021,.016,bar));
 float sill=smoothstep(-.80,-.815,q.y);c=mix(c,vec3(.02,.02,.034),sill);return c;}`,

  // The window of a night train. a: distance travelled.
  train: `
float ridge(float x,float s){return fbm(vec2(x*s,s))*.5+.25*n(vec2(x*s*2.3,4.));}
float pines(float x,float k){float i=floor(x),f=fract(x)-.5,h=h1(vec2(i,k));float w=.34+.3*h;return (.35+.65*h)*max(0.,1.-abs(f)/w*(1.+.10*sin(abs(f)*34.)*step(.03,abs(f))));}
vec3 scene(vec2 q){vec2 u=q;u.y+=.0025*sin(a*9.)*step(.01,1.-p);
 vec3 c=mix(vec3(.15,.19,.33),vec3(.030,.043,.110),smoothstep(-.12,.62,u.y));
 vec2 mo=u-vec2(.19,.40);c+=vec3(.75,.80,.95)*(smoothstep(.052,.047,length(mo))*(.72+.2*fbm(mo*40.))+.016/(dot(mo,mo)*18.+.05)*.32);
 float cl=fbm(vec2(u.x*2.2+a*.03,u.y*6.));c+=vec3(.13,.15,.23)*smoothstep(.45,.8,cl)*smoothstep(-.1,.3,u.y)*.7;
 vec2 sg=floor((u+vec2(a*.004,0.))*95.);c+=vec3(.7,.75,.9)*step(.992,h1(sg))*.5*smoothstep(.05,.3,u.y)*(1.-smoothstep(.45,.6,cl))*smoothstep(.5,.2,length(fract((u+vec2(a*.004,0.))*95.)-.5));
 float r1=-.10+.26*ridge(u.x+a*.05,1.7);c=mix(c,vec3(.062,.082,.155),smoothstep(.004,-.004,u.y-r1));
 float r2=-.20+.20*ridge(u.x+a*.14+7.,2.6);c=mix(c,vec3(.036,.05,.10),smoothstep(.004,-.004,u.y-r2));
 // a village, far off: a few warm windows
 vec2 vg=vec2((u.x+a*.14+7.)*34.,(u.y-r2+.035)*70.);c+=vec3(1.,.66,.3)*step(.93,h1(floor(vec2(vg.x,1.))))*smoothstep(.45,.1,length(fract(vg)-.5))*step(0.,vg.y)*step(vg.y,1.)*.55;
 float x3=(u.x+a*.55)*7.,r3=-.36+.17*max(pines(x3,1.),pines(x3*1.37+.4,2.)*.85)+.04*n(vec2(x3*.4,2.));c=mix(c,vec3(.022,.033,.068),smoothstep(.006,-.006,u.y-r3));
 float sp=1.-smoothstep(.86,1.,p),x4=(u.x+a*2.1)*1.7,bl=mix(.006,.06,sp),r4=-.62+.62*pines(x4,5.)*step(.45,h1(vec2(floor(x4),6.)));c=mix(c,vec3(.007,.011,.026),smoothstep(bl,-bl,u.y-r4)*(.95-.25*sp));
 // a light goes by, three times
 for(int i=0;i<3;i++){float at=i==0?101.4:i==1?120.9:132.4,w=(t-at)*.85;vec2 d=u-vec2(i==1?-w:-w,-.19-.04*float(i));c+=vec3(1.,.70,.36)*(.0030/(d.x*d.x*1.6+d.y*d.y*2.2+.0035))*exp(-w*w*1.3)*.70;}
 // the last of the rain, blown along the glass
 vec2 rs=mat2(.90,.43,-.43,.90)*u*vec2(7.,60.);float st=step(.80,h1(floor(rs+vec2(t*.9*h1(vec2(floor(rs.y),1.)),0.))));c+=vec3(.5,.58,.75)*st*smoothstep(.5,.1,abs(fract(rs.y)-.5))*.09*(1.-smoothstep(.15,.55,p));
 // the lamp behind you, in the glass
 vec2 lp=u-vec2(-.27,.36);c+=vec3(1.,.62,.30)*(.0042/(dot(lp,lp)+.018))*.34;
 // the carriage around the window
 float f=box(q-vec2(0.,.06),vec2(.43,.66),.085);vec3 wall=vec3(.060,.038,.036)*(1.1+.25*n(vec2(q.x*3.,q.y*150.)))+vec3(.20,.105,.050)*smoothstep(.5,-.7,length(q-vec2(-.35,.55)));
 wall=mix(wall,vec3(.17,.10,.06),smoothstep(.030,.020,f)*.7);wall*=.55+.45*smoothstep(.0,.02,f);float bk=-.70+.05*sin(q.x*3.+1.)+.02*fbm(q*6.);
 c=mix(c,wall,smoothstep(-.003,.003,f));vec3 wool=vec3(.15,.085,.085)*(.55+.6*fbm(q*vec2(9.,16.)))*(.7+.3*sin(q.x*170.)*sin(q.y*170.));return mix(c,wool,smoothstep(.02,-.03,q.y-bk));}`,

  // The fire in the cabin. a: how well it burns, 1 to 0.
  cabin: `
vec3 scene(vec2 q){vec2 u=q-vec2(0.,-.18);float fk=.90+.10*n(vec2(t*1.7,2.))-.04*n(vec2(t*4.,7.)),b=a;
 // stone around the hearth
 vec2 g=q*vec2(5.,9.);g.x+=.5*mod(floor(g.y),2.)+.12*n(g);vec2 id=floor(g),f=fract(g)-.5;float st=box(f,vec2(.46,.44),.14);
 vec3 c=vec3(.085,.066,.064)*(.65+.6*h1(id)+.35*fbm(q*22.));c*=.35+.65*smoothstep(.02,-.05,st);
 float warm=(.16+.84*b)*fk;c+=c*vec3(3.4,1.5,.5)*warm*exp(-dot(u,u)*3.6);
 // the opening, an arch
 vec2 o=u-vec2(0.,.02);float ar=o.y>0.?length(o*vec2(1.,.92))-.315:max(abs(o.x)-.315,-o.y-.27);
 vec3 in_=vec3(.020,.010,.010)+vec3(.19,.055,.014)*warm*exp(-dot(u+vec2(0,.1),u+vec2(0,.1))*9.)*(.7+.5*fbm(u*12.));
 // flames
 vec2 w=u+vec2(0.,.19);float s=0.;for(int i=0;i<3;i++){float fi=float(i);vec2 v=w-vec2((fi-1.)*.085,0.);float hgt=(.21+.07*n(vec2(t*.8,fi*5.))-.035*abs(fi-1.))*(.25+.75*b);
  v.x+=(n(vec2(v.y*7.-t*1.15,fi*9.+t*.13))-.5)*.16*smoothstep(0.,.22,v.y);float y=v.y/hgt,wd=.090*pow(max(0.,1.-y),.75)*smoothstep(-.12,.18,y)+.0001;s+=smoothstep(1.,.05,abs(v.x)/wd)*step(0.,y+.1)*step(y,1.)*(1.-.45*y);}
 s*=.50+.85*fbm(vec2(w.x*13.,w.y*9.-t*1.45));s*=smoothstep(0.,.16,b);
 in_+=mix(vec3(.95,.20,.03),vec3(1.,.72,.26),smoothstep(.25,1.2,s))*smoothstep(.02,.9,s)*1.15*fk;
 // logs and embers
 for(int i=0;i<3;i++){vec2 A=i==0?vec2(-.20,-.215):i==1?vec2(.19,-.222):vec2(-.10,-.172),B=i==0?vec2(.16,-.195):i==1?vec2(-.11,-.178):vec2(.17,-.150);float d=seg(u,A,B)-.027;float em=fbm(u*vec2(46.,30.)+float(i)*4.+vec2(0.,t*.05));
  vec3 lg=vec3(.040,.022,.018)+vec3(1.,.30,.06)*smoothstep(.47,.72,em)*(.28+.60*sqrt(b))*(.85+.15*sin(t*.7+float(i)*2.))*smoothstep(.0,-.02,d+.004)+vec3(.35,.13,.04)*warm*smoothstep(-.014,.0,d)*.6;in_=mix(in_,lg,smoothstep(.003,-.003,d));}
 float bed=smoothstep(.035,0.,abs(u.y+.252))*smoothstep(.27,.15,abs(u.x));in_+=vec3(1.,.26,.05)*bed*smoothstep(.4,.75,fbm(u*vec2(38.,60.)+t*.03))*(.25+.55*sqrt(b));
 c=mix(c,in_,smoothstep(.004,-.004,ar));c=mix(c,c*.35,smoothstep(.03,.0,abs(ar))*.8);
 // sparks going up
 for(int i=0;i<7;i++){float fi=float(i),l=fract(t*.13+h1(vec2(fi,2.)));vec2 sp=vec2((h1(vec2(fi,floor(t*.13+h1(vec2(fi,2.)))))-.5)*.26+.03*sin(l*9.+fi),-.12+l*.38);c+=vec3(1.,.5,.15)*smoothstep(.0045,.0008,length(u-sp))*(1.-l)*b;}
 // the mantel, and the floor you are lying on
 float mt=box(q-vec2(0.,.285),vec2(.47,.030),.006);c=mix(c,vec3(.10,.055,.032)*(.7+.6*n(vec2(q.x*5.,q.y*120.)))*(.5+1.4*warm*exp(-dot(u-vec2(0,.4),u-vec2(0,.4))*4.)),smoothstep(.004,-.004,mt));
 float fl=-.465;if(q.y<fl){float z=.16/(fl-q.y+.10);vec2 w2=vec2(q.x*z*3.4,z*3.);float pl=abs(fract(w2.x)-.5);vec3 wd=vec3(.085,.046,.028)*(.6+.5*h1(vec2(floor(w2.x),1.))+.5*n(vec2(w2.x*9.,w2.y*3.)));wd*=.45+.55*smoothstep(.5,.46,pl);
  float gl=exp(-q.x*q.x*9.)*exp((q.y-fl)*3.2);c=wd*(.35+warm*3.4*gl*vec3(1.5,.85,.42))+vec3(.9,.34,.08)*warm*gl*.10*(.6+.6*n(vec2(q.x*26.,q.y*9.-t*.2)));}
 return c;}`,

  // A small boat on a still lake. a: how far it has drifted.
  lake: `
vec3 sky(vec2 u,float soft){vec3 c=mix(vec3(.070,.095,.175),vec3(.012,.018,.052),smoothstep(0.,.75,u.y));vec2 v=u+vec2(a*.10,0.);
 float band=exp(-pow((v.x*.62-v.y*.55+.28-a*.06)*3.1,2.));c+=vec3(.20,.21,.32)*band*(.22+.75*smoothstep(.35,.8,fbm(v*5.5)))*.62;
 for(int k=0;k<3;k++){if(soft>1.5&&k==2)break;float s=k==0?16.:k==1?34.:66.;vec2 g=v*s+float(k)*17.,i=floor(g),f=fract(g)-.5;float h=h1(i);vec2 o=(vec2(h1(i+2.),h1(i+5.))-.5)*.7;float tw=.72+.28*sin(t*(.5+h*1.2)+h*40.);float b=(k==0?.9:k==1?.55:.34)*step(k==0?.80:k==1?.72:.60-.22*band,h);c+=mix(vec3(.75,.84,1.),vec3(1.,.90,.76),h1(i+9.))*b*tw*smoothstep((k==0?.10:k==1?.13:.19)*soft,0.,length((f-o)*vec2(1.,1./(1.+(soft-1.)*1.6))));}
 return c;}
vec3 scene(vec2 q){float rl=.011*sin(t*.55);q=mat2(cos(rl),-sin(rl),sin(rl),cos(rl))*q;q.y+=.006*sin(t*.8);float hz=.02;vec3 c;
 float sh=.045+.075*fbm(vec2((q.x+a*.16)*3.,1.))+.018*n(vec2((q.x+a*.16)*26.,3.));
 if(q.y>hz){c=sky(vec2(q.x,q.y-hz),1.);c=mix(c,vec3(.011,.016,.036),smoothstep(.003,-.003,q.y-hz-sh));c+=vec3(.07,.09,.15)*exp(-abs(q.y-hz)*34.)*.7;}
 else{float d=hz-q.y,z=.10/(d+.012);vec2 rp=vec2(n(vec2(q.x*z*9.,z*13.-t*.22))-.5,n(vec2(q.x*z*6.+4.,z*16.+t*.17))-.5);vec2 m=vec2(q.x+rp.x*.035*(d*2.+.2),d*1.02+rp.y*.085*(d+.12));
  c=sky(m,2.)*.60;c=mix(c,vec3(.008,.012,.028),smoothstep(.012,-.012,m.y-sh)*.92);c*=vec3(.82,.92,1.05);c+=vec3(.10,.13,.20)*smoothstep(.30,.5,rp.y)*.35;c+=vec3(.07,.09,.15)*exp(-d*30.)*.6;}
 // the front of the boat, wide around you, seen from where you lie
 float by=q.y+.93,tp=.37,k=clamp(by/tp,0.,1.),wv=.66*pow(1.-k,.62)*(1.-.10*k);float hull=abs(q.x)-wv;if(by<tp+.01){
  vec3 wd=vec3(.105,.076,.066)*(.50+.45*n(vec2(q.x*5.,by*26.))+.25*n(vec2(q.x*40.,by*70.)));float side=smoothstep(-.16,-.04,hull);wd*=mix(.42,.80,side);wd*=.80+.20*smoothstep(.0,.06,abs(fract((abs(q.x)+by*.35)*9.)-.5));
  float rim=smoothstep(-.036,-.030,hull);wd=mix(wd,vec3(.170,.135,.125)*(.7+.4*n(vec2(q.x*30.,by*14.)))+vec3(.06,.08,.13)*smoothstep(-.014,-.002,hull),rim);
  float seat=box(vec2(q.x,by-.115),vec2(.58,.034),.008);wd=mix(wd,wd*.45,smoothstep(.05,.0,seat)*(1.-rim));wd=mix(wd,vec3(.150,.112,.098)*(.6+.5*n(vec2(q.x*6.,by*110.)))+vec3(.05,.065,.10)*smoothstep(.024,.034,by-.115),smoothstep(.003,-.003,seat)*(1.-rim));
  c=mix(c,wd,smoothstep(.003,-.003,hull));}
 return c;}`,

  // A foggy street and a lantern that shows one step. a: how far you have walked.
  fog: `
vec3 scene(vec2 q){float bob=.006*abs(sin(a*3.1416)),hz=.10;vec2 L=vec2(.17+.006*sin(a*3.1416),-.20+bob);
 float drift=fbm(vec2(q.x*2.1-t*.035,q.y*3.2+t*.012)+fbm(q*3.+t*.03));
 vec3 fogc=mix(vec3(.060,.074,.105),vec3(.120,.135,.170),drift);vec3 c=fogc*(.75+.4*smoothstep(-.3,.7,q.y));
 // houses, only just there
 for(int i=0;i<4;i++){float fi=float(i),z=1.-fract(fi*.25+a*.022),s=mix(.16,1.,pow(1.-z,1.6)),sd=mod(fi,2.)<1.?-1.:1.;float ex=(q.x*sd-.135*s*2.1);float top=hz+(.30+.20*h1(vec2(fi,floor(fi*.25+a*.022))))*s*1.7;
  float m=smoothstep(0.,.02,ex)*smoothstep(.02,-.02,q.y-top)*smoothstep(.0,.25,1.-z)*.42;c=mix(c,vec3(.034,.040,.062),m);
  vec2 wn=vec2(ex/s*7.,(q.y-hz)/s*6.);vec2 wf=fract(wn)-.5;float lit=step(.84,h1(floor(wn)+fi*7.+floor(fi*.25+a*.022)*3.));c+=vec3(.9,.58,.28)*lit*smoothstep(.30,.10,max(abs(wf.x),abs(wf.y)*.8))*m*.34*step(0.,wn.x)*step(.5,wn.y);}
 // a street lamp far ahead
 for(int i=0;i<2;i++){float fi=float(i),z=1.-fract(.3+fi*.5+a*.018),s=mix(.10,.95,pow(1.-z,2.));vec2 o=q-vec2((mod(fi,2.)<1.?-1.:1.)*.31*s*1.2,hz+.34*s*1.4);c+=vec3(.95,.74,.46)*(.0042*s/(dot(o,o)+.006*s+.0006))*.42*smoothstep(0.,.2,1.-z)*smoothstep(0.,.25,z);}
 // the ground
 if(q.y<hz){float d=hz-q.y,z=.34/d;vec2 g=vec2(q.x*z*4.1,z*3.5+a*1.9);g.x+=.5*mod(floor(g.y*2.),2.);vec2 cs=vec2(g.x*2.,g.y*2.),id=floor(cs),f=fract(cs)-.5;float bx=box(f,vec2(.45,.43),.20);float k=h1(id);
  float top=smoothstep(.03,-.14,bx);vec3 stn=vec3(.20,.19,.20)*(.55+.55*k+.30*(n(cs*7.)-.5))*(.22+.78*top);
  vec2 lp=(q-vec2(.06,-.50))*vec2(1.,1.75);float pool=exp(-dot(lp,lp)*11.);float gl=smoothstep(.10,-.22,length(f-vec2(.10,.16))-.14)*top;
  vec3 lit=stn*(vec3(1.,.66,.34)*pool*4.2+vec3(.10,.12,.17))+vec3(1.,.70,.38)*gl*pool*.20;c=mix(lit,c,clamp(exp(-d*4.2)*1.05,0.,1.));}
 c+=vec3(.50,.31,.14)*exp(-dot(q-L,q-L)*5.)*(.25+.55*drift)*.55;
 c=mix(c,fogc*1.15,smoothstep(.48,.85,fbm(vec2(q.x*1.5+t*.05,q.y*4.-t*.01)))*.42*(1.-.5*exp(-dot(q-L,q-L)*6.)));
 return lantern(q,L,1.,c);}`,

  // The wooden bridge, with the river underneath.
  bridge: `
vec3 scene(vec2 q){float bob=.006*abs(sin(a*3.1416)),hz=.13;vec2 L=vec2(.17+.006*sin(a*3.1416),-.20+bob);vec2 v=vec2(q.x,q.y-hz);
 float drift=fbm(vec2(q.x*2.4-t*.05,q.y*4.+t*.01));vec3 far=mix(vec3(.050,.066,.100),vec3(.105,.125,.165),drift);vec3 c=far*(.7+.5*smoothstep(-.1,.7,q.y));
 // dark trees on the other side, closer as you cross
 float r=.05+(.10+.16*p)*fbm(vec2(q.x*3.4,2.))+(.05+.05*p)*n(vec2(q.x*17.,1.));c=mix(c,vec3(.024,.034,.048),smoothstep(.02,-.02,v.y-r)*(.35+.45*p));
 float W=.62,E=1.55;
 if(v.y<0.){ // water, far below the boards
  float z=(E+1.5)/-v.y;vec2 w=vec2(v.x*z,z);float fl=w.x*.55+t*1.25;float f1=fbm(vec2(fl,w.y*.42)+.9*fbm(vec2(fl*.55-t*.3,w.y*.5)));float cr=smoothstep(.56,.80,f1),sh=smoothstep(.42,.60,f1)*(1.-cr);
  vec3 wt=vec3(.016,.030,.048)+vec3(.040,.070,.100)*sh+vec3(.30,.37,.43)*cr*.62;c=mix(wt,c,clamp(exp(v.y*7.5),0.,1.));
  float zb=E/-v.y;vec2 b=vec2(v.x*zb,zb+a*.95);if(abs(b.x)<W+.06){float pl=b.y*2.6,i=floor(pl),f=abs(fract(pl)-.5);float k=h1(vec2(i,3.));vec3 wd=vec3(.17,.125,.092)*(.5+.7*k)*(.66+.55*n(vec2(b.x*3.+k*9.,pl*9.)));wd*=smoothstep(.5,.435,f)*.88+.12;wd*=1.-.5*smoothstep(.02,.0,abs(abs(b.x)-W*.9)-.008)*step(f,.2);
   vec2 lp=(q-vec2(.06,-.50))*vec2(1.,1.75);float pool=exp(-dot(lp,lp)*11.);wd=wd*(vec3(1.,.66,.34)*pool*4.6+vec3(.12,.14,.19));c=mix(wd,c,clamp(exp(v.y*4.4),0.,1.));}}
 // the rails
 float z=W/max(abs(v.x),.0001),y=v.y*z+E;if(z<9.){float zz=z+a*.95;float w1=.045,post=smoothstep(.075,.055,abs(fract(zz*.62)-.5)/.62)*step(y,.98)*step(-.3,y);float ra=max(smoothstep(w1,w1*.7,abs(y-.97)),smoothstep(w1*.7,w1*.45,abs(y-.52)));float m=max(post,ra);
  float near=exp(-pow(length((q-L)*vec2(1.,.8)),2.)*7.);vec3 wd=vec3(.13,.095,.072)*(.6+.6*n(vec2(zz*5.,y*22.)))*(vec3(1.,.66,.34)*near*3.4*step(0.,v.x)+vec3(1.,.66,.34)*near*3.+vec3(.16,.19,.25));c=mix(c,mix(wd,far,clamp(1.-exp(-(z-.6)*.30),0.,1.)),m);}
 c+=vec3(.50,.31,.14)*exp(-dot(q-L,q-L)*5.)*(.2+.5*drift)*.5;
 return lantern(q,L,1.,c);}`,

  // Up through the trees, from night to first light.
  forest: `
vec3 scene(vec2 q){float d=smoothstep(.25,1.,p),bob=.006*abs(sin(a*3.1416)),hz=-.06;vec2 L=vec2(.17+.006*sin(a*3.1416),-.20+bob);
 vec3 lo=mix(vec3(.050,.078,.098),vec3(.80,.56,.42),d*d*.85),hi=mix(vec3(.014,.026,.046),vec3(.17,.26,.36),d);vec2 s=q-vec2(-.03,.06+.10*d);
 vec3 mist=mix(lo,hi,smoothstep(-.05,.75,length(s*vec2(1.,.8))));vec3 c=mist;
 // light between the trunks
 float ang=atan(s.y,s.x);c+=vec3(.9,.66,.42)*d*d*(.16*exp(-dot(s,s)*16.)+.05*smoothstep(.2,.9,n(vec2(ang*4.,t*.03)))*exp(-length(s)*2.2)*smoothstep(.02,.25,length(s)));
 if(q.y<hz+.02*sin(q.x*7.)){float dd=hz-q.y+.02,z=.30/dd;vec2 g=vec2(q.x*z*2.2,z*2.+a*1.0);float lf=fbm(g*5.),pth=smoothstep(.62,.28,abs(g.x+.22*sin(g.y*.6))*1.);vec3 gr=mix(vec3(.030,.044,.034),vec3(.100,.078,.060),pth)*(.45+1.1*lf);
  vec2 lp=(q-vec2(.06,-.50))*vec2(1.,1.75);float pool=exp(-dot(lp,lp)*10.)*(1.-.72*d);gr=gr*(vec3(1.,.66,.34)*pool*5.+mix(vec3(.25,.33,.42),vec3(1.5,1.25,1.1),d));c=mix(gr,mist,clamp(exp(-dd*4.6),0.,1.));}
 // trees, back to front, drifting past as you climb
 for(int i=0;i<7;i++){float ph=(float(i)+fract(a*.16))/7.,k=float(i)-floor(a*.16),sc=mix(.34,3.6,ph*ph*ph+.10*ph),fo=exp(-ph*3.1);float x=q.x/sc*3.4+h1(vec2(k,4.))*13.;x+=.05*(q.y/sc)*(h1(vec2(k,2.))-.5);float id=floor(x),f=fract(x)-.5;float h=h1(vec2(id,k)),o=(h-.5)*.55,w=(.045+.085*h1(vec2(id,k+9.)));
  float ed=abs(f-o+.012*n(vec2(q.y/sc*9.,id)))-w*(1.+.22*smoothstep(.1,-.5,(q.y-hz)/sc));float keep=step(.24,h1(vec2(id,k+5.)))*smoothstep(.0,.10,abs((id+.5+o-h1(vec2(k,4.))*13.)/3.4*sc)-.07*ph*3.);
  float bot=smoothstep(0.,.012,q.y-(hz-.33*ph*ph*sc*.55-.01));float m=smoothstep(.010/sc*1.5+.004,-.004,ed)*keep*bot*smoothstep(1.,.90,ph)*smoothstep(0.,.10,ph);
  float bark=.7+.5*n(vec2((f-o)*60.,q.y/sc*6.));vec3 tk=vec3(.020,.022,.024)*bark;tk+=vec3(.42,.25,.11)*bark*exp(-dot(q-L,q-L)*6.)*.50*(1.-.7*d)*ph;tk+=vec3(.55,.36,.25)*d*smoothstep(-.35*w,-w*1.,sign(s.x-.0)*(f-o))*.20;c=mix(c,mix(tk,mist,fo*.88),m);}
 // branches overhead
 float cn=fbm(vec2(q.x*5.,q.y*6.)+vec2(t*.012,a*.05)),cv=smoothstep(.50,.62,cn+(q.y-.55)*.62);c=mix(c,vec3(.014,.020,.022)+mist*.12,cv*.94);
 return lantern(q,L,1.-.62*d,c);}`,

  // The top of the hill at sunrise, and the whole road. a: how much of the road is lit.
  hill: `
float rd(float s){return .17*sin(s*5.6+.5)*(1.-s*.55)*(.35+.65*s*1.6);}
vec3 scene(vec2 q){float u_=smoothstep(0.,.75,p);float sy=mix(.02,.25,u_);vec2 sn=q-vec2(-.11,sy);
 vec3 c=mix(vec3(1.,.66,.38),vec3(.86,.48,.45),smoothstep(0.,.24,q.y-.04));c=mix(c,vec3(.38,.36,.56),smoothstep(.16,.52,q.y));c=mix(c,vec3(.13,.20,.40),smoothstep(.42,1.02,q.y));c*=mix(.52,1.,u_);
 float cl=fbm(vec2(q.x*2.3+t*.008,q.y*9.)),cb=smoothstep(.48,.74,cl)*smoothstep(.10,.34,q.y)*smoothstep(.95,.5,q.y);c=mix(c,mix(vec3(1.,.70,.52),vec3(.64,.42,.52),smoothstep(.2,.65,q.y)),cb*.55*(.5+.5*u_));
 float ds=length(sn);c+=vec3(1.,.70,.38)*(.020/(ds*ds*6.+.045))*(.35+.5*u_);c=mix(c,vec3(1.,.94,.78),smoothstep(.066,.060,ds));
 // ranges of hills in the haze
 for(int i=0;i<4;i++){float f=float(i),y=.085-.062*f+(.075+.012*f)*(fbm(vec2(q.x*(1.5+.55*f)+f*5.3,f))*2.-.95);vec3 k=mix(vec3(.80,.50,.44),vec3(.150,.170,.245),f/3.2)*mix(.55,1.,u_);float hz=exp(-(y-q.y)*15.);k=mix(k,vec3(1.,.72,.50)*mix(.5,.95,u_),hz*(.0+.10*(3.-f)));c=mix(c,k,smoothstep(.003,-.003,q.y-y));}
 // mist in the valley
 float mv=smoothstep(.085,.0,abs(q.y+.125+.02*sin(q.x*4.)))*(.35+.65*fbm(vec2(q.x*3.-t*.02,q.y*13.)));c=mix(c,vec3(.95,.74,.62)*mix(.5,.95,u_),mv*.62);
 // the near slope and the road, winding back down to where you began
 float ny=-.165+.040*sin(q.x*3.2+.6)+.014*fbm(vec2(q.x*9.,1.));if(q.y<ny+.01){float dep=clamp((ny-q.y)/.62,0.,1.);vec3 g=mix(vec3(.215,.190,.185),vec3(.066,.080,.084),smoothstep(0.,.75,dep))*(.72+.6*fbm(q*vec2(15.,38.)/(dep*1.3+.35)));g*=mix(.55,1.,u_);g+=vec3(.34,.19,.09)*u_*exp(-dep*5.)*.55;
  float s=dep,x=q.x-rd(s),w=mix(.005,.092,pow(s,1.35));g=mix(g,mix(vec3(.70,.50,.38),vec3(.34,.27,.24),s)*(.82+.3*n(q*vec2(60.,90.)))*mix(.55,1.,u_),smoothstep(w,w*.72,abs(x)));
  // every step you took, still glowing
  for(int i=0;i<16;i++){float fi=float(i),ps=pow((fi+.6)/16.,1.55)*.98;float on=smoothstep(fi/16.,fi/16.+.10,a);vec2 o=vec2(rd(ps)+(mod(fi,2.)<1.?-1.:1.)*mix(.0015,.030,ps),ny-ps*.62);vec2 e=(q-o)*vec2(1.,1.7);float sz=mix(.0000065,.00032,ps);g+=vec3(1.,.66,.30)*on*(sz/(dot(e,e)+sz*.9))*.85;}
  c=mix(c,g,smoothstep(.003,-.003,q.y-ny));}
 // grass at your feet
 float gx=q.x*58.,gh=-.735+.085*h1(vec2(floor(gx),1.))*(1.-abs(fract(gx+.25*sin(t*.5+q.x*5.)*(q.y+.80)*6.)-.5)*2.)+.045*h1(vec2(floor(gx*1.7),4.))*(1.-abs(fract(gx*1.7)-.5)*2.)+.03*sin(q.x*4.);c=mix(c,vec3(.034,.038,.045),smoothstep(.006,-.006,q.y-gh));
 return lantern(q,vec2(.29,-.665),.42-.22*u_,c);}`,
};
export const fragment = (name) => COMMON + SCENES[name];
