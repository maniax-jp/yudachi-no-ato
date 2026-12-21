import * as T from 'three'

// One non-tiling linear-data atlas over the entire street, stored in metre
// coordinates. R = weathered paint, G = replacement asphalt, B = bituminous
// seal. The standard asphalt normal map, wetness mask and mirror stay live.
export const coverLocations=[[-10.4,-.55,1.73],[3.45,1.37,-.25],[17.64,-.83,.51],[35.7,-.36,-1.8],[53.25,.62,1.02]]
export function roadHistory() {
  const w=256,h=4096,c=document.createElement('canvas')
  c.width=w;c.height=h
  const g=c.getContext('2d'), X=x=>(x+2.084)*w/4.168,Y=s=>(64-s)*h/86
  let seed=581393;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  g.fillStyle='#000';g.fillRect(0,0,w,h)
  function polygon(points,color) {
    g.beginPath();for(let i=0;i<points.length;i++){const [x,s]=points[i];g[i?'lineTo':'moveTo'](X(x),Y(s))}
    g.closePath();g.fillStyle=color;g.fill()
  }
  function stroke(points,width,color) {
    g.beginPath();for(let i=0;i<points.length;i++){const [x,s]=points[i];g[i?'lineTo':'moveTo'](X(x),Y(s))}
    g.lineWidth=width*w/4.168;g.strokeStyle=color;g.lineCap='butt';g.lineJoin='round';g.stroke()
  }
  // Utility cuts are local repairs, not texture seams repeated every tile.
  for(const [x,s,ww,hh] of [[-1.24,11.6,.56,5.7],[1.68,3.58,.78,.55],[-.70,33.5,1.05,2.8],[1.19,-11.9,1.72,.52],[.78,51.15,.53,3.6]]) {
    const p=[[x-ww/2,s-hh/2],[x+ww/2-.06,s-hh/2-.017],[x+ww/2,s-hh/2+.10],
      [x+ww/2+.025,s+hh/2-.15],[x+ww/2-.05,s+hh/2],[x-ww/2+.034,s+hh/2+.024],[x-ww/2-.014,s+.21]]
    polygon(p,'rgb(0,202,0)');stroke([...p,p[0]],.029,'rgb(0,96,187)')
  }
  for(const [s,x] of coverLocations) {
    const ring=[];for(let i=0;i<73;i++){const t=i/72*2*Math.PI, r=.392+.009*Math.sin(5*t+s)+.006*Math.sin(9*t)
      ring.push([x+r*Math.cos(t),s+r*Math.sin(t)])}
    polygon(ring,'rgb(0,214,0)');stroke(ring,.025,'rgb(0,69,202)')
    const a=rnd()*4.1
    stroke([[x+.40*Math.cos(a),s+.40*Math.sin(a)],[x+.47*Math.cos(a+.04),s+.47*Math.sin(a+.04)],[x+.59*Math.cos(a-.06),s+.59*Math.sin(a-.06)]],.013,'rgb(0,0,157)')
  }
  // Paint on a separate surface: chips reveal the previous road layers.
  const pc=document.createElement('canvas');pc.width=w;pc.height=h
  const p=pc.getContext('2d')
  function mark(points,thickness) {
    p.beginPath();for(let i=0;i<points.length;i++){const [x,s]=points[i];p[i?'lineTo':'moveTo'](X(x),Y(s))}
    p.strokeStyle='#ff0000';p.lineWidth=thickness*w/4.168;p.lineCap='butt';p.lineJoin='round';p.stroke()
  }
  function line(x,a,b,k=.1) {
    const path=[];for(let i=0;i<=Math.ceil((b-a)*2);i++){const s=Math.min(b,a+i*.5);path.push([x+.014*Math.sin(s*.57)+.004*Math.sin(s*2.1),s])}
    mark(path,k)
  }
  line(-1.80,47.1,60.32,.102);line(1.76,-20.3,-12.0,.092)
  mark([[-1.82,60.25],[.02,60.25]],.23)
  mark([[.04,-18.94],[1.78,-18.94]],.22)
  // Street paint stencils, not OS glyphs. Coordinates run top to bottom.
  const glyph=[
    [[[.54,.04],[.54,.87]],[[.54,.36],[.92,.36]],[[.18,.35],[.18,.87]],[[.02,.87],[.98,.87]]],
    [[[.07,.23],[.90,.20]],[[.13,.44],[.84,.41]],[[.57,.03],[.56,.40],[.58,.73],[.53,.83],[.40,.87],[.22,.85],[.15,.78],[.18,.69],[.30,.65],[.49,.65],[.72,.73],[.91,.85]]],
    [[[.30,.04],[.28,.93]],[[.04,.34],[.43,.29],[.11,.64]],[[.15,.61],[.46,.34],[.61,.25],[.72,.23],[.79,.27],[.79,.40],[.72,.68],[.71,.79],[.76,.85],[.88,.83],[.97,.76]]]
  ]
  for(let j=0;j<3;j++){const s=58.63-1.38*j;for(const v of glyph[j])mark(v.map(([x,y])=>[-.82+(x-.5)*.61,s+(.5-y)*1.18]),.095)}
  p.globalCompositeOperation='destination-out'
  for(let i=0;i<25500;i++){const y=rnd()*h,x=rnd()*w; p.fillStyle='rgba(0,0,0,'+(.28+.70*rnd())+')';p.fillRect(x,y,.5+2*rnd(),.9+4*rnd())}
  for(let s=-20;s<61;s+=1.55+rnd()*3.1){const xc=rnd()*3.8-1.9
    p.beginPath();p.moveTo(X(xc-.65),Y(s));for(let k=0;k<9;k++)p.lineTo(X(xc-.60+k*.15),Y(s+k*.046+(rnd()-.5)*.08))
    p.strokeStyle='rgba(0,0,0,.83)';p.lineWidth=1.1;p.stroke()}
  g.globalCompositeOperation='lighter';g.drawImage(pc,0,0)
  const t=new T.CanvasTexture(c);t.name='One-off faded lane paint, tar seams and repairs';t.anisotropy=4
  return t
}
