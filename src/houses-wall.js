import * as T from 'three';
import { region } from './houses-finish.js';

const white = 0xffffff;
const full = { back:true };
const horizontal = { along:true,back:true };

export function alignStreet(b,center,side,start,end,r) {
  const a = center(start), d = center(end)-a;
  b.origin(a + d/2 + side*r, -(start+end)/2, -side*Math.PI/2 - Math.atan2(d,end-start));
  return Math.hypot(d,end-start);
}

// Shallow U-ditch and its removable precast covers. Occasional inspection
// grilles reveal a recessed black channel between the two supporting lips.
export function drainage(b,m,center,side,from,to,random) {
  const periods = Math.ceil((to-from)/.605);
  const step = (to-from)/periods;
  for (let j=0;j<periods;j++) {
    const s = from + j*step;
    // The yard apron follows the same curve as the curb. Straight rectangular
    // pads would slice through the shoulder on the inside of a bend.
    const x0 = center(s) + side*2.502, x1 = center(s+step) + side*2.502;
    const y = .025;
    const apron = [[x0,y,-s],[x0+side*11,y,-s],[x1+side*11,y,-s-step],[x1,y,-s-step]];
    if (side<0) apron.reverse();
    b.origin(0,0,0);
    b.face(m.concrete,0xa69b84,...apron,apron.flatMap(p=>[p[0],p[2]]));
    const width = alignStreet(b,center,side,s,s+step,2.232);
    const detailed = s > -12 && s < 41;
    const slab = width-.005;
    const tint = new T.Color(0xf3f2ed).multiplyScalar(.73+random()*.42);
    b.box(m.concrete,0x302d28,0,-.126,-.105,width+.011,.154,.552);
    b.box(m.concrete,0xa7a598,0,-.029,-.257,width+.013,.068,.226,{offset:j});
    if ((j+(side>0?1:4)) % 8 === 1 && detailed) {
      for (const dir of [-1,1]) {
        b.box(m.zinc,0xa29c8f,0,-.015,dir*.136,slab,.035,.019,full);
        b.box(m.metal,0x6a625a,dir*(slab/2-.009),-.012,0,.016,.035,.26,full);
      }
      for(let k=0;k<17;k++) {
        b.box(m.zinc,0xe3e2df,slab*((k+.5)/17-.5),-.012,0,.008,.03,.261,full);
      }
      for(const z of [-.075,0,.075]) b.box(m.metal,0x49423e,0,-.015,z,slab,.026,.006,full);
    } else {
      const h = -.025+random()*.003;
      b.box(m.concrete,tint,0,h,0,slab,.049,.304,{offset:j*1.527});
      if (detailed && j%3 !== 2) {
        for (const d of [-1,1]) {
          b.box(m.concrete,0x242223,d*(slab/2-.019),h+.024,0,.035,.002,.087);
        }
      }
    }
    b.box(m.concrete,0x8b8b79,0,-.016,.152,width+.006,.026,.024,{offset:j});
  }
}

function blockwork(b,m,length,rows,decor,random,near,offset) {
  const count = Math.max(1, Math.round(length/.396));
  const unit = length/count;
  const top = rows*.20+.072;
  const stone = {back:true,offset};
  b.box(m.block,0xcac4b1,0,.028,-.085,length+.003,.098,.199,stone);
  if (!near) {
    b.box(m.block,0xfcfcf7,0,(top+.072)/2,-.083,length,top-.072,.155,stone);
  } else {
    for(let row=0;row<rows;++row) {
      const y = .172+row*.20;
      const pierced = decor && row === rows-2;
      if (!pierced) b.box(m.block,0x605d56,0,y,-.085,length,.201,.137);
      for(let i=0;i<count;++i) {
        const x = unit*(i-(count-1)*.5);
        const shade = new T.Color(0xf3f2ec).multiplyScalar(.86+random()*.26);
        if (pierced && i%3 === 1 && unit>.28) {
          // Sukashi blocks with diagonal cast webs and an open diamond.
          for(const sign of [-1,1]) {
            b.box(m.block,shade,x,y+sign*.079,-.085,unit-.006,.036,.16,full);
            b.box(m.block,shade,x+sign*(unit/2-.021),y,-.085,.035,.125,.16,full);
            for (const dx of [-1,1]) {
              const l = x + sign*.008, r = x + sign*(unit/2-.034);
              const a = y+dx*.061;
              const u = [l,a,-.005], v = [r,y,-.005];
              const e = [l,a-dx*.029,-.005], f = [r,y-dx*.012,-.005];
              const order = sign*dx>0;
              const poly = order ? [u,e,f,v] : [u,v,f,e];
              b.face(m.block,shade,...poly,[l,a,l,y,r,y,r,a]);
              for(const [i0,i1] of [[1,2],[3,0],[0,1],[2,3]]) {
                const p = poly[i0], q = poly[i1];
                b.face(m.block,shade,q,p,[p[0],p[1],-.16],[q[0],q[1],-.16],[0,y,unit,y,unit,a,0,a],.72);
              }
            }
          }
        } else {
          b.box(m.block,shade,x,y,-.085,unit-.005,.194+random()*.002,.157+random()*.006,stone);
        }
      }
    }
  }
  b.box(m.concrete,0x807d72,0,top+.008,-.084,length,.022,.178,full);
  b.box(m.concrete,0xddd8cd,0,top+.043,-.084,length+.012,.058,.217,full);
  return top+.071;
}

function fence(b,m,random,lot,length) {
  const {id,near,style} = lot;
  const tim = style === 'cedar';
  const iron = style === 'iron';
  const low = style === 'low';
  // One UV origin per wall run keeps the mineral streaks continuous across
  // the joints while avoiding identical cracks on both sides of each gate.
  const phase = .853*id+.76*length;
  const h = blockwork(b,m,length,tim ? 2 : iron || low ? 3 : 6+id%2,!tim && !low && !iron,random,near,phase);
  if (tim && lot.horiz) {
    const height = 1.192;
    const n = Math.max(1,Math.ceil(length/.945));
    for (let j=0;j<=n;++j) {
      const x = ((j+.5)/(n+1)-.5)*length;
      b.box(m.cedar,0xac9e92,x,h+height/2,-.114,.067,height,.08,full);
    }
    for (let k=0;k<9;k++) {
      const tint = new T.Color(0xa5a39a).multiplyScalar(.71+.4*random());
      b.box(m.wood,tint,0,h+height*((k+.5)/9),-.059,length,height/9-.012,.04,horizontal);
    }
    b.box(m.wood,0x938278,0,h+height,-.08,length+.008,.072,.166,horizontal);
  } else if (tim) {
    const height = 1.07 + (id%3)*.12;
    const n = Math.ceil(length/.143);
    for (let j=0;j<n;++j) {
      const x = ((j+.5)/n-.5)*length;
      const tint = new T.Color(id%3 ? 0xb8aa9d : 0xa5a39c).multiplyScalar(.67+random()*.47);
      b.box(m.wood,tint,x,h+height/2,-.08,length/n-.004,height-random()*.008,.03,
        {back:true,offset:.493*j,offsetV:.836*j});
      if(near && j%2===1){ // Dark iron cut nail, with a tapering rust streak below.
        for(const row of [.21,height-.17]) {
          const nx=x+length/n*.18, ny=h+row;
          b.face(m.metal,0x664738,[nx+.004,ny,-.0629],[nx-.004,ny,-.0629],[nx-.001,ny-.025-(j%4)*.009,-.0629],null,[0,0,1,0,.5,1]);
          b.box(m.metal,0x514b46,nx,ny,-.061,.011,.012,.006);
        }
      }
      if (near && j%2===0) {
        b.box(m.cedar,0xac998d,x+length/n*.5,h+height/2,-.055,.026,height,.027);
      }
    }
    for (const y of [.22,height-.17]) {
      b.box(m.cedar,0xbdb9b2,0,h+y,-.116,length,.072,.045,horizontal);
    }
    b.box(m.wood,0x97908d,0,h+height,-.08,length+.02,.062,.188,horizontal);
    b.box(m.zinc,0x7e7164,0,h+height+.034,-.08,length+.024,.021,.201,full);
  } else if (iron) {
    const n = Math.ceil(length/.106);
    for (let i=0;i<=n;++i) {
      b.box(m.metal,0x575c5d,(i/n-.5)*length,h+.375,-.082,.018,.75,.027,full);
    }
    for(const offset of [.069,.726]) {
      b.box(m.metal,0x5f5e59,0,h+offset,-.082,length,.035,.062,full);
    }
  }
}

function roofedGate(b,m,lot) {
  // A shallow tile-covered timber gate, set on stone shoes.
  const tint = 0x96867a;
  b.box(m.cedar,tint,0,2.01,-.101,2.106,.191,.276,horizontal);
  b.box(m.wood,0x7e7c75,0,1.916,-.1,1.594,.092,.172,horizontal);
  for (const sign of [-1,1]) {
    const x = sign*.823;
    b.box(m.wood,tint,x,1.845,-.118,.259,.446,.307,full);
    b.box(m.cedar,0xa6998f,x,1.962,-.117,.172,.138,.634,full);
    b.box(m.wood,0xc8b298,x,1.831,-.051,.293,.06,.437,full);
    const mid = sign*.343;
    for (const d of [-1,1]) {
      b.box(m.cedar,tint,mid+d*.315,.996,-.149,.059,1.742,.069,full);
      b.box(m.cedar,tint,mid,.996+d*.835,-.154,.602,.073,.063,horizontal);
    }
    for (let j=0;j<11;++j) {
      const sx = mid + .568*((j+.5)/11-.5);
      b.box(m.wood,tint,sx,1.218,-.158,.026,1.226,.044,full);
    }
    b.box(m.cedar,tint,mid,.621,-.148,.693,.059,.072,horizontal);
    b.box(m.wood,0x887a6e,mid,.395,-.162,.57,.419,.046,full);
    b.box(m.metal,0x8d8c81,sign*.046,.92,-.108,.023,.156,.038,full);
    b.rotate(0,-.187,sign===1?0:Math.PI,() => {
      b.box(m.wood,0x797065,0,2.105,.222,2.223,.083,.455,{pitch:-.31,back:true});
      b.box(m.tile,lot.tile,0,2.179,.226,2.244,.077,.479,{pitch:-.31,back:true});
      for (let k=0;k<10;k++) {
        const a = 2.164*(k/9-.5);
        b.tube(m.tile,lot.tile,a,2.302,0,a,2.146,.501,.053,8,true);
        b.tube(m.tile,0xdedbd3,a,2.146,.501,a,2.146,.517,.034,8,true);
      }
    });
  }
  b.box(m.tile,lot.tile,0,2.301,-.187,2.364,.124,.212,full);
  b.tube(m.tile,lot.tile,-1.226,2.374,-.187,1.226,2.374,-.187,.077,8,true);
}

function letterbox(b,m,postX,height,id) {
  b.box(m.metal,0x252a2a,postX,height,.045,.322,.166,.097,full);
  b.box(m.metal,id%3===0 ? 0x962524 : 0x6a706f,postX,height,.095,.305,.147,.012,full);
  b.box(m.metal,0x121419,postX,height+.027,.103,.247,.028,.008);
  b.box(m.metal,0xa0a49f,postX,height+.051,.115,.264,.017,.034,{pitch:-.24});
  b.box(m.metal,0xdfdbca,postX,height-.031,.105,.087,.025,.005);
}

export function gate(b,m,ctx,lot) {
  const {id,near,style} = lot;
  const hasLight = lot.lit;
  const stone = style==='block' || style==='iron';
  const tall = style !== 'low';
  const postH = !tall ? 1.34 : stone ? 1.57 : 1.66;
  const post = stone || !tall ? m.concrete : m.wood;
  const gateTint = stone ? 0x4f5555 : 0x433731;
  b.box(m.concrete,0xe2ddd3,0,.037,-.34,1.77,.092,.707,full);
  b.box(m.concrete,0xc3b6a7,0,.012,.04,1.67,.041,.067,full);
  for (const sign of [-1,1]) {
    const x = sign*.823;
    b.box(post,stone ? 0xecdfcb : 0xc6b6a7,x,postH/2,-.118,.261,postH,.309,full);
    b.box(m.block,0xc5bab1,x,.102,-.118,.285,.204,.326,full);
    b.box(m.concrete,0xb6aea6,x,postH+.026,-.118,.32,.064,.355,full);
    b.box(m.tile,0xf7f2e9,x,postH+.061,-.118,.337,.024,.369,full);
    if (tall && !lot.roofed) {
      const gx = .342*sign, w = .662;
      const n = id%3===1 ? 12 : 7;
      for (const o of [-1,1]) {
        b.box(m.metal,gateTint,gx+o*(w/2-.023),.637,-.185,.046,1.01,.058,full);
        b.box(m.metal,gateTint,gx,.637+o*.457,-.185,w-.087,.067,.054,full);
        b.box(m.metal,0x28221e,sign*.689,.614+o*.345,-.179,.05,.086,.033,full);
      }
      for (let col=0;col<n;++col) {
        const spacing = (w-.09)/n;
        b.box(m.metal,gateTint,gx+((col+.5)/n-.5)*(w-.09),.637,-.185,
          id%3===1 ? spacing-.017 : .017,.857,.024,full);
      }
      if (near) b.box(m.metal,0x95908c,sign*.033,.883,-.14,.024,.192,.046,full);
    }
  }
  if (lot.roofed) roofedGate(b,m,lot);
  const p = id%2 ? -.823 : .823;
  letterbox(b,m,p,.886,id);
  b.box(m.metal,0x303434,p,1.254,.048,.209,.116,.025);
  b.panel(m.plate,white,p,1.254,.061,.203,.109,region(id%16,0,.5));
  b.box(m.metal,0x272823,-p,1.105,.051,.098,.161,.04);
  b.box(m.metal,0x8d8c89,-p,1.1,.073,.088,.136,.006);
  b.box(m.glass,0x141418,-p,1.13,.08,.073,.043,.006);
  b.box(m.metal,0x282d32,-p,1.069,.081,.039,.025,.008);
  if (id%3 !== 1) b.panel(m.plate,white,-p,1.263,.044,.158,.08,region(id%16,.5,1));
  if (hasLight) {
    const y = postH+.195, lx = id%3===1 ? -p : p;
    b.box(m.metal,0x41403a,lx,y-.093,-.107,.154,.066,.142,full);
    b.box(m.light,white,lx,y,-.107,.145,.156,.128,full);
    for (const d of [-1,1]) {
      b.box(m.metal,0x484138,lx+.068*d,y,-.035,.009,.155,.012);
    }
    b.box(m.metal,0x484138,lx,y+.088,-.107,.198,.03,.192,full);
    b.box(m.metal,0x484138,lx,y+.109,-.107,.114,.021,.104,full);
    ctx.light(...b.point(lx,y,.081).toArray(),0xffb46c,3.6,4.8,'porch');
  }
}

export function boundary(b,m,ctx,lot,random) {
  const {side,s,width,gateS} = lot;
  const limits = [[s-width/2,gateS-.938],[gateS+.938,s+width/2]];
  for (const [a,d] of limits) {
    const len = alignStreet(b,ctx.center,side,a,d,2.46);
    if (len>.06) fence(b,m,random,lot,len);
  }
  alignStreet(b,ctx.center,side,gateS-.94,gateS+.94,2.46);
  gate(b,m,ctx,lot);
}
