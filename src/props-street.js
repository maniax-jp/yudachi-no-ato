// Kerbside belongings are placed by the same reserved-span allocator as
// the bicycle / AC: a net doesn't appear across someone's door or driveway.
const pi=Math.PI
function gasPair(b){
  for(const x of [-.185,.185]){
    const cy=.545,steel=0x9fa5a4;
    b.rod([x,.13,0],[x,.91,0],.15,steel,'steel',16);
    b.bulb([x,.91,0],[.15,.105,.15],steel,'steel',undefined,16);
    b.bulb([x,.14,0],[.15,.082,.15],steel,'steel',undefined,14);
    b.rod([x,.012,0],[x,.105,0],.127,0x616763,'steel',12);
    b.ring([x,cy,0],.15,.006,0x8e9794,'steel',[pi/2,0,0],16,4);
    b.rod([x,.98,0],[x,1.065,0],.025,0x957748,'steel',8);
    b.ring([x,1.075,0],.048,.008,0x788179,'steel',[pi/2,0,0],9,4);
    b.rod([x-.07,1.005,0],[x-.07,1.09,0],.009,steel,'steel',6);
    b.rod([x+.07,1.005,0],[x+.07,1.09,0],.009,steel,'steel',6);
    b.tube([[x-.07,1.09,0],[x-.055,1.12,0],[x+.055,1.12,0],[x+.07,1.09,0]],.009,steel,'steel',6,4);
    b.tube([[x,1.04,.02],[x,1.065,.075],[x*.7,1.09,.09],[x*.4,1.24,-.08],[0,1.25,-.12]],.009,0x352e2a);
    b.box([x,.67,.15],[.12,.054,.003],0xe5e0c9,'matte');
    for(let k=0;k<3;k++)b.box([x-.025,.676-.011*k,.153],[.041+.011*k,.004,.003],0x52616a,'matte');
  }
  // Flexible feed, rain hood and the register's small inspection window.
  b.box([0,1.355,-.152],[.177,.215,.095],0xbac3bf,'steel',undefined,.018);
  b.box([0,1.394,-.10],[.098,.035,.007],0x404745,'gloss');
  for(const k of [-1,1])b.rod([k*.055,1.26,-.142],[k*.055,1.13,-.142],.014,0x777267,'steel',8);
}
function collection(b){
  // Low collapsible cage with a sagging blue-green net pinned by the hem.
  const blue=0x426b70, wire=0x8c9690, w=.95,d=.35,h=.64;
  b.box([0,.064,0],[w,.058,d],0x5a6460,'steel');
  for(const x of [-w/2,w/2])for(const z of [-d/2,d/2])
    b.rod([x,.03,z],[x,h,z],.014,wire,'steel',7);
  for(const z of [-d/2,d/2])b.rod([-w/2,h,z],[w/2,h,z],.014,wire,'steel',7);
  for(const x of [-w/2,w/2])b.rod([x,h,-d/2],[x,h,d/2],.014,wire,'steel',7);
  for(let i=0;i<4;i++){
    const x=-.30+i*.19,y=.17+.014*(i%2), z=.02*(i%2);
    b.bulb([x,y,z],[.17,.14+.018*(i%2),.128],i%2?0x9fa49b:0x7e8986,'matte',undefined,8);
    b.bulb([x+.033,y+.115,z],[.055,.04,.038],0x949b95,'matte',undefined,6);
  }
  for(let i=0;i<=22;i++){
    const x=-w/2+i*w/22, sag=.036*Math.sin(i/22*pi);
    b.tube([[x,h,-d/2],[x,h-.029-sag,0],[x,h-sag,d/2],[x,h-.14,d/2+.02],[x,.075+.015*Math.cos(i*.61),d/2]],.0026,blue,'wire',7,3)
  }
  for(let j=0;j<=13;j++){
    const y=.082+j*.041;
    b.tube([[-w/2,y,d/2],[-.21,y-.026,d/2+.013],[.18,y-.032,d/2+.012],[w/2,y,d/2]],.003,blue,'wire',7,3)
  }
  b.sign([-.12,.50,d/2+.028],.226,.125,10)
}
function hose(b){
  // Domestic hose reel: open spokes, short winding end and a metal nozzle.
  const green=0x658378,stand=0x8a8d80;
  b.box([0,.024,0],[.44,.045,.306],0x69736a,'matte',undefined,.012);
  for(const z of [-.123,.123]){
    b.rod([-.18,.035,z],[0,.265,z],.014,stand,'steel');
    b.rod([.18,.035,z],[0,.265,z],.014,stand,'steel');
    b.ring([0,.265,z],.185,.012,stand,'steel',undefined,18,5);
    for(let j=0;j<6;j++){const t=j*pi/3;b.rod([0,.265,z],[.18*Math.cos(t),.265+.18*Math.sin(t),z],.01,stand,'steel')}
  }
  for(let j=0;j<9;j++)b.ring([0,.265,(j-4)*.022],.148-(j%3)*.003,.012,green,'gloss',undefined,20,6);
  b.tube([[.14,.24,.08],[.20,.15,.12],[.23,.035,.13],[.36,.025,.14]],.012,green,'gloss',9,5);
  b.rod([.35,.025,.14],[.41,.025,.14],.015,0xb2a68c,'steel',8,.009)
}
function firebox(b){
  const red=0x973b2b;
  for(const x of [-.106,.106])b.rod([x,0,0],[x,.28,0],.019,0x776c5d,'steel',6);
  b.box([0,.60,0],[.31,.70,.15],red,'steel',undefined,.011);
  b.box([0,.60,.08],[.282,.65,.009],0xa4412f,'matte',undefined,.004);
  b.box([0,.942,0],[.335,.026,.181],0x80372b,'steel');
  b.sign([-.012,.665,.09],.166,.25,11);
  b.box([.105,.58,.096],[.025,.069,.013],0xb0a69a,'steel',undefined,.003);
}
export function dressStreet(b,place){
  const placed=b.ctx.streetDressings=[];
  function add(kind,side,near,half,offset,draw,tries){
    place(side,near,half,offset,s=>{draw(b);placed.push({kind,side,s,offset})},tries);
  }
  add('gasMeters',-1,10.4,.43,2.205,gasPair,28);
  add('gasMeters',1,40.1,.43,2.205,gasPair,28);
  add('collectionNet',-1,-3.4,.54,2.185,collection,32);
  add('collectionNet',1,33.8,.54,2.185,collection,32);
  add('gardenHose',1,9.8,.44,2.192,hose,24);
  add('gardenHose',-1,35.6,.44,2.192,hose,24);
  add('fireCabinet',1,22.7,.19,2.269,firebox,20);
  add('fireCabinet',-1,54.5,.19,2.269,firebox,20);
}
