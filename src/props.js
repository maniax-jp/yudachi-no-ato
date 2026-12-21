import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCar } from './props-car.js';
import { dressFronts } from './props-garden.js';

const V = (a) => new T.Vector3(...a);
const pi = Math.PI, up = new T.Vector3(0, 1, 0);
const origin = [0, 0, 0], unit = [1, 1, 1];

// Local axes on a lot: +Z into the street, +X along the frontage.
// Batch at construction time; all the fittings share a handful of finishes.
class Details {
  constructor(ctx) {
    this.ctx = ctx;
    this.seed = 28604;
    this.parts = new Map();
    this.geometries = new Map();
    this.matrix = new T.Matrix4();
    this.normalMatrix = new T.Matrix3();
    this.frame = new T.Matrix4();
    this.boxGeo = new T.BoxGeometry();
    this.sheet = new T.PlaneGeometry();
    this.materials = {
      matte: this.finish('Weathered paint', .82, .02),
      steel: this.finish('Galvanised fittings', .46, .52),
      gloss: this.finish('Enamel', .26, .22),
      wire: this.finish('Insulated cable', .81, .01),
      bulb: this.finish('Lamp glass', .35, 0, { emissive: 0xffb560, emissiveIntensity: 12 }),
      beam: this.finish('Headlamp optics', .35, 0, { emissive: 0xffedd4, emissiveIntensity: 20 }),
      leaf: this.finish('Garden foliage', .56, 0, { side: T.DoubleSide }),
      signs: this.finish('Enamelled signs', .46, .07, { map: signAtlas() })
    };
    // Thin cables mustn't cast a whole voxel of shadow in the radiance grid.
    for (const name of ['wire','signs','leaf','bulb','beam']) {
      this.materials[name].userData.noVoxel = true;
    }
    const concrete = ctx.surfaces.concrete.clone();
    concrete.color.set(0xffffff);
    concrete.vertexColors = true;
    this.materials.pole = concrete;
  }
  finish(name, roughness, metalness, opts = {}) {
    return new T.MeshStandardMaterial({ name, roughness, metalness, vertexColors: true, ...opts });
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  pick(array) { return array[Math.floor(this.rand() * array.length)]; }
  setFrame(x = 0, y = 0, z = 0, yaw = 0) {
    this.frame.makeRotationY(yaw).setPosition(x, y, z);
  }
  street(side, s, offset) {
    const c = this.ctx.center;
    this.setFrame(c(s) + side * offset, 0, -s, -side * pi / 2 - Math.atan(c(s + .5) - c(s - .5)));
  }
  world(p) { return V(p).applyMatrix4(this.frame); }
  light(p, ...args) { this.ctx.light(...this.world(p).toArray(), ...args); }
  geo(key, make) {
    if (!this.geometries.has(key)) this.geometries.set(key, make());
    return this.geometries.get(key);
  }
  // Preserve indexed vertices, UVs, smooth normals and per-vertex pigment.
  stamp(g, color, mat = 'matte', pos = origin, scale = unit, rot = origin, uv = null) {
    if (!this.parts.has(mat)) this.parts.set(mat, { p: [], n: [], c: [], t: [], i: [] });
    const { p, n, c, t, i } = this.parts.get(mat);
    const offset = p.length / 3;
    const quat = rot.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...rot));
    this.matrix.compose(V(pos), quat, V(scale)).premultiply(this.frame);
    this.normalMatrix.getNormalMatrix(this.matrix);
    const temp = new T.Vector3(), pigment = new T.Color(color);
    const {position, normal, uv: tex, color: vc} = g.attributes;
    for (let k = 0; k < position.count; k++) {
      temp.fromBufferAttribute(position, k).applyMatrix4(this.matrix);
      p.push(temp.x, temp.y, temp.z);
      temp.fromBufferAttribute(normal, k).applyNormalMatrix(this.normalMatrix);
      n.push(temp.x, temp.y, temp.z);
      if (vc) c.push(vc.getX(k) * pigment.r, vc.getY(k) * pigment.g, vc.getZ(k) * pigment.b);
      else c.push(pigment.r, pigment.g, pigment.b);
      if (uv) t.push(uv[0] + tex.getX(k) * uv[2], uv[1] + tex.getY(k) * uv[3]);
      else if (tex) t.push(tex.getX(k), tex.getY(k));
      else t.push(0, 0);
    }
    if (g.index) for (const k of g.index.array) i.push(k + offset);
    else for (let k = 0; k < position.count; k++) i.push(k + offset);
  }
  box(pos, size, color, mat, rot, r = 0) {
    if (r) {
      const g = this.geo('round' + size + ',' + r, () => new RoundedBoxGeometry(...size, 1, r));
      this.stamp(g, color, mat, pos, unit, rot);
    } else this.stamp(this.boxGeo, color, mat, pos, size, rot);
  }
  bulb(pos, size, color, mat = 'gloss', rot, n = 12) {
    const g = this.geo('sphere' + n, () => new T.SphereGeometry(1, n, Math.floor(n * .66)));
    this.stamp(g, color, mat, pos, size, rot);
  }
  rod(a, b, r, color, mat, seg = 7, tip = r, open = false, uv = null) {
    const dir = V(b).sub(V(a)), len = dir.length();
    if (len < .000001) return;
    const shape = this.geo([seg, tip / r, open].join('/'),
      () => new T.CylinderGeometry(tip / r, 1, 1, seg, 1, open));
    this.stamp(shape, color, mat, V(a).lerp(V(b), .5).toArray(), [r, len, r],
      new T.Quaternion().setFromUnitVectors(up, dir.normalize()), uv);
  }
  ring(pos, r, thickness, color, mat, rot, seg = 20, cross = 4) {
    const g = this.geo('ring' + [r, thickness, seg, cross], () => new T.TorusGeometry(r, thickness, cross, seg));
    this.stamp(g, color, mat, pos, unit, rot);
  }
  tube(path, r, color, mat = 'wire', n = 14, cross = 5) {
    const curve = new T.CatmullRomCurve3(path.map(V));
    const g = new T.TubeGeometry(curve, n, r, cross);
    this.stamp(g, color, mat);
    return curve;
  }
  sign(pos, w, h, index, rot) {
    const pad = .002;
    this.stamp(this.sheet, 0xffffff, 'signs', pos, [w, h, 1], rot,
      [(index % 4) * .25 + pad, (3 - (index >> 2)) * .25 + pad, .25 - 2 * pad, .25 - 2 * pad]);
  }
  commit(scene) {
    for (const [name, {p, n, c, t, i}] of this.parts) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(t, 2));
      g.setIndex(i);
      const mesh = new T.Mesh(g, this.materials[name]);
      mesh.name = 'Street · ' + mesh.material.name;
      mesh.receiveShadow = mesh.castShadow = true;
      scene.add(mesh);
    }
    this.parts.clear();
  }
}

// Small, legible details without loading fonts or photographs.
function signAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    c.save();
    c.translate(256 * (i % 4), 256 * (i >> 2));
    const fill = (color, x = 0, y = 0, w = 256, h = 256) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
    const print = (t, x, y, size, color = '#f7f4e5', max = 234) => {
      c.font = 'bold ' + size + 'px "Arial", "Hiragino Kaku Gothic ProN", sans-serif';
      c.fillStyle = color;
      c.fillText(t, x, y, max);
    };
    if (i < 4) {
      fill(['#16596c','#134d58','#214563','#396264'][i]);
      c.strokeStyle = '#e9e6db'; c.lineWidth = 4; c.strokeRect(11, 8, 234, 240);
      print('桜　町', 128, 42, 53);
      print('三丁目', 128, 96, 48);
      fill('#f1f2e8', 12, 130, 232, 4);
      print(String(12 + i), 128, 191, 107);
    } else if (i === 4) {
      fill('#e9dfc8'); fill('#aa291b', 0, 0, 256, 58);
      print('注　意', 128, 31, 47);
      print('電　柱', 128, 107, 50, '#292b23');
      print('高　圧', 128, 188, 77, '#b72e21');
    } else if (i === 5) {
      fill('#cbc8be');
      print('桜　町　支', 128, 48, 51, '#303231');
      print('１４－３', 128, 122, 67, '#242526');
      print('電  力', 128, 200, 41, '#303231');
    } else if (i === 6) {
      fill('#e8e6d8');
      print('自 転 車', 128, 43, 46, '#302e2d');
      print('とまれ', 128, 118, 62, '#b12418');
      print('飛び出し', 128, 174, 39, '#302e2d');
      print('注意！', 128, 217, 40, '#b12418');
    } else if (i === 7) {
      fill('#e2e0d3'); fill('#b23224', 0, 0, 256, 52);
      print('火の用心', 128, 27, 43);
      print('消火器', 128, 111, 68, '#a52f22');
      print('←', 128, 196, 116, '#a52f22');
    } else if (i === 8) {
      fill('#ffce48'); print('多摩  580', 128, 61, 60, '#181a16');
      print('す', 31, 166, 46, '#181a16');
      print('12-54', 149, 167, 134, '#181a16', 192);
    } else if (i === 9) {
      fill('#eae5d5'); fill('#385872', 0, 0, 256, 54);
      print('COOL AIR', 128, 32, 50);
      for (let y = 76; y < 246; y += 17) {
        fill('#8e9497', 11, y, 190 + Math.cos(y) * 40, 6);
      }
    }
    if (i === 10) {
      fill('#eee8d5');fill('#315b62',0,0,256,55);print('町 内 会',128,28,41);
      print('資源回収',128,117,48,'#253f43');print('朝 8:00',128,192,49,'#253f43');
    } else if (i === 11) {
      fill('#a03e2b');print('消',128,46,70);print('火',128,126,70);print('器',128,209,70);
    }
    c.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const iron = 0x4f514d, metal = 0x858881, rust = 0x675144;
const cable = 0x242221, rubber = 0x2b2a26;

function lightArm(b, y, detail) {
  const green = 0x33524d, warm = 0xffb66a;
  // Bent steel gas-pipe arm, saddle, gusset and shade.
  b.box([0, y + .012, .144], [.122, .69, .082], iron, 'steel');
  b.tube([[0,y,.12],[0,y+.07,.37],[0,y+.218,.8],[0,y+.24,1],[0,y+.211,1.105],[0,y+.08,1.11]],
    .029, green, 'steel', 12, 9);
  b.rod([0,y-.27,.16], [0,y+.16,.655], .016, green, 'steel');
  b.rod([0,y+.14,1.11], [0,y-.014,1.11], .064, green, 'steel', 12, .086);
  b.rod([0,y-.013,1.11], [0,y-.101,1.11], .084, green, 'steel', 20, .25);
  b.rod([0,y-.1,1.11], [0,y-.124,1.11], .255, iron, 'steel', 20);
  b.rod([0,y-.124,1.11], [0,y-.139,1.11], .229, 0xf8dba2, 'gloss', 20);
  b.bulb([0,y-.128,1.11], [.183,.168,.183], warm, 'bulb', origin, 16);
  b.light([0, y-.32, 1.11], warm, 32, 11, 'street');
  if (!detail) return;
  for (let i = 0; i < 4; i++) {
    const a = i * pi / 2;
    b.tube([[Math.cos(a)*.18,y-.13,1.11+Math.sin(a)*.18],
      [Math.cos(a)*.16,y-.22,1.11+Math.sin(a)*.16],
      [Math.cos(a)*.065,y-.29,1.11+Math.sin(a)*.065],
      [0,y-.296,1.11]], .005, iron, 'steel', 5, 4);
  }
  b.rod([0,y-.288,1.11], [0,y-.311,1.11], .057, green, 'steel', 10);
  b.tube([[.086,y+.18,.09],[.183,y+.034,.2],[.131,y-.066,.34],[0,y+.11,.54]],
    .009, cable);
}

function transformer(b, z, off) {
  const x = .198, shade = 0x858b86;
  b.rod([x, off-.36, z], [x,off+.4,z], .226, shade, 'steel', 14);
  for (const dy of [-.355, -.21, .18, .355, .397]) {
    b.rod([x, off+dy, z], [x,off+dy+.023,z], dy > .35 ? .256 : .236, iron, 'steel', 14);
  }
  for (const dx of [-.073, .073]) {
    b.rod([x+dx, off+.4,z], [x+dx,off+.555,z], .04, 0xc6c0ae, 'gloss');
    b.tube([[x+dx,off+.55,z],[x+dx,off+.92,z],[x+dx,off+1.24,z*.64],[0,off+1.42,z*.64]], .01, rubber);
  }
  b.tube([[x,off+.43,z+.15],[.27,off+.14,z+.345],[.19,off-.61,z+.205],[.1,off-.85,.12],[0,off-1,.126]],
    .018, rubber);
  b.box([.075,off-.397,z/2], [.345,.082,Math.abs(z)+.53], iron, 'steel');
  b.rod([.08,off-1,.12], [.09,off-.388,z], .027, rust, 'steel');
}

function pole(b, p, id) {
  const {s, side, tall, y, lamp} = p;
  const rich = s > -9 && s < 39;
  b.street(side, s, 2.153);
  p.xyz = (height, x = 0, z = 0) => V([x,height,z]).applyMatrix4(p.frame);
  p.frame = b.frame.clone();
  const concrete = b.pick([0xbab8a8, 0xb3b0a4, 0xb1b2af]);
  b.rod([0,-.09,0], [0,y,0], .169, concrete, 'pole', rich ? 18 : 10, .093, false, [0,0,.93,y]);
  b.rod([0,-.01,0], [0,.08,0], .193, 0x5e574b, 'matte', 14, .18);
  // Stiff black protective sheathing, fluorescent vertical reflector stripes.
  if (id % 3 !== 1 || s === 5.5) {
    b.rod([0,.158,0], [0,1.307,0], .18, 0x333331, 'matte', 18, .174);
    for (const h of [.166,.247,1.219,1.303]) {
      b.rod([0,h-.008,0],[0,h+.008,0],.183,iron,'steel',18);
    }
    for (let k = 0; k < 8; k++) {
      const a = pi * k / 4 - .22;
      const x = Math.sin(a), z = Math.cos(a);
      b.box([x*.18,.727,z*.18], [.058,.973,.012],
        k % 3 === 1 ? 0xefbd4a : 0xd59a28, 'gloss', [0,a,0]);
    }
  }
  const bands = [1.527,1.87, 2.794, lamp-.25, lamp+.21,5.519,6.48, 7.07, y-.34];
  for (const h of bands) {
    if (h < 1) continue;
    const r = .179 - .075 * h / y;
    b.rod([0,h-.021,0],[0,h+.021,0],r,metal,'steel',12);
    if (rich) b.box([.01,h,r], [.078,.05,.028], iron, 'steel');
  }
  b.box([0,1.706,.177], [.187,.428,.012],0xe4e1d4,'steel');
  b.sign([0,1.706,.184], .18,.42, id % 4);
  b.sign([0,2.777,.176], .146,.21, 5);
  if (rich) b.sign([0,3.05,.169], .15,.17, 4);
  const dir = side < 0 ? -1 : 1;
  b.sign([dir*.18,1.876,0],.14,.24, id%2 ? 7:6, [0,dir*pi/2,0]);
  // Steel climb pegs stagger between sides. Extra anchors carry the telco drops.
  for (let h = 3.332, j = 0; h < y-.6; h += .581, j++) {
    const d = j % 2 ? 1:-1;
    const x = d * (.321 - .085 * h / y);
    b.rod([d*.091,h,0],[x,h+.012,0], .014, iron, 'steel', 5);
    if (rich) b.rod([x,h+.012,0],[x+d*.02,h+.012,0],.028,rust,'steel',6);
  }
  for (const h of [5.577, 6.33, 7.07]) {
    b.box([0,h,.191], [.079,.063,.473], iron, 'steel');
    b.box([.071,h,.379], [.177,.104,.084], metal, 'steel');
  }
  b.box([-.172,5.144,.052],[.122,.402,.286], iron, 'steel');
  b.box([-.174,5.225,.176],[.146,.057,.058],rubber);
  if (rich) {
    b.tube([[-.22,5.08,.144],[-.247,4.66,.276],[.132,4.641,.321],[.183,5.052,.184],[0,5.511,.364]],.014,cable);
    b.tube([[-.17,5.32,.044],[-.15,5.478,.22],[0,5.55,.31],[.23,5.647,.32],[.276,6.284,.33],[0,6.37,.326]],.019,cable);
    b.ring([.17,5.15,.34], .253, .021, rubber, 'wire', [0,.41,0]);
    b.ring([.19,5.155,.35], .248, .014, rubber, 'wire', [0,.44,0]);
  }
  if (lamp) lightArm(b, lamp, rich);
  if (!tall) return;
  b.box([.107,y-.34,0], [.1,.123,2.19], iron, 'steel');
  b.box([.105,y-.4,0], [.126,.012,2.2], metal, 'steel');
  for (const sign of [-1, 1]) {
    b.rod([.114,y-1.18,.07*sign],[.105,y-.384,sign*.864], .022, iron, 'steel');
  }
  for (const z of [-.972, -.344, .957]) {
    b.rod([.105,y-.382,z],[.105,y+.032,z], .029, iron, 'steel', 6);
    for (const dh of [-.21,-.158,-.106,-.05]) {
      b.rod([.105,y+dh,z],[.105,y+dh+.031,z],.073,0xa6a69e,'gloss',7,.046);
    }
    if (rich) b.tube([[.1,y,z],[.33,y-.072,z],[.4,y-.426,z],[.355,y-.705,z*.76],[0,y-1.22,0]],.011,rubber);
  }
  if (id % 4 !== 0) transformer(b, .484, y-1.956);
  if (rich && s === 5.5) transformer(b, -.513, y-1.85);
}

function span(b, start, end, sag, radius, wind = 0) {
  const path = [];
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    const p = start.clone().lerp(end, u);
    p.y -= sag * 4 * u * (1-u);
    p.x += wind * Math.sin(pi * u);
    path.push(p.toArray());
  }
  const rich = Math.max(end.z, start.z) > -41;
  // At street scale a long bundle under one pixel would blink in and out.
  // Keep thin short service leads, but give long spans their binding sheath.
  const gauge=start.distanceTo(end)>9 ? Math.max(.0145,radius) : radius;
  return b.tube(path, gauge, cable, 'wire', rich ? 13 : 7, gauge >= .014 ? 5 : 4);
}

// Cables meet the actual insulators and the house-specific eave connection.
function utilityLines(b, poles) {
  b.setFrame();
  for (const side of [-1,1]) {
    const row = poles.filter(p => p.side === side);
    for (let i = 1; i < row.length; i++) {
      const a = row[i-1], d = row[i];
      if (side < 0) {
        for (const z of [-.972,-.344,.957]) {
          span(b,a.xyz(a.y,.105,z),d.xyz(d.y,.105,z),.532 + z*.022,.012);
        }
      }
      const line = (y,z,sag,r) => span(b,a.xyz(y,0,z),d.xyz(y,0,z),sag+b.rand()*.13,r);
      line(7.118,.31,.635,.015);
      line(6.427,.36,.566,.011);
      line(6.296,.36,.461,.014);
      const trunk = line(5.603,.38,.776,.024);
      // A smaller communication cable lashed alongside the messenger.
      const strand=span(b,a.xyz(5.55,.018,.40),d.xyz(5.55,.018,.40),.84,.009,.017);
      if(d.s>-9 && a.s<43)for(let t=.09;t<.98;t+=.085){
        const top=trunk.getPointAt(t), lower=strand.getPointAt(t);
        b.rod(top.toArray(),lower.toArray(),.005,0x58514b,'wire',5);
      }
      line(5.544,.38,.86,.013);
      if (d.s > -5 && d.s < 40) {
        for (const t of [.1,.352,.705,.758]) {
          const pos = trunk.getPointAt(t), axis = trunk.getTangentAt(t);
          const point = len => pos.clone().addScaledVector(axis,len).toArray();
          b.rod(point(-.14),point(.14), .052, rubber, 'wire', 7);
        }
      }
    }
  }
  for (let i = 1; i < poles.length; i++) {
    const a = poles[i-1], d = poles[i];
    if (i % 4 === 0) continue;
    span(b,a.xyz(6.44,0,.32),d.xyz(6.36,0,.34), .674 + b.rand()*.312, .012);
    if (i % 2 === 1) span(b,a.xyz(6.37,0,.32),d.xyz(6.29,0,.34), .646 + b.rand()*.107,.009,.046);
    if (a.s === 5.5) {
      span(b,a.xyz(7.11,0,.32),d.xyz(7.11,0,.34), .612,.013);
      span(b,a.xyz(7.08,0,.32),d.xyz(7.04,0,.34), .733,.009,.08);
    }
  }
  for (const lot of b.ctx.lots) {
    if (!lot.anchor) continue;
    const point = lot.anchor;
    const crossing = lot.side > 0 && lot.s > 3 && lot.s < 9;
    const side = b.rand() < .32 || crossing ? -lot.side : lot.side;
    const nearest = poles.filter(p=>p.side===side).sort((a,d) =>
      Math.abs(a.s+point.z) - Math.abs(d.s+point.z))[0];
    const src = nearest.xyz(5.53,0,.38);
    span(b,src,point,(crossing?.654:.347) + b.rand()*.244,.011);
    span(b,nearest.xyz(6.37,0,.392),point,(crossing?.839:.55) + b.rand()*.316,.009);
    b.bulb(point.toArray(), [.092,.13,.081], iron, 'matte', origin, 6);
  }
}

export function buildProps(scene, ctx) {
  const b = new Details(ctx);
  const poles = [
    [-18.1,-1,10.32,4.93],[-6.9,1,8.1,4.41],[5.5,-1,10.56,4.652],[13.5,1,7.8,4.285],
    [23.45,-1,10.715,4.57],[32.6,1,7.82,4.77],[41.3,-1,10.49,4.595],
    [50.31,1,7.74,4.46],[61.7,-1,10.44,4.935]
  ].map(([s,side,y,lamp])=>({s,side,y,lamp,tall:side<0}));
  poles.forEach((p, id) => pole(b,p,id));
  utilityLines(b, poles);
  buildCar(b);
  dressFronts(b, poles);
  b.commit(scene);
  // Directional fine scatter around the projector, depth-occluded by real
  // scenery. The mirror's below-street camera cannot render the lens halo.
  for(const point of ctx.headlampGlare){
    const material=new T.ShaderMaterial({
      uniforms:{axis:{value:ctx.headlampAxis},anchor:{value:point}},
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:'varying vec2 lensUV; void main(){lensUV=uv*2.-1.; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy; gl_Position=projectionMatrix*p;}',
      fragmentShader:'varying vec2 lensUV; uniform vec3 anchor,axis; void main(){vec3 v=cameraPosition-anchor; if(cameraPosition.y<0. || length(v)<.12)discard; float facing=smoothstep(.12,.93,dot(normalize(v),axis)); float r=length(lensUV); float halo=(.58*exp(-16.*r*r)+.095*exp(-3.8*r*r))*(1.-smoothstep(.65,1.,r)); gl_FragColor=vec4(1.,.78,.51,facing*halo);}'
    });
    const mesh=new T.Mesh(new T.PlaneGeometry(.80,.80),material);
    mesh.name='Local dipped-headlamp scatter'; mesh.position.copy(point);
    mesh.renderOrder=4; scene.add(mesh);
  }

}
