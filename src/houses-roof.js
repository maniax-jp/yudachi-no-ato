const full = { back:true };
const white = 0xffffff;

function slope(b,m,lot,len,run,height,pitch,front) {
  const {near,tile} = lot;
  const y = height-pitch*run;
  const depth = run+.053;
  const half = depth/2-.053;
  b.box(m.wood,0x614e44,0,height-pitch*half-.08,half,len,.14,depth,{back:true,pitch:-pitch});
  b.box(m.tile,tile,0,height-pitch*half+.027,half,len+.04,.076,depth+.022,{back:true,pitch:-pitch});
  b.box(m.cedar,0xada09c,0,y-.095,run+.014,len+.045,.163,.062,{back:true,along:true});
  b.box(m.zinc,0x78736e,0,y-.057,run+.05,len+.06,.029,.054,full);
  // Projecting rafter tails under the eaves and slightly overlapping clay rolls.
  if (front || near) {
    const tiles = Math.round(len/.265);
    const step = len/tiles;
    for (let i=0;i<tiles;i++) {
      const x = -len/2+(i+.5)*step;
      const capY = y+.076;
      if (i%2 === 0) {
        b.box(m.cedar,0xada197,x,y+.043,run-.386,.069,.137,.726,{pitch:-pitch});
      }
      if (near) {
        // The shallow dished pan ends overlap in individual courses. A stagger
        // in the leading drip lip and an undercut keep seams legible near the eaves.
        for(let row=0;row<2;row++){
          const z=run+.039-row*.266+.004*Math.sin(i*2.36), y0=height-pitch*z+.066;
          const a=x+.029, c=x+step-.04, mid=.5*(a+c);
          if(c>len/2+.015)continue;
          const p=[a,y0+.008,z], q=[mid,y0-.017,z+.012], r=[c,y0+.007,z];
          for(const [u,v] of [[p,q],[q,r]]){
            const ua=[u[0],u[1]-.016,u[2]-.004], va=[v[0],v[1]-.016,v[2]-.004];
            const a1=[u[0],u[1]+.019+pitch*.095,u[2]-.095], b1=[v[0],v[1]+.019+pitch*.095,v[2]-.095];
            b.face(m.tile,tile,u,v,b1,a1,[u[0],z,v[0],z,v[0],z-.095,u[0],z-.095]);
            b.face(m.tile,0x9b9998,ua,va,v,u,[u[0],0,v[0],0,v[0],.018,u[0],.018]);
          }
        }
        b.tube(m.tile,tile,x,height+.073,.015,x,capY,run+.084,.061,7,true);
        b.tube(m.tile,0xe0e2e8,x,capY,run+.078,x,capY,run+.095,.039,7,true);
      } else {
        b.box(m.tile,tile,x,capY+pitch*run/2,run/2,.079,.076,run+.155,{pitch:-pitch});
      }
    }
    for (let z=.1;z<run;z+=.26) {
      b.box(m.tile,tile,0,height+.061-pitch*z,z,len+.082,.038,.054,{pitch:-pitch,back:true});
    }
  }
  // Verges with a rolled barge tile, including a light plaster line.
  for (const sign of [-1,1]) {
    const x = len/2*sign;
    b.box(m.cedar,0x8c7f72,x,height-pitch*half-.067,half,.091,.21,depth+.114,{pitch:-pitch,back:true});
    b.box(m.stucco,lot.trim,x+sign*.024,height-pitch*half+.023,half,.085,.062,depth+.151,{pitch:-pitch,back:true});
    b.tube(m.tile,tile,x,height+.097,-.011,x,y+.052,run+.106,.101,9,true);
  }
  b.tube(m.zinc,0x827772,-len/2,y-.124,run+.135,len/2,y-.124,run+.135,.064,8,true);
  if (near) {
    for(let i=-len/2+.219;i<len/2;i+=.845) {
      b.box(m.metal,0x524b48,i,y-.183,run+.099,.027,.022,.186);
      b.box(m.metal,0x484242,i,y-.127,run+.19,.027,.113,.017);
    }
  }
}

function downspout(b,m,lot,x,edge,height,wall) {
  const tint = lot.id%3===0 ? 0xc8c4ba : 0x776a66;
  const pipe = (x,y0,z0,y1,z1,r=.043) => b.tube(m.zinc,tint,x,y0,z0,x,y1,z1,r,8);
  const z = wall+.064;
  pipe(x,height-.027,edge,height-.247,edge);
  pipe(x,height-.227,edge,height-.454,z);
  pipe(x,height-.435,z,.098,z);
  pipe(x,.108,z,.037,z+.107);
  pipe(x,height-.019,edge,height-.096,edge,.075);
  pipe(x,height-.211,edge,height-.272,edge,.051);
  pipe(x,height-.415,z,height-.497,z,.051);
  if (lot.near) {
    for (let y=.45;y<height-.89;y+=1.28) {
      pipe(x,y,z,y+.038,z,.049);
      b.box(m.metal,0x5e5c52,x,y+.021,wall+.014,.151,.025,.032);
    }
  }
}

// Folded timber truss against the triangular end walls. A roof can be turned
// through 90 degrees without changing the orientation of the ground floor.
export function roof(b,m,lot,width,depth,height) {
  const {gable,near,tile} = lot;
  const span = gable ? width : depth;
  const length = gable ? depth : width;
  const pitch = lot.pitch;
  const overhang = gable ? .424 : .633;
  const ver = gable ? .644 : .403;
  const len = length+2*ver;
  const run = span/2+overhang;
  const ridgeHeight = height+span/2*pitch;
  b.rotate(0,-depth/2,gable ? -Math.PI/2 : 0,() => {
    for(const sign of [1,-1]) {
      b.rotate(0,0,sign===1 ? 0 : Math.PI,() => {
        slope(b,m,lot,len,run,ridgeHeight,pitch,sign===1);
        const x = length/2-.173;
        downspout(b,m,lot,x,run+.141,height-overhang*pitch-.13,span/2);
        if (near && !gable && sign>0 && width>6) {
          downspout(b,m,lot,-x,run+.141,height-overhang*pitch-.13,span/2);
        }
        b.rotate(length/2,0,Math.PI/2,() => {
          const e = span/2;
          b.face(m.stucco,lot.wall,[-e,height,0],[e,height,0],[0,ridgeHeight,0],null,[-e,height,e,height,0,ridgeHeight]);
          b.box(m.cedar,lot.trim,0,height-.024,.024,span+.16,.14,.114,{along:true});
          if (near || gable) {
            b.box(m.wood,lot.trim,0,height+span*pitch*.25,.03,.134,span*pitch*.5,.145);
            for (const k of [-1,1]) {
              b.box(m.wood,lot.trim,k*span*.304,height+span*pitch*.09,.026,.088,span*pitch*.19,.114);
              b.box(m.wood,lot.trim,k*(e-.112),height-.135,.098,.106,.319,.212);
              b.box(m.wood,lot.trim,k*(e-.112),height+.017,ver*.5,.131,.141,ver);
            }
            if (gable) {
              b.box(m.metal,0x252627,0,height+.403,.108,.746,.428,.092);
              for(let i=0;i<6;++i) {
                b.box(m.cedar,lot.trim,0,height+.245+i*.062,.168,.77,.047,.063,{pitch:-.32,along:true});
              }
            }
          }
        });
      });
    }
    for(let i=0;i<3;++i) {
      b.box(m.tile,tile,0,ridgeHeight+.091+.061*i,0,len+.211,.068,.344-.041*i,full);
    }
    b.tube(m.tile,tile,-len/2-.194,ridgeHeight+.294,0,len/2+.194,ridgeHeight+.294,0,.114,9,true);
    for(const d of [-1,1]) {
      const x = d*(len/2+.134);
      b.box(m.tile,tile,x,ridgeHeight+.176,0,.131,.312,.389,full);
      b.tube(m.tile,0xfaffff,x,ridgeHeight+.331,0,x+.079*d,ridgeHeight+.331,0,.136,10,true);
      b.tube(m.tile,tile,x+.071*d,ridgeHeight+.331,0,x+.099*d,ridgeHeight+.331,0,.084,10,true);
    }
    if (lot.id%3===1 && near) {
      const ax = length*.22, hy = ridgeHeight+1.812;
      b.tube(m.metal,0x5e656c,ax,ridgeHeight,0,ax,hy+.151,0,.018,6);
      b.tube(m.metal,0x687075,ax-.655,hy,0,ax+.692,hy,0,.015,6);
      for(let i=0;i<9;i++) {
        const x = ax-.638+i*.161, z = .285-i*.015;
        b.tube(m.metal,0x78828a,x,hy,-z,x,hy,z,.008,5);
      }
      for(const sign of [-1,1]) {
        b.tube(m.metal,0x555859,ax,ridgeHeight+.795,0,ax+.395,ridgeHeight-pitch*.917,.973*sign,.011,5);
      }
    }
  });
}

export function hood(b,m,lot,x,y,width,depth,traditional) {
  const pitch = traditional ? .236 : .117;
  const wood = traditional ? m.cedar : m.metal;
  const tint = traditional ? lot.trim : 0x45443f;
  const edge = y-pitch*depth;
  b.box(wood,tint,x,y-pitch*depth/2,depth/2,width,.098,depth,{pitch:-pitch,along:true});
  b.box(traditional ? m.tile : m.zinc,traditional ? lot.tile : 0xc2c1bc,
    x,y+.06-pitch*depth/2,depth/2,width+.071,.055,depth+.071,{pitch:-pitch});
  b.box(m.zinc,0x7f8081,x,edge+.043,depth+.037,width+.092,.068,.024);
  if (!lot.near) return;
  for (const sign of [-1,1]) {
    const a = x+sign*(width/2-.133);
    b.tube(wood,tint,a,y-.437,0,a,edge-.012,depth-.081,.035,6);
    b.box(wood,tint,a,y-.247,.029,.079,.465,.053);
  }
  if (traditional) {
    const n = Math.round(width/.263);
    for(let i=0;i<n;++i) {
      const a = x+width*((i+.5)/n-.5);
      b.tube(m.tile,lot.tile,a,y+.075,0,a,edge+.074,depth+.078,.049,7,true);
    }
  }
}
