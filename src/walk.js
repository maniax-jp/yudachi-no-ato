// Ground-space capsule, swept against the projection of the solid scene's
// complete body-height range. Tiny accessories no longer vanish between slices.
import * as THREE from 'three'
const R=.21, H=1.55, NEAR=-18.6,FAR=60.8, STEP=1/120, LOW=.12, HIGH=1.75
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const key=(x,z)=>(x+512)*4096+z+2048
const cell=.5
const leafy=/foliage|leaf|leaves|grass|weed|flower|petal|moss|葉|草|花|苔|植え込み|生垣/i
function collisionMap(scene,center){
  const buckets=new Map(), p=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]
  let count=0
  const add=(x,z,xx,zz)=>{
    const len=(xx-x)**2+(zz-z)**2
    if(len<1e-8)return
    const seg={x,z,dx:xx-x,dz:zz-z,len}
    for(let ix=Math.floor((Math.min(x,xx)-R)/cell);ix<=Math.floor((Math.max(x,xx)+R)/cell);ix++)
      for(let iz=Math.floor((Math.min(z,zz)-R)/cell);iz<=Math.floor((Math.max(z,zz)+R)/cell);iz++){
        const k=key(ix,iz);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(seg)
      }
    count++
  }
  const a1=Array.from({length:6},()=>new THREE.Vector3()),a2=Array.from({length:6},()=>new THREE.Vector3())
  function cut(from,length,to,h,sign){
    let n=0
    for(let e=0;e<length;e++){
      const a=from[e],b=from[(e+1)%length],ina=(a.y-h)*sign>=0,inb=(b.y-h)*sign>=0
      if(ina)to[n++].copy(a)
      if(ina!==inb)to[n++].lerpVectors(a,b,(h-a.y)/(b.y-a.y))
    }
    return n
  }
  const mat=new THREE.Matrix4()
  scene.updateMatrixWorld(true)
  scene.traverseVisible(mesh=>{
    if(!mesh.isMesh||mesh.renderOrder>=10000)return
    const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material
    if(!material||material.isShaderMaterial||!material.depthWrite||material.alphaTest>0||
      material.transparent||material.blending===THREE.AdditiveBlending||leafy.test(mesh.name+' '+material.name))return
    const geom=mesh.geometry, attr=geom.attributes.position, ix=geom.index
    if(!attr)return
    const n=ix?ix.count:attr.count
    for(let c=0;c<(mesh.isInstancedMesh?mesh.count:1);c++){
      if(mesh.isInstancedMesh){mesh.getMatrixAt(c,mat);mat.premultiply(mesh.matrixWorld)}
      else mat.copy(mesh.matrixWorld)
      for(let i=0;i<n;i+=3){
        for(let a=0;a<3;a++)p[a].fromBufferAttribute(attr,ix?ix.getX(i+a):i+a).applyMatrix4(mat)
        const [a,b,c]=p
        const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y)
        if(hi<LOW||lo>HIGH)continue
        const zmin=Math.min(a.z,b.z,c.z),zmax=Math.max(a.z,b.z,c.z)
        if(zmax< -FAR-.5||zmin> -NEAR+.5)continue
        const xc=center(-(zmin+zmax)*.5), margin=2.8+.4*(zmax-zmin)
        if(Math.min(a.x,b.x,c.x)>xc+margin||Math.max(a.x,b.x,c.x)<xc-margin)continue
        // Walls may be a single tall polygon; clipping first avoids the roof
        // footprint and includes even horizontal objects such as a saddle.
        let q=p,k=3
        if(lo<LOW){k=cut(q,k,a1,LOW,1);q=a1}
        if(hi>HIGH){k=cut(q,k,a2,HIGH,-1);q=a2}
        for(let e=0;e<k;e++){const u=q[e],v=q[(e+1)%k];add(u.x,u.z,v.x,v.z)}
      }
    }
  })
  const project=(body)=>{
    for(let pass=0;pass<9;pass++){
      body.z=clamp(body.z,-FAR,-NEAR);const cx=center(-body.z)
      body.x=clamp(body.x,cx-2.19,cx+2.19)
      let moved=false
      for(const e of buckets.get(key(Math.floor(body.x/cell),Math.floor(body.z/cell)))??[]){
        const t=clamp(((body.x-e.x)*e.dx+(body.z-e.z)*e.dz)/e.len,0,1)
        const dx=body.x-e.x-e.dx*t,dz=body.z-e.z-e.dz*t,d2=dx*dx+dz*dz
        if(d2>=R*R-1e-8)continue
        const d=Math.sqrt(d2)
        if(d>1e-9){const k=(R-d+.00001)/d;body.x+=k*dx;body.z+=k*dz}
        else {const k=R/Math.sqrt(e.len);body.x+=k*e.dz;body.z-=k*e.dx}
        moved=true
      }
      if(!moved)break
    }
  }
  return {project,count}
}
export function createWalk(scene,camera,center,view){
  const map=collisionMap(scene,center),spawn={x:.21,z:.72,yaw:.036,pitch:.084}
  const body={},keys=new Set(),touch={side:0,forward:0}
  let vx=0,vz=0,travelSpeed=0,phase=0,clock=0,accum=0,turnLean=0,stickId=null,lookId=null,drag=null,touchLook=null,anchor=null
  let bob=!matchMedia('(prefers-reduced-motion: reduce)').matches
  const help=document.querySelector('#help'),stick=document.querySelector('#stick'),motion=document.querySelector('#motion')
  const mkState=()=>({x:body.x,z:body.z,s:-body.z,yaw:body.yaw,pitch:body.pitch,speed:travelSpeed,headBob:bob,segments:map.count})
  const setBob=v=>{bob=!!v;motion?.setAttribute('aria-pressed',String(bob));if(motion)motion.textContent=bob?'揺れ：オン':'揺れ：オフ'}
  setBob(bob);motion?.addEventListener('click',()=>setBob(!bob))
  const look=(dx,dy)=>{body.yaw-=dx*.0025;body.pitch=clamp(body.pitch-dy*.00235,-1.32,1.32);turnLean=clamp(turnLean+dx*.0002,-.009,.009)}
  function place(){
    const speed=travelSpeed, gait=Math.min(1,speed/1.3), breath=Math.sin(clock*1.55)
    const sway=bob?.013*gait*Math.sin(phase):0
    camera.position.set(body.x+Math.cos(body.yaw)*sway,H+(bob?.012*gait*Math.sin(2*phase)+.002*breath:0),body.z-Math.sin(body.yaw)*sway)
    camera.rotation.set(body.pitch+(bob?.0015*Math.sin(2*phase)*gait:0),body.yaw,(bob?turnLean+.0037*gait*Math.sin(phase):0),'YXZ')
  }
  function reset(pos={}){
    Object.assign(body,spawn,pos);if(pos.s!==undefined)body.z=-pos.s
    vx=vz=travelSpeed=phase=clock=accum=turnLean=0;map.project(body);place();return mkState()
  }
  function axes(){
    const has=(a,b)=>+(keys.has(a)||keys.has(b))
    return {forward:has('KeyW','ArrowUp')-has('KeyS','ArrowDown')+touch.forward,
      side:has('KeyD','ArrowRight')-has('KeyA','ArrowLeft')+touch.side,run:keys.has('ShiftLeft')||keys.has('ShiftRight')}
  }
  function tick(dt,inputs){
    let {forward=0,side=0,run=false}=inputs;const n=Math.max(1,Math.hypot(forward,side))
    const k=(run?2.72:1.36)/n,si=Math.sin(body.yaw),co=Math.cos(body.yaw)
    const ax=(side*co-forward*si)*k,az=(-forward*co-side*si)*k
    const response=1-Math.exp(-dt*(forward||side?10:14))
    vx+=(ax-vx)*response;vz+=(az-vz)*response
    const x=body.x,z=body.z
    body.x+=vx*dt;body.z+=vz*dt;map.project(body)
    const real=Math.hypot(body.x-x,body.z-z)
    travelSpeed+=(1-Math.exp(-dt*16))*(real/dt-travelSpeed)
    phase+=real*Math.PI/.75;clock+=dt;turnLean*=Math.exp(-9*dt)
  }
  function advance(seconds,inputs){
    if(!Number.isFinite(seconds)||seconds<0||seconds>120)throw RangeError('walk.advance: 0..120 seconds')
    const input=inputs??axes();accum+=seconds
    for(;accum+1e-11>=STEP;accum-=STEP)tick(STEP,input)
    accum=Math.max(0,accum);place();return mkState()
  }
  function cancel(){keys.clear();touch.forward=touch.side=0;stickId=lookId=null;drag=touchLook=anchor=null;stick.hidden=true;vx=vz=travelSpeed=accum=0}
  const codes=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
  addEventListener('keydown',e=>{
    // Only text entry swallows the keys. A focused button (the visitor has just pressed "?" or the sway
    // switch) must not: buttons react to Space and Enter, which are not walking keys.
    if(e.metaKey||e.ctrlKey||e.altKey||e.target?.closest?.('input,textarea,select,[contenteditable=true]'))return
    if(codes.includes(e.code)){keys.add(e.code);e.preventDefault()}
    if(!e.repeat&&e.code==='KeyH'){help.hidden=!help.hidden;e.preventDefault()}
    if(!e.repeat&&e.code==='KeyB'){setBob(!bob);e.preventDefault()}
    if(e.code==='Escape'){cancel();if(document.pointerLockElement===view)document.exitPointerLock?.()}
  })
  addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',cancel)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
  document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==view)cancel()})
  view.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    view.focus({preventScroll:true})
    if(e.pointerType==='touch'){
      view.setPointerCapture(e.pointerId)
      if(e.clientX<innerWidth/2&&stickId===null){stickId=e.pointerId;anchor=[e.clientX,e.clientY];stick.hidden=false;stick.style.left=e.clientX+'px';stick.style.top=e.clientY+'px';stick.firstElementChild.style.transform='none'}
      else if(lookId===null&&e.clientX>=innerWidth/2){lookId=e.pointerId;touchLook=[e.clientX,e.clientY]}
    }else if(document.pointerLockElement!==view){
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,total:0};view.setPointerCapture(e.pointerId)
    }
  })
  view.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'&&e.pointerId===stickId&&anchor){
      const x=e.clientX-anchor[0],y=e.clientY-anchor[1],d=Math.max(1,Math.hypot(x,y)/38)
      touch.side=x/d/38;touch.forward=-y/d/38;stick.firstElementChild.style.transform='translate('+x/d+'px,'+y/d+'px)'
    }else if(e.pointerType==='touch'&&e.pointerId===lookId&&touchLook){
      look((e.clientX-touchLook[0])*1.3,(e.clientY-touchLook[1])*1.3);touchLook=[e.clientX,e.clientY]
    }else if(drag?.id===e.pointerId&&document.pointerLockElement!==view){
      const x=e.clientX-drag.x,y=e.clientY-drag.y;drag.total+=Math.abs(x)+Math.abs(y)
      look(x,y);drag.x=e.clientX;drag.y=e.clientY
    }
  })
  document.addEventListener('mousemove',e=>{if(document.pointerLockElement===view)look(e.movementX,e.movementY)})
  function release(e){
    if(e.pointerId===stickId){touch.side=touch.forward=0;stickId=null;anchor=null;stick.hidden=true}
    if(e.pointerId===lookId){lookId=null;touchLook=null}
    if(drag?.id===e.pointerId){
      const click=drag.total<5&&e.type==='pointerup';drag=null
      if(click&&view.requestPointerLock){try{view.requestPointerLock()?.catch?.(()=>{})}catch{}}
    }
  }
  view.addEventListener('pointerup',release);view.addEventListener('pointercancel',release)
  reset()
  return {advance,reset,state:mkState,look:(yaw,pitch=body.pitch)=>{body.yaw=yaw;body.pitch=clamp(pitch,-1.32,1.32);place();return mkState()},setBob,cancel,
    limits:{near:NEAR,far:FAR,radius:R},step:dt=>advance(Math.min(.1,Math.max(0,dt)))}
}
