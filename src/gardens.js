import * as T from 'three'

// Individual sprays of leaves and needles with varying tilt, scale and colour.
// Transparent areas are discarded by the depth test, including in the mirror.
function foliageAtlas(rng) {
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=512
  const g=canvas.getContext('2d')
  const line=(x,y,a,b,w,color)=>{
    g.strokeStyle=color
    g.lineWidth=w
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()
  }
  for(let i=0;i<8;i++){
    g.save()
    g.translate((i%4)*256,i<4?0:256)
    g.beginPath();g.rect(2,2,252,252);g.clip()
    const pine=i>=4
    const scatter=(x,y,a,r)=>{
      const luma=Math.floor(115+130*rng())
      const tint='rgb('+luma+','+luma+','+Math.floor(luma*(.61+.34*rng()))+')'
      if(pine) {
        for(let j=0;j<20;j++){
          const theta=a+(rng()-.5)*2.4, w=r*(rng()+.4)
          line(x,y,x+w*Math.sin(theta),y-w*Math.cos(theta),1.35,tint)
        }
      }else{
        g.save()
        g.translate(x,y);g.rotate(a)
        const w=r*(.15+.2*rng())
        g.beginPath();g.moveTo(0,0)
        g.bezierCurveTo(w,-r*.31,w*.59,-r*.72,0,-r)
        g.bezierCurveTo(-w*.6,-r*.76,-w,-r*.24,0,0)
        g.fillStyle=tint;g.fill()
        line(0,0,0,-r*.84,.82,'#e9fec479')
        g.restore()
      }
    }
    for(let branch=0;branch<11;branch++){
      const h=branch*15.4, u=h/161
      let x=128+Math.sin(u*6+i)*5,y=249-h
      const a=(branch%2?1:-1)*(.96-u*.5+rng()*.64)
      let len=(64+44*rng())*(1-u*.42)
      line(128,251,x,y,4-u*2,'#614d32')
      for(let j=0;j<7;j++){
        let x1=x+Math.sin(a)*len/7+(rng()-.5)*7, y1=y-Math.cos(a)*len/7
        line(x,y,x1,y1,2.4-j*.21,'#896431')
        x=x1;y=y1
        const angle=a+(j%2?1:-1)*(.38+rng()*.96)
        if(j>0||branch>7)scatter(x,y,angle,(pine?12:16)+rng()*16)
        if(j===6)scatter(x,y,a,30)
      }
    }
    g.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4; return map
}

export function buildGardens(scene,ctx) {
  const V=T.Vector3, tau=2*Math.PI
  let state=3357062
  const rng=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
  const span=a=>a*(rng()*2-1)
  const Y=new V(0,1,0)
  const v=(x,y,z)=>new V(x,y,z)
  const leaves=new T.MeshStandardMaterial({map:foliageAtlas(rng),roughness:.62,vertexColors:true,alphaTest:.32,side:T.DoubleSide})
  leaves.name='常緑樹・葉叢'
  const bark=ctx.surfaces.wood.clone()
  bark.vertexColors=true
  bark.color.setHex(0xa3a199); bark.roughness=.95;
  if(bark.map){bark.map=bark.map.clone();bark.map.repeat.set(1.5,1.7);bark.map.needsUpdate=true;}
  leaves.alphaToCoverage=true; leaves.userData.leafTransmission=.13;
  const blank=()=>({p:[],c:[],uv:[],idx:[]})
  let leaf,wood
  const stats=ctx.gardenStats={trees:0,leafTriangles:0,branchTriangles:0};
  // Streetward branches can hang above the fence, but not into roof eaves
  // or the neighbour's wall. Test the actual neighbouring frontage for every
  // vertex. Lower growth stays behind fence coping.
  let sideNow=1;
  const fronts=ctx.lots;
  function limits(station) {return fronts.find(l=>l.side===sideNow && Math.abs(l.s-station)<=l.width*.5+.001);}
  function protect(p){
    const s=-p.z,lot=limits(s); if(!lot)return p;
    const center=ctx.center(s), raw=sideNow*(p.x-center);
    const balcony=lot.hasBalcony && p.y>2.73 && p.y<4.29;
    const room=2.46+lot.setback-(p.y>lot.height-.55?1.03:balcony?1.03:.55);
    const cap=Math.max(2.65,room);
    // Turn shoots parallel to the facade at the rear, leaving depth variation.
    const gate=lot.roofed && Math.abs(s-lot.gateS)<1.28 && p.y<2.64;
    const lo=gate?2.88:p.y<1.72?2.71:(p.y<2.04?2.71-(p.y-1.72)*2.4:1.04);
    const hi=raw<=cap-.34 ? raw:cap-.34+.34*Math.tanh((raw-cap+.34)/.34);
    p.x=center+sideNow*Math.max(lo,hi); return p;
  }
  function finish(data,mat) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(data.p,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(data.c,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
    geo.setIndex(data.idx)
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,mat); mesh.name=mat===leaves?'庭木 / 葉・松葉の枝先':'庭木 / 幹・梢';
    mesh.castShadow=mesh.receiveShadow=true; scene.add(mesh);
    stats[mat===leaves?'leafTriangles':'branchTriangles']+=data.idx.length/3;
  }
  function tuft(root,dir,size,pine,tint) {
    const u=dir.clone().normalize(), r=u.clone().cross(v(span(.6),rng(),span(1))).normalize();
    const n=r.clone().cross(u).normalize(), k=leaf.p.length/3;
    const tile=Math.floor(rng()*4), x0=tile*.25, y0=pine?0:.5;
    const colour=new T.Color(tint).multiplyScalar(.78+rng()*.40);
    // Three ribs with a crease and modest droop, rather than flat square sprites.
    for(let j=0;j<2;j++)for(let i=0;i<3;i++){
      const x=i-1, t=j;
      const p=root.clone().addScaledVector(u,t*size)
        .addScaledVector(r,x*size*(pine?.40:.355)*(t?.94:.79))
        .addScaledVector(n,(1-Math.abs(x))*size*(t?.084:.042));
      if(t&&!pine)p.y-=.049*size;
      protect(p);
      leaf.p.push(...p); leaf.uv.push(x0+.0014+(i/2)*.2472,y0+.002+t*.496);
      leaf.c.push(...colour.clone().multiplyScalar((t?.99:.78)*(1+(1-Math.abs(x))*.038)));
    }
    leaf.idx.push(k,k+3,k+1,k+1,k+3,k+4,k+1,k+4,k+2,k+2,k+4,k+5);
  }
  // A tapered sweep around a quadratic centreline. Overlapping rounded ends
  // hide branch sockets; fluting and per-ring bark colour break the pole look.
  function limb(start,end,r0,r1,tint=0xffffff) {
    const d=end.clone().sub(start),len=d.length();
    if(len<.001)return;
    const bend=v(span(.85),span(.23),span(.85)).multiplyScalar(Math.min(len*.073,r0*1.13));
    const n=r0>.09?9:r0>.038?6:4, rings=r0>.06?4:3, k=wood.p.length/3;
    const axis=Math.abs(d.y/len)>.91?v(1,0,0):Y;
    const flutes=Array.from({length:n},()=>.87+.22*rng());
    const base=new T.Color(tint);
    for(let j=0;j<rings;j++){
      const t=j/(rings-1), a=t*(1-t)*4, local=t*(1+.075*r1/len)-(1-t)*.11*r0/len;
      const center=start.clone().addScaledVector(d,local).addScaledVector(bend,a);
      const tangent=d.clone().addScaledVector(bend,4-8*t).normalize();
      const u=axis.clone().cross(tangent).normalize(), w=u.clone().cross(tangent).normalize();
      const rr=T.MathUtils.lerp(r0,r1,t)*(1+.09*(1-t)**4);
      for(let i=0;i<=n;i++){
        const theta=tau*i/n, r=rr*flutes[i%n];
        const p=center.clone().addScaledVector(u,r*Math.cos(theta)).addScaledVector(w,r*Math.sin(theta));
        protect(p);
        wood.p.push(...p); wood.c.push(...base.clone().multiplyScalar(.75+.19*flutes[i%n]+.055*Math.sin(theta*3+t*4)));
        wood.uv.push(i/n*tau*r0,j/(rings-1)*len);
        if(j&&i){const b=k+j*(n+1)+i;wood.idx.push(b-n-2,b-1,b-n-1,b-n-1,b-1,b);}
      }
    }
  }
  function crown(center,size,pine,rich,shade){
    const sprays=Math.ceil((rich?(pine?43:37):22)*size)
    for(let i=0;i<sprays;i++){
      const angle=i*2.4+span(.41)
      const r=Math.sqrt(rng())*size
      const offset=v(Math.sin(angle)*r,span(size*(pine?.126:.33)),Math.cos(angle)*r)
      const root=center.clone().addScaledVector(offset,pine?.83:.78)
      const dir=offset.normalize()
      dir.y+=pine?.61+rng()*.57:span(.74)+.21
      tuft(root,dir,size*((pine?.40:.46)+rng()*.33),pine,shade)
    }
  }
  function tree(s,side,scale,pine,rich) {
    sideNow=side; stats.trees++;
    const lot=limits(s), distance=Math.min(lot?2.46+lot.setback*.43:3.15,(s===6.18||s===13.64)?3.62:3.24)
    const origin=v(ctx.center(s)+side*distance,0,-s)
    const shade=pine ? 0x4c6653 : 0x6c8450
    const local=(x,y,z)=>origin.clone().addScaledVector(v(-x*side,y,z),scale)
    let point=origin
    const levels=pine?6:5
    let bias=0
    for(let j=0;j<levels;j++){
      const t=j/(levels-1)
      bias+=pine?.27*Math.sin(j*1.4+.7)+.12:span(.18)+.065
      const next=local(bias,1.15+j*(pine?.95:1.25),span(.27))
      limb(point,next,(.178-t*.14)*scale,(.16-t*.127)*scale)
      point=next
      if(!j)continue
      const branches=j%2?2:3
      for(let i=0;i<branches;i++) {
        let a=i*2.21+j*1.34+span(.32)
        if(j===2&&i===2)a=.17
        const length=scale*(1.5+span(.31)+.54*(1-t))*(j===levels-1?.55:1)*(pine&&j===2&&i===2?1.28:1)
        const dir=v(-side*Math.cos(a),pine?-.08+.2*t:.43+span(.16),Math.sin(a))
        const mid=point.clone().addScaledVector(dir,length*.46)
        mid.y+=pine?-.12*scale:span(.21)
        const forkBase=point.clone().lerp(local(bias-.09,j*(pine?.935:1.22)+.22,0),.26*(i%2))
        limb(forkBase,mid,.071*scale,.039*scale)
        for(let fork=-1;fork<=1;fork++){
          const stem=dir.clone().applyAxisAngle(Y,fork*.81)
          stem.y+=pine?.27+span(.13):span(.19)+.13
          const inner=mid.clone().addScaledVector(stem,length*(fork?.33:.52))
          limb(mid,inner,.047*scale,.026*scale)
          for(let split=0;split<3;split++){
            const d=stem.clone().applyAxisAngle(Y,(split-1)*1.23)
            d.y=span(.54)+(pine?.28:.58)
            const head=inner.clone().addScaledVector(d,scale*(rng()*.34+.25))
            limb(inner,head,.025*scale,.007*scale)
            crown(head,scale*(pine?.50:.64)*(.77+rng()*.4),pine,rich,shade)
          }
        }
      }
    }
  }
  for(const group of [
    [[-12.1,-1,.89,true],[-5.7,1,.85,false],[6.18,1,.99,false],[13.64,-1,1.02,true]],
    [[21.7,1,.71,false],[28.8,-1,.87,false],[37.6,1,1.1,true],[47.15,-1,.98,false],[57,1,1.19,false]]
  ]) {
    leaf=blank();wood=blank()
    for(const [s,side,h,pine] of group)tree(s,side,h,pine,s>-7&&s<29)
    for(const lot of ctx.lots) {
      if((lot.s<18)!==(group[0][0]<0))continue
      for(let j=0;j<7;j++){
        const s=lot.s+span(lot.width*.45)
        if(Math.abs(s-lot.gateS)<1.05)continue
        sideNow=lot.side;
        const origin=v(ctx.center(s)+lot.side*(2.83+.29*rng()),1.74+span(.22),-s)
        for(let k=0;k<3;k++)crown(origin.clone().add(v(span(.12),span(.11),span(.23))),.37+span(.06),false,true,j%3?0x627e45:0x506e42)
      }
    }
    finish(leaf,leaves);finish(wood,bark)
  }
}
