import { FacadeBatch } from './houses-batch.js';
import { finishes, region, roomPalette } from './houses-finish.js';
import { alignStreet, drainage, boundary, gate } from './houses-wall.js';
import { roof, hood } from './houses-roof.js';

const full = {back:true};
const white = 0xffffff;

// Frontages are composed in metres. End station, fence, setback from fence,
// eave, ridge across street, boarding, entrance offset, lit rooms, balcony.
// The two deep gardens leave space for mature trees and a view between roofs.
const fronts = [
  [
    [-14.7,'block',1.4,5.78,0,1,-1.84,'g',0],
    [-6.9,'cedar',2.3,5.61,1,2,2.05,'pa',1],
    [1.45,'iron',1.32,6.12,0,0,-1.96,'gb',1],
    [9.28,'block',1.76,5.70,1,1,-1.64,'pgb',1],
    [18.25,'cedar',3.02,5.37,0,2,2.30,'ga',0],
    [24.96,'low',1.26,5.82,0,0,-1.64,'pb',0],
    [32.82,'block',1.51,6.25,1,0,1.86,'g',1],
    [41.15,'iron',1.93,5.81,0,1,-2.31,'pa',1],
    [48.44,'cedar',1.54,5.66,1,1,1.76,'b',0],
    [55.90,'block',1.91,5.54,0,0,-1.62,'pga',0],
    [64.00,'block',2.23,5.81,1,1,-2.37,'pa',1]
  ],
  [
    [-14.05,'cedar',1.90,5.50,1,1,2.04,'ap',0],
    [-6.03,'low',1.18,5.92,0,0,-2.12,'g',0],
    [2.11,'low',1.48,5.68,0,2,1.91,'pga',1],
    [10.35,'cedar',3.13,5.73,0,1,2.15,'ag',0],
    [17.57,'iron',1.57,6.08,1,0,-1.74,'pg',1],
    [26.25,'block',1.34,5.64,0,2,2.02,'ba',0],
    [33.49,'cedar',2.57,5.92,1,1,-1.59,'pag',1],
    [40.18,'low',1.39,5.42,0,0,-1.67,'b',0],
    [47.91,'block',1.70,5.82,1,0,1.85,'ga',1],
    [56.92,'iron',1.80,5.69,0,2,-2.26,'pb',0],
    [64.00,'cedar',1.42,5.92,1,1,1.72,'g',1]
  ]
];

function litPane(b,m,ctx,x,y,w,h,id) {
  const tile=(id+5*(id>>4))%16, [colour,gain]=roomPalette[tile];
  b.panel(m.room,white,x,y,.071,w,h,region(tile));
  const power=.89*gain*w*h;
  const stats=ctx.windowStats??={count:0,perPalette:Array(16).fill(0),minPower:Infinity,maxPower:0};
  stats.count++;stats.perPalette[tile]++;stats.minPower=Math.min(stats.minPower,power);stats.maxPower=Math.max(stats.maxPower,power);
  ctx.light(...b.point(x,y,.273).toArray(),colour,power,4.4,'window');
}

function windowBay(b,m,ctx,lot,x,y,w,h,room,lit,features={}) {
  const {near,frame} = lot;
  const {shoji=false,guard=false,shutter=0,side=false} = features;
  const y0 = y-h/2, id = lot.id*3+room;
  b.box(m.metal,0x242022,x,y,.032,w+.10,h+.109,.067);
  if (lit) {
    litPane(b,m,ctx,x,y,w,h,id);
  } else {
    b.panel(m.glass,id%2 ? 0x586875 : 0x415361,x,y,.069,w,h,region(id%16));
  }
  const panels = w>2.48 ? 4 : 2;
  for (const sign of [-1,1]) {
    b.box(m.metal,frame,x+sign*w/2,y,.094,.052,h+.065,.068);
    b.box(m.metal,frame,x,y+sign*h/2,.093,w+.068,.045,.065);
  }
  for (let i=1;i<panels;++i) {
    b.box(m.metal,frame,x+w*(i/panels-.5),y,.091,i%2===0?.063:.037,h,.039);
  }
  if (!side || near) {
    b.box(m.metal,frame,x,y0+h*.382,.091,w,.029,.037);
    b.box(m.zinc,lot.sill,x,y0-.059,.099,w+.176,.056,.197,{pitch:-.072});
    if (near && !side) {
      if (shoji) {
        for (let i=1;i<panels*3;++i) if (i%3!==0) {
          b.box(m.metal,frame,x+w*(i/(panels*3)-.5),y,.078,.012,h,.013);
        }
        for (let i=1;i<6;++i) b.box(m.metal,frame,x,y0+i*h/6,.078,w,.011,.014);
      }
      if (guard) {
        const n = Math.ceil((w+.1)/.109);
        for (let j=0;j<=n;j++) {
          b.box(m.metal,frame,x+(w+.1)*(j/n-.5),y,.224,.016,h+.076,.021,full);
        }
        for (const sign of [-1,1]) {
          b.box(m.metal,frame,x,y+sign*h*.46,.212,w+.151,.036,.042,full);
        }
      }
      if (shutter) {
        // Storage pocket for the sliding storm shutters
        const xs = x+shutter*(w/2+.295);
        b.box(m.wood,lot.trim,xs,y,.068,.536,h+.103,.139);
        for(let k=0;k<10;++k) {
          b.box(m.cedar,lot.trim,xs,y+h*((k+.5)/10-.5),.159,.496,.032,.048,{along:true});
        }
      }
    }
  }
}

function balcony(b,m,lot,x,y,w,depth) {
  const col = lot.frame, high = 1.023;
  b.box(m.concrete,0xeae9da,x,y,depth/2,w,.136,depth,full);
  b.box(m.zinc,lot.sill,x,y-.012,depth,w+.045,.16,.073,full);
  for (const sign of [-1,1]) {
    const xs = x+sign*(w/2-.061);
    b.tube(m.metal,col,xs,y-.721,0,xs,y-.046,depth*.841,.04,6);
    for (const h of [.189,high]) {
      b.box(m.metal,col,xs,y+h,depth/2,.045,.045,depth,full);
    }
    for (let j=0;j<7;j++) {
      b.box(m.metal,col,xs,y+high/2,(j+.5)/7*(depth-.048),.018,high,.023,full);
    }
  }
  const n = Math.ceil(w/.112);
  for (let j=0;j<=n;++j) {
    const post = j===0 || j===n || j%11===0;
    const xs = x+(j/n-.5)*(w-.094);
    b.box(m.metal,col,xs,y+(post?.5:.568),depth-.044,post?.042:.018,post?high:high-.151,post?.049:.021,full);
  }
  b.box(m.metal,col,x,y+.162,depth-.044,w,.057,.046,full);
  b.box(m.metal,col,x,y+high,depth-.044,w,.049,.069,full);
  b.box(m.metal,0x827a67,x,y+high+.027,depth-.044,w+.02,.016,.076,full);
  if (lot.near) {
    // Pair of folding clothesline supports and the stainless drying pole.
    for(const a of [-1,1]) {
      const xs = x + a*w*.345;
      b.tube(m.metal,col,xs,y+high-.241,depth-.052,xs,y+high+.488,depth+.119,.018);
      b.tube(m.metal,col,xs,y+high+.479,depth+.116,xs,y+high+.477,depth+.219,.019);
    }
    b.tube(m.metal,0xabb6bd,x-w*.47,y+high+.509,depth+.173,x+w*.47,y+high+.509,depth+.173,.019,8,true);
  }
}

function entrance(b,m,ctx,lot,x) {
  const trim = lot.trim;
  const width = lot.board ? 1.514 : 1.342;
  const mid = 1.267;
  b.box(m.wood,0x4d4242,x,mid,.023,width+.199,2.19,.076);
  if (lot.lit) litPane(b,m,ctx,x,1.493,width,1.588,lot.id);
  else b.panel(m.glass,0x364853,x,1.481,.074,width,1.614,region(lot.id%16));
  b.box(m.cedar,trim,x,.436,.084,width,.512,.051);
  b.box(m.cedar,trim,x,2.08,.091,width+.1,.071,.101,{along:true});
  b.box(m.wood,trim,x,.651,.091,width+.1,.069,.095,{along:true});
  for(const i of [-1,0,1]) {
    b.box(m.wood,trim,x+i*width/2,mid,.099,.074,2.121,.101);
  }
  if (lot.near) {
    for(let i=1;i<18;i++) {
      b.box(m.wood,trim,x+width*(i/18-.5),1.488,.10,.022,1.607,.038);
    }
    for (const sign of [-1,1]) {
      b.box(m.metal,0xa7a395,x+sign*.056,1.159,.152,.022,.245,.079);
    }
  }
  b.box(m.concrete,0xc8bdb1,x,.107,.332,width+.35,.218,.708);
  b.box(m.concrete,0xece2d6,x,.059,.726,width+.394,.12,.282);
  hood(b,m,lot,x,2.569,width+.498,Math.min(.95,lot.setback-.194),!!lot.board);
  if (lot.lit) {
    b.box(m.metal,0x373431,x,2.425,.328,.228,.118,.224,full);
    b.box(m.light,white,x,2.351,.328,.198,.069,.185,full);
    ctx.light(...b.point(x,2.227,.374).toArray(),0xffb067,3.83,4.41,'porch');
  }
}

function services(b,m,lot,x,y) {
  // Cable anchor at the gable end; the service drop terminates here.
  b.box(m.metal,0x47484b,x,y,.073,.103,.197,.154);
  b.tube(m.metal,0x25242a,x,y,.088,x,y,.281,.021,6);
  lot.anchor = b.point(x,y,.272);
  if (!lot.near) return;
  b.tube(m.zinc,0x9c9c98,x,y,.054,x,1.672,.054,.016,6);
  b.box(m.zinc,0xc3c1bb,x,1.647,.111,.282,.346,.218);
  b.box(m.glass,0x363e3d,x,1.677,.23,.18,.126,.038);
  b.box(m.metal,0xd7d9d6,x,1.647,.25,.112,.037,.012);
  b.box(m.metal,0x323135,x,1.648,.258,.071,.019,.009);
  for(const sign of [-1,1]) {
    const xs = x+sign*.072;
    b.tube(m.zinc,lot.sill,xs,1.49,.046,xs,.024,.046,.022,6);
  }
}

function house(b,m,ctx,lot,random) {
  const {side,s,width,gateS,board,near,setback,height,lights,hasBalcony} = lot;
  const half = Math.min(width*.457,width*.5-.51);
  const w = half*2;
  const doorX = -side*(gateS-s);
  const direction = Math.sign(doorX);
  const depth = 5.89 + 1.19*random();
  const wallTint = lot.wall;
  const trim = lot.trim;
  b.box(m.concrete,0xd2cbc0,doorX,.048,setback/2-.107,1.526,.065,setback-.174);
  b.box(m.block,0xc7bdb2,0,.202,-depth/2,w+.051,.411,depth+.063,full);
  b.box(m.stucco,wallTint,0,(height+.349)/2,-depth/2,w,height-.349,depth,{back:true,offset:lot.id*.741});
  b.box(m.zinc,lot.sill,0,.412,.028,w+.117,.05,.109);
  // Split floor band and corner posts are picked out on the older frames.
  if (board) {
    const y = board===2 ? height-.131 : 2.93;
    b.box(m.wood,lot.wood,0,(.423+y)/2,.005,w,y-.423,.037);
    b.box(m.wood,trim,0,2.893,.07,w+.112,.166,.14,{along:true});
    b.box(m.cedar,trim,0,height-.076,.055,w+.142,.123,.116,{along:true});
    for(const sign of [-1,1]) {
      b.box(m.cedar,trim,sign*(half-.021),height*.5,.011,.145,height,.129);
    }
    for(let x=-half+.21;x<half-.173;x+=.191) {
      b.box(m.cedar,trim,x,(.429+y)/2,.033,.02,y-.429,.018);
    }
  } else {
    b.box(m.stucco,wallTint,0,2.854,.024,w+.084,.14,.093);
  }
  const lowerWidth = Math.min(3.106,w*.436);
  const lowerX = -direction*(half*.419-.088);
  windowBay(b,m,ctx,lot,lowerX,1.629,lowerWidth,1.392,1,lights.includes('g'),
    {shoji:board===2,guard:board===0,shutter:board && !hasBalcony ? -direction : 0});
  if (!hasBalcony) hood(b,m,lot,lowerX,2.534,lowerWidth+.588,.532,!!board);
  entrance(b,m,ctx,lot,doorX);

  const top = Math.min(5.016,height-.511), windowWidth = w*.319;
  const wide = lot.id%3!==0;
  for(const sign of [-1,1]) {
    const h = hasBalcony && (wide || sign===-direction) ? top-3.147 : 1.318;
    const x = sign*half*.479;
    windowBay(b,m,ctx,lot,x,top-h/2,windowWidth,h,sign<0?2:3,lights.includes(sign<0?'a':'b'),
      {shoji:board===2 || board===1 && sign===1,shutter:board && !hasBalcony ? sign : 0});
    if (lot.gable && !hasBalcony) hood(b,m,lot,x,top+.133,windowWidth+.314,.369,false);
  }
  if (hasBalcony) {
    balcony(b,m,lot,wide?0:lowerX,3.037,wide?w-.622:w*.514,Math.min(.864,setback-.396));
  }
  for(const sign of [-1,1]) {
    b.rotate(sign*half,-depth/2,sign*Math.PI*.5,() => {
      windowBay(b,m,ctx,lot,-sign*1.071,4.272,1.46,.974,4,false,{side:true});
      if (near) windowBay(b,m,ctx,lot,sign*.794,1.697,1.166,.812,5,false,{side:true});
    });
  }
  services(b,m,lot,-direction*(half-.39),height-.82);
  roof(b,m,lot,w,depth,height);
}

function junction(b,m,ctx,end,random) {
  const dir = Math.sign(end);
  b.origin(ctx.center(end + dir*4.29),-end,dir===1 ? 0 : Math.PI);
  b.box(m.concrete,0x544e4a,0,-.073,-2.31,36,.144,4.62);
  b.box(m.concrete,0x918a81,0,-.029,-8.68,34,.158,8.34);
  b.box(m.concrete,0xb1ada7,0,-.031,-4.413,34,.098,.136);
  b.box(m.zinc,0x817967,0,-.013,-.131,6,.041,.071);
  for(let i=-1;i<=1;i++) {
    const lot = {
      ...ctx.lots[dir>0?i+2:i+20],
      side:-1,s:0,width:7.43,gateS:i===1?-1.87:1.95,
      height:i===0 ? 5.29 : 5.86,gable:i!==0,near:false,
      hasBalcony:i===-1,lit:i===-1,lights:i===0?'a':i===1?'g':'',
      setback:1.5+i*.23,style:'block',roofed:false
    };
    b.rotate(7.43*i,-4.731,0,() => {
      b.rotate(0,-lot.setback,0,() => house(b,m,ctx,lot,random));
      b.rotate(lot.gateS,0,0,() => gate(b,m,ctx,lot));
      const segments = [[-3.715,lot.gateS-.914],[lot.gateS+.914,3.715]];
      for (const [a,d] of segments) {
        b.box(m.block,0xebe3dc,(a+d)/2,.648,-.091,d-a,1.299,.183,full);
        b.box(m.concrete,0xd8d3c7,(a+d)/2,1.331,-.097,d-a,.079,.246,full);
      }
    });
  }
  // The road ends at a narrow perpendicular lane, not a blank slab: repeat
  // the opposite street's kerb stones, patched channels and inspection covers.
  for(const edge of [-4.27,-.26]) for(let j=-19;j<19;j++){
    const xx=j*.81, deep=edge< -2;
    if(!deep && Math.abs(xx)<2.75)continue;
    b.box(m.concrete,j%7?0xaaa6a0:0x8e908a,xx,.014,edge,.798,.082,.22,full);
    if(j%4===0){
      b.box(m.metal,0x40494a,xx,.054,edge,.41,.012,.157);
      for(let t=-3;t<4;t++)b.box(m.zinc,0x998e78,xx+t*.049,.064,edge,.016,.012,.143);
    }
  }
  for(const sign of [-1,1]){
    const x=sign*(5.1+(dir>0?.58:0));
    b.tube(m.zinc,0x596364,x,.026,-3.92,x,3.12,-3.92,.043,8,true);
    b.box(m.metal,0x4d5457,x,2.69,-3.94,.58,.27,.052,full);
    b.panel(m.plate,white,x,2.69,-3.911,.54,.23,region((dir>0?6:11)+(sign>0?1:0),.5,1));
  }
  for (const y of [5.45,5.64,6.41]) {
    b.tube(m.metal,0x262425,-17,y+.107,-3.7,-2,y-.23,-3.7,.016,5);
    b.tube(m.metal,0x262425,-2,y-.23,-3.7,17,y+.081,-3.7,.016,5);
  }
  b.commit();
}

function skyline(b,m,ctx,random) {
  b.origin(0,0,0);
  b.box(m.concrete,0x474445,0,-.186,-21,116,.18,154);
  for(const side of [-1,1]) {
    for(let j=0;j<13;j++) {
      const s = -29 + 8.18*j;
      const h = 4.22 + 4*random(), w = 7.4 + .81*random();
      b.origin(ctx.center(s)+side*(13.26+1.031*random()),-s,-side*Math.PI/2);
      b.box(m.stucco,0xb5a89c,0,h/2-.1,-3.683,w,h+.21,7.373,full);
      b.box(m.tile,0xdcdbd2,0,h,.261,w+.599,.281,.624,full);
      b.box(m.tile,0xbab6ad,0,h+.506,-1.81,w+.595,.24,4.36,{pitch:-.251,back:true});
      b.box(m.tile,0xbab6ad,0,h+.506,-5.898,w+.595,.24,4.36,{pitch:.251,back:true});
      if(j%3===0) {
        b.box(m.zinc,0x90979a,.632,h+1.057,-3.048,1.267,2.082,.921,full);
        b.tube(m.metal,0x4f5151,.951,h+1.981,-3.019,.951,h+3.381,-3.019,.018,5);
      }
    }
  }
  b.commit();
}

export function buildHouses(scene, ctx) {
  const b = new FacadeBatch(scene);
  let seed = 50632;
  const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const m = finishes(ctx.surfaces,random);
  let id = 0;
  for (const side of [-1,1]) {
    let start = -22;
    for (const def of fronts[(side+1)/2]) {
      const [end,style,setback,height,gable,board,gateOffset,lights,hasBalcony] = def;
      const s = (start+end)/2;
      const lot = {
        side,s,width:end-start,gateS:s+gateOffset,id,style,setback,height,gable,board,hasBalcony,
        near:s>-10 && s<40,lights,lit:lights.includes('p'),pitch:.28+.139*random(),
        roofed:id===14 || id===8,horiz:id===4 || id===11,
        wall:[0xe9e3da,0xfff9ec,0xdddaca,0xdbdfde,0xffebcd,0xd8ddd2][id%6],
        wood:[0xd7c2b0,0xaaa7a3,0xc3af9d,0xdad6cb][id%4],
        trim:[0xb2a399,0x948b89,0x9f928c,0x766965][id%4],
        frame:[0x39332d,0x342c25,0x58504b,0x716963,0x302927][id%5],
        tile:[0xa9bacb,0xa8bacb,0xddd8d1,0xf2e9df,0xedeae5,0xb5cbe0][id%6],
        sill:[0x948676,0xddd4cb,0xc9c6be,0xb4afa8][id%4]
      };
      drainage(b,m,ctx.center,side,start,end,random);
      boundary(b,m,ctx,lot,random);
      alignStreet(b,ctx.center,side,s-.3,s+.3,2.46+setback);
      house(b,m,ctx,lot,random);
      ctx.lots.push(lot);
      start=end;
      id++;
      if (end===64 || id%11===4 || id%11===8) b.commit();
    }
  }
  junction(b,m,ctx,-22,random);
  junction(b,m,ctx,64,random);
  skyline(b,m,ctx,random);
}
