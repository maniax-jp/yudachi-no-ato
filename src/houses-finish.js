import * as T from 'three';

function squareAtlas(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * 4;
  const c = canvas.getContext('2d');
  for (let i=0;i<16;i++) {
    c.save();
    c.translate(i % 4 * size, (i >> 2) * size);
    c.scale(size/256,size/256);
    c.beginPath();
    c.rect(0,0,256,256);
    c.clip();
    paint(c,i);
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function curtains(c,i) {
  // Backlit, slightly gathered fabric. Narrow translucent folds alternate
  // with the thicker overlaps, with the heaviest shadow along the hem.
  c.save();
  c.fillStyle = ['#5c2721','#694326','#1d3244','#362528','#494538'][i%5];
  for (const dir of [1,-1]) {
    const gathered = (i+dir)%3===0;
    const width = 43+((dir*47+i*31+93)%69);
    const bend = gathered ? width*.44 : 6;
    c.save();
    c.translate(dir<0?256:0,0);
    c.scale(dir,1);
    for(let k=0;k<width;++k) {
      const fold = k*.396 + .76*Math.sin(k*.162+i+dir);
      const pull = k/width*bend;
      c.globalAlpha = .48+.18*Math.cos(fold)+.095*Math.sin(2*fold)+.09*Math.cos(fold*.61);
      if (k>width-5) c.globalAlpha = .7;
      c.beginPath();
      c.moveTo(k,-1);
      c.bezierCurveTo(k,89,k-pull*1.6,151,k-pull*.43,257);
      c.lineTo(k+1.26-pull*.43,257);
      c.bezierCurveTo(k+1.23-pull*1.6,151,k+1.26,89,k+1.26,-1);
      c.fill();
    }
    c.restore();
  }
  c.restore();
}

function roomDetails(c,i) {
  c.save();
  c.fillStyle = '#2d150e';
  c.globalAlpha = .73;
  if ([0,3,7,12].includes(i)) {
    // Shallow hanging pendant, softened by the frosted glass.
    c.filter = 'blur(1.6px)';
    const x = 109+53*Math.sin(i*4.35), y = 63+18*Math.cos(i);
    c.fillRect(x-1,-1,2,y-3);
    c.fillRect(x-6,y-8,12,11);
    c.beginPath();
    c.moveTo(x-6,y);
    c.lineTo(x-28,y+16);
    c.lineTo(x+28,y+16);
    c.lineTo(x+6,y);
    c.fill();
    c.fillStyle = '#ffecc5';
    c.fillRect(x-23,y+16,46,5);
  }
  if ([1,6,9,10,13].includes(i)) {
    c.filter = 'blur(2px)';
    c.fillRect(137,211,126,53);
    for(let j=0;j<7;j++) {
      const size = 25+11*Math.cos(i*.308+j*5.337);
      c.fillRect(156+j*9,212-size,8,size);
    }
  }
  c.restore();
  if ([1,2,4,5,6,7,9,11,12,14].includes(i)) curtains(c,i);
}

function coldRooms() {
  return squareAtlas(128,(c,i) => {
    const cool = c.createLinearGradient(32,-14,209,274);
    cool.addColorStop(0,'#cbd5df');
    cool.addColorStop(.25,'#abadb2');
    cool.addColorStop(.89,'#5f6270');
    cool.addColorStop(1,'#393337');
    c.fillStyle = cool;
    c.fillRect(0,0,256,256);
    if (i%3===0) {
      c.fillStyle = '#22232757';
      for(let y=0;y<256;y+=11) c.fillRect(0,y,256,3);
    } else curtains(c,i);
    c.fillStyle = '#23212d42';
    c.fillRect(0,0,256,9);
    c.fillRect(0,239,256,17);
  });
}

// The lit rooms are seen through diffusing panes. Small variations in curtain
// pleats, back-light, paper density and sill plants break up the rectangular light.
function rooms(random) {
  return squareAtlas(256,(c,i) => {
    const x = random() * 210 + 24, y = -20 + 120 * random();
    const lamp = c.createRadialGradient(x,y,0,x,y,255);
    const [rgb,gain]=roomPalette[i], chan=(n)=>rgb>>n&255;
    function light(k){return 'rgb('+[16,8,0].map(n=>Math.round(Math.min(255,(chan(n)*k+5)*Math.sqrt(gain)))).join(',')+')';}
    lamp.addColorStop(0,light(1.21)); lamp.addColorStop(.35,light(.99)); lamp.addColorStop(1,light(.59));
    c.fillStyle = lamp;
    c.fillRect(0,0,256,256);
    if (i % 3 !== 0) {
      c.fillStyle = '#370f0a';
      const slats = i % 5 === 0;
      for (let j=0;j<256;j++) {
        c.globalAlpha = slats ? j % 8 < 2 ? .33 : .08 : .13 + .08 * Math.sin(j*.27+i + 2*Math.sin(j*.078)) + .032 * Math.cos(j*.59);
        if (slats) c.fillRect(0,j,256,1);
        else c.fillRect(j,0,1,256);
      }
      c.globalAlpha = .29;
      c.fillRect(114+random()*40,0,4,256);
    }
    c.globalAlpha = .22;
    c.fillStyle = '#210b05';
    c.fillRect(0,213+random()*39,256,65);
    c.fillRect(0,0,256,10);
    if (!(i%2)) {
      const pot = random() < .5 ? 51 : 205;
      c.globalAlpha = .73;
      c.fillRect(pot-15,230,30,26);
      for (let k=0;k<14;k++) {
        let tx = pot+random()*70-35, ty = 135+80*random();
        c.beginPath();
        c.lineWidth = 2;
        c.strokeStyle = '#270b09';
        c.moveTo(pot,243);
        c.quadraticCurveTo(pot,ty,tx,ty);
        c.stroke();
        c.beginPath();
        c.ellipse(tx,ty,4+random()*2,12, (tx-pot)*.072,0,Math.PI*2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    if(i%4===2){ // Rippled obscured glass interrupts silhouettes without losing their scale.
      c.fillStyle='#e1ebd52d';
      for(let k=0;k<1400;k++){const x=random()*256,y=random()*256;c.fillRect(x,y,1.4,1.7+random()*3.3);}
    }else if(i%4===3){ // A shoji room: linen paper transmits warm light between timber battens.
      c.fillStyle='#2b241951';
      for(let x=0;x<257;x+=32)c.fillRect(x,0,2,256);
      for(let y=0;y<257;y+=40)c.fillRect(0,y,256,2);
    }
    roomDetails(c,i);
    const shade = c.createLinearGradient(0,0,0,256);
    shade.addColorStop(0,'#1d07038c');
    shade.addColorStop(.15,'#1d070300');
    shade.addColorStop(.72,'#1d070300');
    shade.addColorStop(1,'#1d0703a6');
    c.fillStyle = shade;
    c.fillRect(0,0,256,256);
    for (let j=0;j<8000;++j) {
      c.fillStyle = j%2 ? '#fff2ca15' : '#23070112';
      c.fillRect(random()*256,random()*256,2,2);
    }
  });
}

function plaques() {
  const surnames = ['石井','伊藤','森川','佐藤','山本','高橋','藤井','木村','渡辺','松田','小川','林','中村','大野','山口','望月'];
  return squareAtlas(256,(c,i) => {
    c.fillStyle = i%3 ? '#0f545a' : '#135089';
    c.fillRect(0,0,256,128);
    c.strokeStyle = '#edece3';
    c.lineWidth = 2;
    c.strokeRect(6,6,244,115);
    c.textAlign = 'center';
    c.fillStyle = '#f8f4e8';
    c.font = 'bold 29px sans-serif';
    c.fillText('桜町 三丁目',128,43);
    c.font = 'bold 67px sans-serif';
    c.fillText('12−'+(i+3),128,106);
    c.fillStyle = i%2 ? '#342b26' : '#ded7c2';
    c.fillRect(0,128,256,128);
    c.fillStyle = i%2 ? '#e5dabe' : '#252426';
    c.font = 'bold 74px serif';
    c.fillText(surnames[i].split('').join(' '),128,218);
  });
}

export function region(i,lower = 0,upper = 1) {
  const x = (i%4)*.25, y = .75 - (i>>2)*.25;
  return [x+.004, y+.25*lower+.004, x+.246, y+.25*upper-.004];
}

// Frontage dimensions and windows share measured metre-space coordinates. Cedar
// grain is in local plank axes (including horizontal rails); dampness uses world Y.
function agedBoards(mat) {
  mat.color.set(0xc4c6c1);
  mat.roughness=.91;
  for(const prop of ['map','normalMap','roughnessMap']) if(mat[prop]){
    const t=mat[prop]=mat[prop].clone(); t.repeat.set(1/1.07,1/1.16); t.needsUpdate=true;
  }
  mat.normalScale.set(.30,.37);
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 cedarPos; varying vec2 cedarUv;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ncedarPos=(modelMatrix*vec4(position,1.)).xyz; cedarUv=uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 cedarPos; varying vec2 cedarUv;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        float lum=dot(diffuseColor.rgb,vec3(.23,.62,.15));
        float fibre=sin(cedarUv.x*731.+sin(cedarUv.y*13.+3.*sin(cedarUv.x*47.))*.63);
        float dry=smoothstep(.43,.98,cedarPos.y+.052*sin(cedarUv.x*36.));
        diffuseColor.rgb=mix(diffuseColor.rgb,lum*vec3(1.06,1.035,.98),.68)
                       *mix(.63,1.,dry)*(1.+.035*fibre*(1.-smoothstep(.0009,.004,fwidth(cedarUv.x))));
      `);
  };
  mat.customProgramCacheKey=()=> 'aged-sugi-v1';
}
export const roomPalette = [
  [0xffba83,.84], [0xffdfad,.65], [0xffa975,.51], [0xe3e9da,.83],
  [0xffcc94,1.02], [0xffe2ba,.49], [0xc5dbe0,.74], [0xffb881,.67],
  [0xffdfbd,.78], [0xe7e4d8,.56], [0xffc68b,.92], [0xdee7ed,.89],
  [0xeac49c,.57], [0xffe7c8,.95], [0xffbc87,.61], [0xdfddd0,.44]
];

export function finishes(surfaces,random) {
  const m = {};
  const make = (parameters = {}) => new T.MeshStandardMaterial(parameters);
  for (const name of ['stucco','concrete','block','wood','cedar','tile','zinc']) {
    m[name] = surfaces[name].clone();
  }
  agedBoards(m.wood); agedBoards(m.cedar);
  m.metal = make({metalness:.52,roughness:.35});
  m.glass = make({map:coldRooms(),metalness:.46,roughness:.14});
  m.light = make({color:0x332b24,emissive:0xffbb69,emissiveIntensity:7});
  m.room = make({color:0x473a31,emissive:0xfff9f0,emissiveMap:rooms(random),emissiveIntensity:1.47,roughness:.44});
  m.plate = make({map:plaques(),roughness:.38});
  for (const name in m) {
    m[name].vertexColors = true;
    m[name].name = name;
  }
  return m;
}
