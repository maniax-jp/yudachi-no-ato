import * as T from 'three';
import { dressStreet } from './props-street.js';

const pi = Math.PI;
const metal = 0x7d7e7a, tire = 0x282726, hose = 0xada892, iron = 0x545654;
const axis = [0, 0, 0];
const sides = [-1, 1];

function weatheredSteel(b) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  let n = 1749;
  const rnd = () => (n=Math.imul(n,1664525)+1013904223>>>0)/4294967296;
  c.fillStyle = '#fdfdf9';
  c.fillRect(0,0,256,256);
  // Moisture sits in the lower folded joint. Runoff carries small spots of
  // corrosion down from the top seam and the outer fixing screws.
  const border = c.createLinearGradient(0,0,0,256);
  border.addColorStop(0,'#74462a77');
  border.addColorStop(.079,'#4736270d');
  border.addColorStop(.74,'#7c604206');
  border.addColorStop(1,'#4c372776');
  c.fillStyle = border;
  c.fillRect(0,0,256,256);
  for (let i=0;i<135;i++) {
    const x = rnd()*256, h = 3+216*rnd()**2;
    const s = c.createLinearGradient(0,0,0,h);
    s.addColorStop(0,'#7044252f');
    s.addColorStop(1,'#73664b00');
    c.fillStyle = s;
    c.fillRect(x,0,.45+2*rnd(),h);
  }
  for (let i=0;i<8600;i++) {
    const x = rnd()*256;
    const edge = i%3===1?256*rnd()**5:256*rnd();
    c.fillStyle = edge<9?'#6f3c2145':'#584c380e';
    c.fillRect(x,i%2?edge:256-edge,1+rnd(),1);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return b.finish('Oxidised appliance casing',.66,.09,{map});
}

function outdoorUnit(b) {
  b.materials.casing ??= weatheredSteel(b);
  const shell = b.pick([0xbfb49f,0xa8a08d,0xabaeaa,0xa6afa8]);
  for (const side of sides) {
    const x = .281*side;
    b.box([x,.039,0],[.104,.078,.36],0x807d73,'matte');
    b.box([x,.096,0],[.084,.037,.287],iron,'steel');
    for (const z of [-.127,.127]) b.rod([x,.111,z],[x,.122,z],.017,metal,'steel',6);
  }
  b.box([0,.394,0],[.818,.571,.294],shell,'casing',axis,.026);
  b.box([0,.678,0],[.833,.026,.31],shell,'casing',axis,.009);
  b.box([.161,.404,.147],[.006,.505,.005],0x766f5f);
  b.box([.34,.397,.15],[.012,.517,.006],0xc5c2ae);
  b.box([.288,.617,.151],[.14,.039,.008],0x334e60);
  b.sign([.264,.276,.151],.102,.166,9);
  for (const y of [.16,.601]) b.bulb([.376,y,.15],[.007,.007,.005], iron,'steel',axis,6);
  const x = -.124, y = .388;
  b.rod([x,y,.135],[x,y,.161],.242,shell,'matte',26,.234);
  b.rod([x,y,.159],[x,y,.163],.224,0x242827,'matte',26);
  for (let j=0;j<5;j++) {
    const a = j*2*pi/5;
    b.bulb([x+.125*Math.cos(a),y+.125*Math.sin(a),.164],[.09,.063,.007],0x474948,'matte',[0,0,a+.29],8);
  }
  b.rod([x,y,.16],[x,y,.187],.056,0x86857d,'steel',13);
  b.ring([x,y,.174],.225,.006,metal,'steel',axis,26,4);
  for (let j=-12;j<=12;j++) {
    const dy = .0176*j, dx = Math.sqrt(.225*.225 - dy*dy);
    b.box([x,y+dy,.18],[2*dx,.004,.005],shell,'matte');
  }
  for (let j=-2;j<=2;j++) {
    const dx=.075*j, dy=Math.sqrt(.225*.225 - dx*dx);
    b.box([x+dx,y,.183],[.007,2*dy,.006],shell,'matte');
  }
  for (let j=-4;j<=4;j++) {
    b.box([-.41,.39,.024*j],[.006,.423,.012],iron);
  }
  b.box([.434,.364,-.066],[.096,.293,.151],shell,'casing',axis,.026);
  for (let j=0;j<2;j++) {
    b.tube([[.451,.298,.014],[.494,.258,.019],[.542+j*.05,.288,.011],[.588+j*.046,.632,-.102],
      [.638+j*.046,.72,-.227],[.638+j*.046,.729,-.35]],.021,j===1?0xcfc5af:hose,'matte',8,6);
  }
  b.tube([[-.292,.123,.011],[-.347,.025,.09],[-.437,.013,.124],[-.594,.013,.139]],.015,hose,'matte',8,5);
}

function leafShape(slim) {
  const g = new T.BufferGeometry();
  // Leaves curve down towards the tip and fold along their mid-rib.
  const p = [0,0,0, -.5,.316,.013, 0,.418,.028, .5,.36,.013,
    -.39,.72,.006, 0,.738,-.009, .353,.741,.013, -.034,1,-.108];
  for (let i=0;i<p.length;i+=3) p[i+2] *= slim ? 1.9 : .86;
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  const shade = [.45,.71,.97,.71,.85,1,.9,1.18];
  g.setAttribute('color',new T.Float32BufferAttribute(shade.flatMap(c=>[c,c,c*.89]),3));
  g.setIndex([0,2,1,0,3,2, 1,2,5,1,5,4, 2,3,6,2,6,5, 4,5,7,5,6,7]);
  g.computeVertexNormals();
  return g;
}

const broad = leafShape(false), long = leafShape(true);

function pot(b, r, h, rich) {
  const unglazed = b.rand()<.63;
  const mat = unglazed ? 'matte' : 'gloss';
  const clay = unglazed
    ? b.pick([0x996046,0x9a573c,0xb26d48,0xca8566,0x844e32])
    : b.pick([0x657473,0x415b64,0xe3ddd2,0x576a54,0x8d8876]);
  const rim = new T.Color(clay).multiplyScalar(1.26);
  const base = new T.Color(clay).multiplyScalar(.59);
  const n = rich ? 14:9;
  b.rod([0,-.004,0],[0,.058*h,0],r*.714,base,mat,n,r*.726);
  b.rod([0,.047*h,0],[0,h*.892,0],r*.694,clay,mat,n,r*.945,true);
  b.rod([0,h*.843,0],[0,h*.984,0],r,rim,mat,n,r*1.031);
  b.rod([0,h*.981,0],[0,h*.991,0],r*.931,0x32291f,'matte',n);
  if (rich) {
    b.ring([0,h,0],r*.953,r*.071,rim,mat,[pi/2,0,0],n,4);
    if (unglazed) b.rod([0,h*.776,0],[0,h*.809,0],r*.926,base,mat,n);
    for (let j = 0; j < 7; j++) {
      const t = b.rand()*pi*2, d = r*.84*b.rand();
      b.bulb([d*Math.cos(t),h,d*Math.sin(t)],[.012,.006,.009],b.pick([0x534733,0x78604b,0x403328]),'matte',axis,5);
    }
  }
}

function spray(b, origin, len, shade, narrow, count) {
  const base = b.rand()*pi;
  for (let j=0;j<count;j++) {
    const angle = j*2.39996+base;
    const a = j/count;
    const tilt = (.13 + a*1.29 + b.rand()*.36) * (narrow?.78:1);
    const length = len*(.5+b.rand()*.72);
    const width = length*(narrow?.06:.25)*(.62+b.rand()*.6);
    const pigment = new T.Color(shade).multiplyScalar((1.13 - a*.4)*(.59 + b.rand()*.74));
    const rot = new T.Quaternion().setFromEuler(new T.Euler(tilt,angle,b.rand()-.5,'YXZ'));
    b.stamp(narrow?long:broad,pigment,'leaf',origin,[width,length,length],rot);
  }
}

function floretGeometry() {
  const g = new T.BufferGeometry();
  const positions = [0,0,0], colors = [.88,.82,.39], indices = [];
  for (let j=0; j<4; j++) {
    const a = pi*j/2, first = 1+j*5;
    for (const [x,y,z,shade] of [
      [-.37,.06,.43,.62],[-.34,.27,.91,1.12],[.08,.21,1,1.34],
      [.339,.238,.827,1.15],[.321,.09,.4,.87]
    ]) {
      positions.push(x*Math.cos(a)+z*Math.sin(a),y,z*Math.cos(a)-x*Math.sin(a));
      colors.push(shade,shade,shade);
    }
    for (let t=0; t<4; t++) indices.push(0, first+t, first+t+1);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
const floret = floretGeometry();

function flowering(b,p,color) {
  // Small outward-facing florets around the domed head of a hydrangea.
  b.bulb([p[0],p[1]+.013,p[2]],[.034,.026,.034],0x637644,'matte',axis,6);
  for (let k=0;k<9;k++) {
    const az = k*2.4;
    const d = Math.sqrt(k/9)*.052;
    const point = [p[0]+Math.sin(az)*d,p[1]+.041-d*.73,p[2]+Math.cos(az)*d];
    const tone = new T.Color(color).multiplyScalar(.71 + b.rand()*.38);
    const rot = new T.Quaternion().setFromEuler(new T.Euler(d*21,az,.23,'YXZ'));
    b.stamp(floret,tone,'leaf',point,[.031,.029,.033],rot);
  }
}

function plant(b, rich, variety) {
  const d = b.rand();
  const r = .098 + d*.087;
  const h = r*(1.09+b.rand()*.91);
  pot(b,r,h,rich);
  const type = variety ?? b.pick([0,1,1,2,3,4]);
  const shade = b.pick([0x65804c,0x698444,0x3e683d,0x557646,0x385330,0x496234,0x7c9246]);
  const bloom = b.pick([0xdc8d8d,0xcab4d2,0xa199c8,0x858ec2,0xc45751]);
  const reach = r * (type === 2 ? 3.2 : 2.02);
  if (type < 3) {
    spray(b,[0,h-.017,0],reach,shade,type===2,rich?28:13);
    if (type===1) {
      for (let j=0;j<3;j++) {
        const a = j*2.4, y = h + reach*(.83+b.rand()*.81);
        const point = [r*1.02*Math.cos(a),y,r*.82*Math.sin(a)];
        b.rod([0,h,0],point,.004,0x628749,'matte',4);
        flowering(b,point,bloom);
      }
    }
  } else {
    const height = r*(3.3+b.rand()*2.59);
    const top = [0,h+height,0];
    b.rod([0,h,0],top,.016,0x675541,'matte',6,.006);
    spray(b,top,r*1.18,shade,false,8);
    const count = rich?11:6;
    for (let j=0;j<count;j++) {
      const a = j*2.39996;
      const ratio = j/count;
      const dx=r*(1.39-ratio*.67);
      const p = [dx*Math.cos(a),h+height*(.31+.66*ratio),dx*Math.sin(a)];
      b.rod([0,p[1]-height*.194,0],p,.006,0x655035,'matte',4,.003);
      spray(b,p,r*.917,shade,false,rich?10:6);
      if (type===4 && j%4===0) flowering(b,p,bloom);
    }
  }
}

function pavementWeeds(b, blocked) {
  for (const side of sides) {
    for (let i=0;i<68;i++) {
      const s = -8 + b.rand()*48;
      if (blocked(side,s,.08)) continue;
      b.street(side,s,2.372);
      const len = .056 + b.rand()*.154;
      const pigment = b.pick([0x547142,0x657447,0x818a51]);
      spray(b,[0,-.012,0],len,pigment,true,8);
      if (b.rand() < .6) spray(b,[.07,-.014,.017],len*.51,pigment,false,6);
    }
  }
}

// Low step-through commuter bicycle with a wire shopping basket.
function bicycle(b, paint) {
  const chrome = 0xbebfbc;
  const tube = (p, q, r, color=paint) => b.rod(p,q,r,color,'steel',6);
  const rear = [-.503,.329,0], front = [.513,.329,0];
  const crank = [-.102,.277,0], seat = [-.238,.735,0], fork = [.431,.621,0];
  b.tube([seat,[-.152,.448,0],[-.045,.346,0],[.136,.351,0],[.419,.713,0]],.022,paint,'steel',11,6);
  tube([.41,.758,0],fork,.025);
  tube([.414,.741,0],[.381,.901,0],.014,chrome);
  for (const p of [rear,front]) {
    const [x,y,z] = p;
    b.ring(p,.304,.025,tire,'matte',axis,32,6);
    b.ring(p,.276,.009,chrome,'steel',axis,32);
    tube([x,y,-.056],[x,y,.056],.023,metal);
    for (let i=0;i<24;i++) {
      const t = 2*pi*i/24;
      tube([x,y,i%2?.031:-.031],[x+.273*Math.cos(t),y+.273*Math.sin(t),0],.00169,metal);
    }
    const mudguard = [];
    for(let i=0;i<=12;i++) {
      const a=(i/12-.5)*pi+(p===front?-.518:.27);
      mudguard.push([x+.356*Math.sin(a),y+.356*Math.cos(a),z]);
    }
    b.tube(mudguard,.021,paint,'steel',20,5);
  }
  tube(crank,seat,.018);
  tube(seat,[-.26,.804,0],.014,chrome);
  b.bulb([-.229,.819,0],[.126,.042,.09],0x422e25,'matte');
  b.box([-.522,.708,0],[.429,.018,.122],metal,'steel');
  b.box([-.744,.652,0],[.043,.057,.058],0x9d2219,'gloss');
  for(const d of sides) {
    const at = (x,y,z) => [x,y,d*z];
    tube(at(-.5,.331,.049),at(-.222,.689,.024),.009);
    tube(at(-.5,.331,.049),at(-.112,.277,.02),.012);
    tube(at(-.5,.331,.062),at(-.62,.709,.047),.006,metal);
    tube(at(-.5,.331,.062),at(-.695,.709,.047),.006,metal);
    b.tube([fork,at(.44,.568,.042),at(.46,.391,.044),at(.513,.329,.044)],.012,paint,'steel',8,5);
    b.tube([[.381,.891,0],at(.373,.926,.16),at(.317,.943,.214),at(.237,.943,.241)],.011,chrome,'steel',6,5);
    tube(at(.304,.943,.224),at(.214,.943,.253),.019,tire);
    tube(at(-.104,.277,.082),at(-.11+.113*d,.277+.082*d,.082),.012,chrome);
    b.box(at(-.11+.113*d,.277+.082*d,.126),[.067,.029,.09],tire);
    tube(at(.515,.334,.027),at(.608,.691,.099),.006,metal);
    tube(at(.503,.334,.019),at(.792,.546,.024),.003,metal);
    b.tube([at(.32,.948,.209),at(.491,.846,.181),at(.446,.723,.106),at(.425,.569,.015)],.004,tire,'matte',10,4);
  }
  b.ring([-.104,.277,.057],.085,.009,metal,'steel');
  b.ring([-.502,.33,.057],.038,.007,metal,'steel');
  tube([-.503,.368,.057],[-.104,.362,.057],.004,tire);
  tube([-.503,.292,.057],[-.104,.192,.057],.004,tire);
  tube([-.491,.321,.041],[-.599,.006,.18],.011,iron);
  b.rod([.682,.636,0],[.757,.636,0],.036,iron,'steel',8,.041);
  b.bulb([.759,.636,0],[.013,.033,.033],0xebdfbc,'gloss');
  for (let i=0;i<=5;i++) {
    const y = .703+i*.039, w = .147+.005*i, l = .108+.004*i;
    for(const d of sides) {
      b.box([.569,y,d*w],[l*2,.006,.006],iron,'steel');
      b.box([.569+d*l,y,0],[.006,.006,w*2],iron,'steel');
    }
  }
  for (let i=0;i<=8;i++) {
    const a = (i-4)*.25;
    for(const d of sides) {
      tube([.569+.108*a,.703,d*.147],[.569+.128*a,.898,d*.172],.0026,iron);
      tube([.569+d*.108,.703,.147*a],[.569+d*.128,.898,.172*a],.0026,iron);
    }
  }
}

function mirror(b, side, s) {
  const amber = 0xcf5723;
  b.setFrame(b.ctx.center(s)+side*2.202,0,-s,-.39*side);
  b.rod([0,0,0],[0,3.02,0],.042,amber,'gloss',10);
  b.rod([0,0,0],[0,.097,0],.083,0x665b50,'matte',9);
  for(const y of [1.194,1.683,2.613,2.981]) b.rod([0,y,0],[0,y+.032,0],.051,metal,'steel',10);
  b.box([0,1.462,.058],[.162,.551,.02],0xd2cabc,'steel');
  b.sign([0,1.462,.069],.155,.547,6);
  b.rod([0,2.786,0],[0,2.803,.124],.05,iron,'steel');
  b.ring([0,2.801,.135],.324,.023,amber,'gloss',axis,28,6);
  b.bulb([0,2.801,.126],[.333,.333,.078],amber,'gloss',axis,20);
  b.materials.mirror = b.finish('Road mirror',.18,.94);
  b.bulb([0,2.801,.144],[.316,.316,.105],0xbec8cf,'mirror',axis,28);
}

function fallenLeaves(b) {
  for (const side of sides) {
    for (let j=0;j<42;j++) {
      const s = -6+42*b.rand();
      const d = 2.022 - b.rand()**3 * 1.271;
      b.street(side,s,d);
      const pitch = .5*pi - .041;
      const turn = b.rand()*2*pi;
      const tone = b.pick([0xa87937,0xbd7d36,0x916144,0x6c6340,0x776133,0x6d583b]);
      b.stamp(broad,tone,'leaf',[0,.002,0],[.021+b.rand()*.041,.052+b.rand()*.075,.046],
        new T.Quaternion().setFromEuler(new T.Euler(pitch,turn,0,'YXZ')));
    }
  }
}

export function dressFronts(b,poles) {
  // Reserve a span along each facade so wheel rims, doors, pots and poles
  // keep their clearances even when frontage widths or gates change.
  const reserved = poles.map(({side,s})=>[side,s,.228]);
  for (const lot of b.ctx.lots) reserved.push([lot.side,lot.gateS,1.022]);
  const blocked = (side,s,r) => reserved.some(([d,t,h])=>side===d && Math.abs(s-t)<r+h);
  function place(side, near, half, offset, draw, steps=10) {
    for(let i=0;i<=steps;i++) {
      const s = near + (i%2 ? -1:1) * .144 * Math.ceil(i/2);
      if (blocked(side,s,half)) continue;
      reserved.push([side,s,half]);
      b.street(side,s,offset);
      draw(s);
      return true;
    }
    return false;
  }
  place(1,4.71,.929,2.13,()=>bicycle(b,0x68868a),16);
  place(-1,18.74,.42,2.201,s=>mirror(b,-1,s));
  place(-1,28.1,.934,2.121,()=>bicycle(b,0x863f35),18);
  for (const [side,s] of [[-1,7.51],[1,1.84],[-1,13.27],[1,18.72],[1,30.38],[-1,38.54],[-1,-6.67],[1,-8.91]]) {
    place(side,s,.72,2.174,()=>outdoorUnit(b));
  }
  for (const [side,near,count,species] of [
    [-1,2.42,5], [1,2.82,3,[1,3,2]], [-1,4.99,2,[4,0]], [1,6.3,4,[2,0,3,1]],
    [-1,8.63,3,[2,1,3]], [-1,14.76,3],
    [1,15.91,4], [1,21.21,3], [-1,23.93,2], [1,28.97,4], [-1,33.76,2], [1,36.12,3],
    [-1,-1.77,4],[1,-3.53,4],[-1,-8.31,2],[1,-11.26,3]
  ]) {
    for (let i=0;i<count;i++) {
      const s = near + (i%2?-1:1) * Math.ceil(i/2) * .396;
      place(side,s,.19,2.067+b.rand()*.131,()=>plant(b,near>-9 && near<25,species?.[i]),8);
    }
  }
  dressStreet(b,place);
  pavementWeeds(b,blocked);
  fallenLeaves(b);
}
