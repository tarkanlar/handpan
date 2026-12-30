precision highp float;
varying vec3 vSurface, vNormal;
uniform vec3 pigment, reflection;
uniform sampler2D grain;
uniform float struck[9], hovered;
uniform int part;

const float pi=3.14159265359;
const float wedge=pi*.25;
float sq(float a){return a*a;}
float g(float a,float b){return exp(-sq(a/b));}
float line(float d,float w){
  float aa=max(.0003,fwidth(d)*.55);
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
float shine(vec3 n,vec3 source,float spread){
  vec3 diff=n-normalize(source);
  return exp(-dot(diff,diff)/spread);
}
vec3 environment(vec3 base, vec3 tint, vec3 N, float rough){
  vec3 R=reflect(vec3(0.,0.,-1.),N);
  float sky=.26+.26*R.y+.18*R.z;
  float edge=smoothstep(.35,1.,1.-N.z);
  float shape= .47+.52*dot(N,normalize(vec3(-.6,.7,.5)));
  vec3 lit=base*(sky+shape*.58);
  // A cool broad overhead softbox and a softer opposing bounce.
  lit+=tint*( .57*shine(R,vec3(-.63,.65,.38),.415*rough)
             +.42*shine(R,vec3(.75,.38,.35),.215*rough)
             +.32*shine(R,vec3(-.92,-.26,-.12),.24*rough)
             +.20*shine(R,vec3(.89,-.32,-.05),.27*rough));
  lit+=vec3(1.,.865,.69)*(.38*shine(R,vec3(.78,.32,-.52),.105*rough)
          +.25*shine(R,vec3(-.85,.45,-.58),.12*rough));
  lit+=tint*(.38*shine(R,vec3(-.15,1.,-.12),.13*rough)+.11*shine(R,vec3(.14,-1.,-.18),.13*rough));
  lit+=tint*(.64*edge+.08*pow(1.-max(0.,N.z),2.));
  return lit;
}
void main() {
  vec2 p=vSurface.xy;
  float r=length(p);
  float a=atan(p.x,p.y);
  float seg=floor(a/wedge+.5);
  float ang=seg*wedge;
  vec2 axis=vec2(sin(ang),cos(ang));
  float sz=.211+.022*sq(sin(ang*.5));
  bool ding=r<.335;
  vec2 uv=ding?p/.31:vec2(dot(p,vec2(axis.y,-axis.x)),(dot(p,axis)-.64)/1.10)/sz;
  float d=length(uv);
  int id=ding?0:1+int(mod(seg,8.));
  vec4 n0=texture2D(grain,p*.83+vec2(.4,.2));
  vec4 n1=texture2D(grain,p*1.94+vec2(.6,.81));
  vec4 n2=texture2D(grain,p*3.1+vec2(.13,.21));
  float mottling=(n0.x-.5)*.24+(n1.x-.5)*.19+(n0.y-.5)*.14+(n1.y-.5)*.13;
  float dust=(n0.w+n1.w+n2.w-1.5)*.125 + (n1.z+n2.z-1.)*.074;
  vec2 hammered=.034*(vec2(n0.y,n1.x)-.5)+.043*(vec2(n0.z,n1.y)-.5)
            +.046*(vec2(n2.z,n1.z)-.5)+.044*(vec2(n1.w,n0.w)-.5);
  vec3 N=normalize(normalize(vNormal)+vec3(hammered,0.));
  float brushed=sin(2600.*r+1.5*n0.z)*.011;
  vec3 base=pigment*(.96+mottling);
  vec3 tone=environment(base,reflection,N,1.);
  vec3 brass=environment(vec3(.735,.465,.215),vec3(1.,.875,.584),N,.63);
  brass+=vec3(.72,.49,.155)*(.30+.25*sin(3.*a-.3)+.18*cos(9.*a))*.47;
  if(part!=0){
    // Rolled, polished edge, lower shell, and brass seam.
    if(part==1) tone=tone*.245;
    if(part==2) tone=brass*.85;
    if(part==3) tone=tone*.54+reflection*.11;
    gl_FragColor=vec4(tone*(1.+dust),1.);
    return;
  }
  float face=1.-smoothstep(.88,1.08,d);
  float pit=1.-smoothstep(.36,.455,d);
  tone*=1.-.104*face-.18*g(d-.69,.30)-.14*g(d-.96,.042);
  tone+=reflection*(.067*g(d-.82,.028));
  tone*=.88+brushed+(.14*mottling)+dust;
  tone*=1.-.13*g(d-.18,.26);
  tone+=reflection*(.19*g(r-.966,.008)*(.53+.47*sin(5.*a+.27)));
  tone*=1.-.19*g(r-.935,.011)-.37*smoothstep(.95,.986,r);
  // A blued, burnished depression at the strike point.
  if(!ding){
    tone*=1.-.24*pit;
    tone*=1.-.25*g(d-.43,.034);
    tone+=reflection*(.057*g(d-.47,.013)+.057*g(d-.355,.014));
    tone+=brass*(.088*g(d-.392,.09)+.20*g(d-.893,.025));
  } else {
    vec3 plate=brass*(.9+.14*mottling+dust+.05*sin(365.*d+n1.z));
    plate*=.76+.22*smoothstep(.12,.48,d);
    plate*=1.-.62*g(d-.53,.033);
    plate+=vec3(.16,.12,.08)*g(d-.49,.012);
    tone=mix(tone,plate,1.-smoothstep(.533,.553,d));
    tone*=1.-.30*g(d-.69,.125);
  }
  float incise=0.;
  // Gilt pinstripes surrounding the note fields.
  incise+=line(d-.903,.006)*.65+line(d-.956,.0024)*.43;
  if(!ding){
    incise+=.54*line(d-.409,.004);
  } else {
    // Radial engraving between the central boss and the outer scale.
    float fold=abs(fract(a*12./(2.*pi)+.5)-.5)*2.;
    float wave=.7+.114*cos(12.*a);
    float wave2=.7-.114*cos(12.*a);
    incise+=.84*line(d-.542,.008)+.8*line(d-.848,.004);
    incise+=.72*(line(d-wave,.005)+line(d-wave2,.005));
    incise+=.6*line(d-.7-.074*cos(24.*a),.004);
    incise+=1.-smoothstep(.009,.021,length(vec2((fold-.0)*.20,d-.696)));
    incise+=.54*line(d-.875,.0026);
  }
  // Alignment marks in the narrow gaps, and a lathe-cut outer circumference.
  float sector=mod(a,wedge)-.5*wedge;
  vec2 q=vec2(r*sin(sector),r*cos(sector));
  vec2 v=abs(q-vec2(0.,.425));
  float star=pow(sqrt(v.x/.017)+sqrt(v.y/.034),2.);
  incise+=1.-smoothstep(.80,1.12,star);
  incise+=1.-smoothstep(.003,.005,length(q-vec2(0.,.479)));
  incise+=.74*line(r-.921,.0018)+.53*line(r-.91,.0006);
  incise+=.52*line(r-.947,.001);
  vec3 inlay=brass*1.1+vec3(.15,.102,.056);
  tone=mix(tone,inlay,clamp(incise*(.97+dust),0.,1.));
  // Individual vibrations decay independently, including simultaneous notes.
  float energy=struck[id];
  float hint=1.-step(.25,abs(hovered-float(id)));
  float warmth=energy+hint*.17;
  tone+=vec3(1.,.65,.25)*warmth*(.54*g(d-.914,.05)+.26*g(d-.906,.20)+.3*face+.29*pit);
  tone+=vec3(1.,.85,.6)*warmth*line(d-.905,.009);
  gl_FragColor=vec4(tone,1.);
}
