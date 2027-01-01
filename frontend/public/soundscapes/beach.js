// Low Tide's beach at night: the sea, toe marks in the sand and a day's
// writing that the seven waves wash away one line at a time.
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** Each wave: when it starts, breaks and has gone (seconds), as in the sound. */
export const WAVES = [[26.5, 32, 47], [58, 64, 71], [70.5, 77, 90], [89.5, 95.5, 109], [109, 121.5, 133], [143.5, 148.8, 158], [158.5, 162.6, 169]];
// Marks pressed in the sand: toes in the red channel, writing in green.
export function marks(){const m=document.createElement("canvas");m.width=1024;m.height=2048;const g=m.getContext("2d");g.fillStyle="#000";g.fillRect(0,0,1024,2048);g.globalCompositeOperation="lighter";
 let s=11;const r=()=>(s=(s*16807)%2147483647)/2147483647;
 const X=x=>x*1024-4000,Y=y=>y*2048,soft=(px,c)=>{g.shadowBlur=px*2;g.shadowColor=c;g.shadowOffsetX=4000;g.fillStyle=g.strokeStyle=c};
 for(const side of[-1,1]){const cx=.5+side*.19;
  // ball of the foot, faint, then five toes that have dug in and dragged back
  soft(26,"rgba(95,0,0,1)");g.beginPath();g.ellipse(X(cx+side*.01),Y(.455),118,62,side*.12,0,7);g.fill();
  const toes=[[-.104,.386,46,60],[-.032,.368,31,46],[.022,.373,28,42],[.071,.386,25,37],[.115,.404,22,32]];
  for(const[dx,y,w,h]of toes){const x=cx+side*dx;soft(9,"rgba(235,0,0,1)");g.beginPath();g.ellipse(X(x),Y(y),w,h,side*.12,0,7);g.fill();
   soft(7,"rgba(110,0,0,1)");g.beginPath();g.ellipse(X(x-side*.003),Y(y)+h*1.15,w*.62,h*.8,side*.1,0,7);g.fill();}}
 soft(3,"rgba(0,225,0,1)");g.lineCap="round";g.lineJoin="round";
 // Loops that look like handwriting but say nothing.
 for(let k=0;k<5;k++){const y0=Y(.555+k*.052);let x=190+r()*50-4000;const end=800-r()*190-4000;
  while(x<end){const n=2+Math.floor(r()*6);g.lineWidth=7+r()*2.5;g.beginPath();g.moveTo(x,y0+(x+3488)*-.03);
   for(let i=0;i<n;i++){const w=15+r()*13,t=r(),h=t>.75?-52:t<.14?34:-22-r()*9,b=y0+(x+3488)*-.03;g.bezierCurveTo(x+w*.1,b+h*.6,x+w*.55,b+h*1.25,x+w*.62,b+h*.3);g.bezierCurveTo(x+w*.6,b+9,x+w*.9,b+6,x+w,b-3);x+=w}
   g.stroke();x+=24+r()*16}}
 return m}
export const BEACH = `precision highp float;uniform vec2 R;uniform float t,reach,film,foam,wet,toe,dark,train,k0,k1,k2,k3,k4,edge0,alpha;uniform sampler2D M;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float keep(float y){return y<.535?0.:y<.585?k0:y<.637?k1:y<.689?k2:y<.741?k3:k4;}
float H(vec2 u){vec3 m=texture2D(M,vec2(u.x,u.y)).rgb;return -(m.r*toe+m.g*keep(u.y)*.62);}
float edge(float x){return reach+.030*sin(x*4.+t*.16)+.018*sin(x*9.5-t*.23+1.7)+.03*(fbm(vec2(x*5.,t*.10))-.5)+.008*(n(vec2(x*42.,t*.3))-.5);}
void main(){
 vec2 u=vec2(gl_FragCoord.x/R.x,1.-gl_FragCoord.y/R.y);float as=R.y/R.x;vec2 q=vec2(u.x,u.y*as);
 // keep the marks the same shape on any screen
 vec2 mu=vec2(u.x,.5+(u.y-.5)*as/2.);
 float e=.0022;float hh=H(mu);vec2 g=vec2(H(mu+vec2(e,0))-H(mu-vec2(e,0)),H(mu+vec2(0,e*.5))-H(mu-vec2(0,e*.5)));
 float grain=n(q*260.)*.6+n(q*520.)*.4;float rip=fbm(q*vec2(3.,10.)+vec2(0,2.));
 float lum=.37+.10*(rip-.5)+.085*(grain-.5);
 lum+=dot(g,vec2(-.30,-.60))*1.25+hh*.27;
 vec3 sand=mix(vec3(.13,.145,.22),vec3(.66,.615,.60),clamp(lum,0.,1.));
 // moonlight, upper right, sliding on wet sand
 float moon=exp(-pow(length((u-vec2(.66,.30))*vec2(1.5,1.)),2.)*3.6);
 sand*=.62+.75*moon;
 float w=wet*smoothstep(edge0+.05,edge0-.10,u.y);
 float glint=smoothstep(.60,.86,fbm(q*vec2(16.,95.)+vec2(0.,t*.03))+.14*moon);
 sand=mix(sand,sand*vec3(.60,.66,.80)+vec3(.15,.17,.22)*glint*moon,w*.85);
 // the water
 float ed=edge(u.x),d=ed-u.y;float in_=smoothstep(-.002,.006,d);
 vec2 wv=q*vec2(5.,8.)+vec2(.3*sin(t*.11),t*.13);float a=fbm(wv+fbm(wv*.7+t*.07)*1.6);
 float web=pow(1.-abs(2.*fbm(q*vec2(6.,9.)+vec2(a*1.3,-t*.10))-1.),7.);
 float deep=smoothstep(0.,.55,d);
 vec3 water=mix(vec3(.11,.17,.27),vec3(.035,.065,.14),deep);
 water+=vec3(.42,.50,.66)*web*(.10+.34*moon)*(.5+.5*foam);
 float op=in_*mix(.34,.95,smoothstep(0.,.34,d))*film;
 vec3 col=mix(sand,water,clamp(op,0.,1.));
 // foam: a bright lip, then lace behind it
 float lace=smoothstep(.50,.72,fbm(q*vec2(17.,21.)+vec2(0,-d*7.)+t*.06)+.20*exp(-d*13.));
 float lip=exp(-abs(d-.004)*(150.-60.*foam))*(.55+.6*n(q*60.+t*.2));
 float fo=in_*(lace*exp(-d*7.5)*.78*foam)+smoothstep(-.006,0.,d)*lip*(.25+.6*foam);
 col=mix(col,vec3(.80,.85,.94)*(.55+.6*moon),clamp(fo*film,0.,.92));
 col-=vec3(.05)*smoothstep(-.022,0.,d)*(1.-in_)*film;
 col*=dark*(1.-.42*pow(length((u-vec2(.5,.46))*vec2(.9,1.)),2.)*1.7);
 // the train, far off, along the top
 if(train>0.&&train<1.){vec2 c=vec2(-.15+1.3*train,.88);float s=0.;for(int i=0;i<6;i++){vec2 o=(u-c+vec2(float(i)*.021,0.))*vec2(1.,as);s+=exp(-dot(o,o)*52000.)*.85+exp(-dot(o,o)*900.)*.035;}
  col+=vec3(1.,.76,.44)*s*smoothstep(0.,.15,train)*smoothstep(1.,.82,train);}
 col+=(h1(gl_FragCoord.xy+fract(t))-.5)/255.;
 gl_FragColor=vec4(pow(max(col,0.),vec3(.94)),alpha);}`;
// Everything on screen follows the sound's own clock.
const FAR=[.84,.86,.85,.84,.83,.83,.47],FOAM=[1,.85,.7,.55,.45,.25,.3];
// Everything on screen follows the sound's own clock.
export function beachValues(at){let rest=.20-.07*ss(20,175,at)+.012*Math.sin(at*.55),reach=rest,foam=.35,wet=.5,far=.45;
 WAVES.forEach(([s,c,e],i)=>{if(at<s)return;const top=c+1.3,up=ss(s+(c-s)*.25,top,at),dn=ss(top+.8,top+(e-top)*.85,at),v=up*(1-dn);if(v>0){reach=rest+(FAR[i]-rest)*v;foam=.25+FOAM[i]*.75*(1-.6*dn)}if(up>0){wet=1-.5*ss(e,e+16,at);far=rest+(FAR[i]-rest)*(at>top?1:v)}});
 const W=WAVES,gone=i=>1-ss(W[i][1]+.6,W[i][1]+3,at);
 return{reach,foam,film:1,wet,edge0:far,toe:1-.42*(1-gone(0))-.14*(1-gone(2))-.12*(1-gone(4))-.32*(1-gone(6)),k0:gone(1),k1:gone(2),k2:gone(3),k3:gone(4),k4:gone(5),
 dark:(1-.20*ss(66,92,at)-.34*ss(105,150,at)-.16*ss(160,180,at))*(1-ss(189,195.5,at)),train:at>181?(at-181)/13:0}}
