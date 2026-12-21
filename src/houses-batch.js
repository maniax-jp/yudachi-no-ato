import * as T from 'three';

// A block of several adjacent lots shares one indexed buffer per finish.
// Local facade coordinates: +X along the frontage, +Z out toward the street.
// UVs are measured in metres, including on narrow reveals and small fittings.
export class FacadeBatch {
  constructor(scene) {
    this.scene = scene;
    this.data = new Map();
    this.origin(0, 0, 0);
    this.tint = new T.Color();
  }

  origin(x, z, angle) {
    this.x = x;
    this.z = z;
    this.angle = angle;
    this.c = Math.cos(angle);
    this.s = Math.sin(angle);
    return this;
  }

  point(x, y, z) {
    return new T.Vector3(this.x + x * this.c + z * this.s, y, this.z - x * this.s + z * this.c);
  }

  // A child basis, for side elevations or a perpendicular roof ridge
  rotate(x, z, angle, fn) {
    const ox = this.x, oz = this.z, a = this.angle;
    const center = this.point(x, 0, z);
    this.origin(center.x, center.z, a + angle);
    fn();
    this.origin(ox, oz, a);
  }

  face(mat, tint, a, b, c, d, uv, ambient = 1) {
    let geo = this.data.get(mat);
    if (!geo) {
      geo = { position: [], color: [], uv: [], index: [] };
      this.data.set(mat, geo);
    }
    const start = geo.position.length / 3;
    const color = typeof tint === 'number' ? this.tint.setHex(tint) : tint;
    for (const [x, y, z] of d ? [a, b, c, d] : [a, b, c]) {
      geo.position.push(this.x + x * this.c + z * this.s, y, this.z - x * this.s + z * this.c);
      geo.color.push(color.r * ambient, color.g * ambient, color.b * ambient);
    }
    geo.uv.push(...uv);
    geo.index.push(start, start + 1, start + 2);
    if (d) geo.index.push(start, start + 2, start + 3);
  }

  panel(mat, tint, x, y, z, w, h, uv = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = uv;
    const l = x - w / 2, r = x + w / 2, a = y - h / 2, b = y + h / 2;
    this.face(mat, tint, [l,a,z], [r,a,z], [r,b,z], [l,b,z], [u0,v0,u1,v0,u1,v1,u0,v1]);
  }

  // Open backs on flush trim. Pitch is a gradient in Y per metre of Z.
  box(mat, tint, x, y, z, w, h, depth, { pitch = 0, back = false, base = false, along = false, offset = 0, offsetV = 0 } = {}) {
    const l = x - w / 2, r = x + w / 2, a = y - h / 2, b = y + h / 2;
    const n = z - depth / 2, f = z + depth / 2, rise = pitch * depth / 2;
    const A = [l,a+rise,f], B = [r,a+rise,f], C = [r,b+rise,f], D = [l,b+rise,f];
    const E = [l,a-rise,n], F = [r,a-rise,n], G = [r,b-rise,n], H = [l,b-rise,n];
    const u = l + offset, v = r + offset;
    const lower = a + offsetV, upper = b + offsetV;
    const front = along ? [a,u,a,v,b,v,b,u] : [u,lower,v,lower,v,upper,u,upper];
    const side = [n+offset,a,f+offset,a,f+offset,b,n+offset,b];
    this.face(mat, tint, A,B,C,D,front);
    this.face(mat, tint, E,A,D,H,side,.90);
    this.face(mat, tint, B,F,G,C,side,.90);
    const cap = along ? [f,u,f,v,n,v,n,u] : [u,f,v,f,v,n,u,n];
    this.face(mat, tint, D,C,G,H,cap);
    if (back) this.face(mat, tint, F,E,H,G,front,.89);
    if (base || a > .015) this.face(mat, tint, E,F,B,A,cap,.68);
  }

  tube(mat, tint, ax,ay,az,bx,by,bz, radius, count = 7, caps = false) {
    const dir = new T.Vector3(bx-ax, by-ay, bz-az);
    const len = dir.length();
    if (len < 1e-6) return;
    dir.normalize();
    const p = Math.abs(dir.y) > .97 ? new T.Vector3(1,0,0) : new T.Vector3(0,1,0);
    p.cross(dir).normalize().multiplyScalar(radius);
    const q = new T.Vector3().crossVectors(dir,p);
    let a, b;
    for (let i=0; i<=count; ++i) {
      const angle = i * (Math.PI * 2 / count);
      const shift = p.clone().multiplyScalar(Math.cos(angle)).addScaledVector(q,Math.sin(angle));
      const c = [ax+shift.x,ay+shift.y,az+shift.z];
      const d = [bx+shift.x,by+shift.y,bz+shift.z];
      if (i) {
        const u = i * radius * Math.PI * 2 / count, v = (i-1) * radius * Math.PI * 2 / count;
        this.face(mat,tint, a,c,d,b, [v,0,u,0,u,len,v,len]);
        if (caps) {
          this.face(mat,tint, c,a,[ax,ay,az],null, [v,0,u,0,u,radius]);
          this.face(mat,tint, b,d,[bx,by,bz],null, [v,0,u,0,u,radius]);
        }
      }
      a = c; b = d;
    }
  }

  commit() {
    this.data.forEach(({position, color, uv, index}, mat) => {
      const geom = new T.BufferGeometry();
      geom.setIndex(index);
      geom.setAttribute('position',new T.Float32BufferAttribute(position,3));
      geom.setAttribute('color',new T.Float32BufferAttribute(color,3));
      geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geom.computeVertexNormals();
      const mesh = new T.Mesh(geom,mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = '街並み / ' + mat.name;
      this.scene.add(mesh);
    });
    this.data.clear();
  }
}
