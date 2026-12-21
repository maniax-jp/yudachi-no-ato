// Optional regression run in ?test, outside the render loop. Calls the same input integrator as live controls.
// Run using: (await import('./src/walk-check.js')).verifyWalk(street)
export function verifyWalk(street){
  const w=street.walk,c=street.ctx.center,result={}
  const assert=(condition,context)=>{if(!condition)throw Error(context)}
  try{
    for(const fps of [30,60]){
      w.reset();for(let i=0;i<3*fps;i++)w.advance(1/fps,{forward:1})
      result[fps]=w.state()
    }
    assert(Math.hypot(result[30].x-result[60].x,result[30].z-result[60].z)<.001,'30/60 mismatch')
    assert(result[60].s>2.95,'Unexpectedly short walk')
    w.reset();result.trip=[]
    for(const [sign,goal] of [[1,60.55],[-1,-18.35]]){
      for(let i=0;i<550;i++){
        const p=w.state();if(sign*(goal-p.s)<.15)break
        const ahead=p.s+sign*.72, left=-1.1*Math.max(0,Math.min(1,(p.s-18)/4,(34-p.s)/4))
        w.look(Math.atan2(p.x-(c(ahead)+left),sign*.72),0);w.advance(.16,{forward:1,run:true})
      }
      result.trip.push(w.state().s);assert(Math.abs(w.state().s-goal)<.6,'Could not reach '+goal)
    }
    w.reset({x:c(22)+.55,s:22,yaw:0,pitch:0});w.advance(2.8,{forward:1})
    result.car=w.state();assert(result.car.s>22.5&&result.car.s<24.85,'Car not blocking forward walk')
    w.reset({x:c(5.5),s:5.5,yaw:Math.PI/2,pitch:0});w.advance(2,{forward:1})
    result.pole=w.state();const offset=c(5.5)-result.pole.x
    assert(offset>1.3&&offset<1.95,'Left utility pole not blocking movement')
    w.reset();w.look(-Math.PI/2,0);w.advance(5,{forward:1,run:true});result.wall=w.state()
    assert(result.wall.x-c(result.wall.s)<2.20,'Playable boundary crossed')
    return result
  }finally{w.reset()}
}
