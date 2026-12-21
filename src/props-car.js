import * as T from 'three';

const pi = Math.PI;
const glass = 0x324657, trim = 0x272729, chrome = 0xb7b9b4, soot = 0x16171b;
const paint = 0x68747b;
const sides = [-1, 1];

// Coachwork built through a series of horizontal, rounded cross-sections.
// Each station gives sill height, half-width, nose, tail, corner radius.
function shell(b, stations, tint, finish, cap = false) {
  const original=stations
  const fair=(a,b,c,d,t)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
  stations=[]
  for(let k=0;k<original.length-1;k++){
    const p=original[k],q=original[k+1],a=original[Math.max(0,k-1)],d=original[Math.min(original.length-1,k+2)]
    for(let j=0;j<5;j++){
      const t=j/5
      stations.push(p.map((v,i)=>i===0?v+(q[i]-v)*t:T.MathUtils.clamp(fair(a[i],v,q[i],d[i],t),Math.min(v,q[i]),Math.max(v,q[i]))))
    }
  }
  stations.push(original.at(-1))
  const pos = [], indices = [];
  const window = finish === 'windshield';
  const body = finish==='vehicle' && stations[0][0]<.3;
  const steps = body?16:12, subdivisions = window ? 16 : body ? 56 : 8, count = (steps + subdivisions) * 4;
  for (const [y, w, nose, tail, r] of stations) {
    for (let j = 0; j < 4; j++) {
      const cx = j < 2 ? w-r : r-w;
      const cz = j === 0 || j === 3 ? nose-r : tail+r;
      for (let i = 0; i < steps; i++) {
        const theta = (j + i / (steps-1)) * pi / 2;
        pos.push(cx + Math.sin(theta)*r, y, cz + Math.cos(theta)*r);
      }
      for (let i=1; i<=subdivisions; i++) {
        const t = i / (subdivisions+1);
        const crown = window ? 4*t*(1-t)*Math.sin((y-.946)/.53*pi) : 0;
        if (j % 2 === 0) {
          const z = nose-r+(tail-nose+2*r)*(j===0?t:1-t);
          // The actual sill rises over each wheel, leaving an aperture
          // through the outer skin (rather than painting a black arch on it).
          const dz=Math.min(Math.abs(z+1.177),Math.abs(z-1.188));
          const aperture=dz<.358 ? .405*Math.pow(Math.max(0,1-(dz/.358)**2),.42) : 0;
          const lift=body ? aperture*Math.max(0,(.755-y)/(.755-.224)) : 0;
          const swell=body ? .009*Math.sin(t*pi)*Math.sin(Math.max(0,(y-.224)/.73)*pi) : 0;
          pos.push((j===0?1:-1)*(w+.012*crown+swell), y+lift, z);
        } else {
          const x = (w-r)*(j===1?1-2*t:2*t-1);
          const hoodCrown=body ? .024*4*t*(1-t)*T.MathUtils.smoothstep(y,.74,.95) : 0;
          pos.push(x,y+hoodCrown,j===1?tail-.013*crown:nose+.031*crown);
        }
      }
    }
  }
  for (let row = 0; row < stations.length-1; row++) {
    for (let i = 0; i < count; i++) {
      const a = row*count + i, d = row*count + (i+1) % count;
      indices.push(a,d,a+count, d,d+count,a+count);
    }
  }
  if (cap) {
    const base = (stations.length - 1) * count;
    const [y, , z1, z2] = stations.at(-1);
    pos.push(0,y+.008,(z1+z2)/2);
    for (let i = 0; i < count; i++) indices.push(base + i, base + (i+1)%count, base + count);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  b.stamp(geometry,tint,finish);
}

function wheel(b, side, z) {
  const x = side * .777, y = .289, axle = [0,pi/2,0];
  const disc = (depth, front, r, color, mat='steel', steps=24) =>
    b.rod([side*depth,y,z],[side*front,y,z],r,color,mat,steps);
  disc(.736,.826,.289, soot, 'matte');
  // The contact patch is supplied by the tyre.
  b.ring([x,y,z], .207, .082, 0x242528,'matte',axle,28,9);
  disc(.656,.819,.224, 0x28282a,'matte');
  disc(.813,.842,.169, trim);
  b.ring([side*.837,y,z], .163,.012, chrome,'steel',axle,24,6);
  disc(.834,.857,.092, chrome);
  disc(.856,.866,.037, 0x535659);
  for (let i = 0; i < 8; i++) {
    const a = 2*pi*i/8;
    b.box([side*.849,y+Math.cos(a)*.122,z+Math.sin(a)*.122],[.023,.078,.039],
      chrome,'steel',[a,0,0]);
    if (i%2===0) {
      b.rod([side*.852,y+Math.cos(a)*.061,z+Math.sin(a)*.061],
        [side*.867,y+Math.cos(a)*.061,z+Math.sin(a)*.061],.009, 0x535659,'steel',6);
    }
  }
  const arch = [];
  for (let t = 0; t <= 10; t++) {
    const a = (t/10-0.5)*pi;
    arch.push([side*.809,y+.345*Math.cos(a),z+.348*Math.sin(a)]);
  }
  b.tube(arch,.018,trim,'matte',22,7);
  // Rolled lip and shadowed wheel tub, visible between rubber and fender.
  b.tube(arch.map(([x,y,z])=>[x+side*.009,y+.012,z]),.012,paint,'vehicle',22,6);
  b.tube(arch.map(([x,y,z])=>[x-side*.065,y-.009,z]),.052,0x202123,'matte',22,8);
}

function plate(b, side) {
  b.box([0,.417,side*1.866],[.358,.194,.037], trim,'matte',undefined,.015);
  b.sign([0,.417,side*1.887], .336,.169, 8, [0,side<0?pi:0,0]);
  for (const x of [-.11,.11]) b.bulb([x,.475,side*1.889],[.007,.007,.005], chrome, 'steel',undefined,6);
}

function front(b) {
  // Grille, brightwork and recessed lower intake.
  b.box([0,.693,1.791],[.78,.195,.078], soot,'matte',undefined,.026);
  b.box([0,.418,1.82],[1.07,.125,.046], soot,'matte',undefined,.018);
  for (let j = 0; j < 6; j++) {
    b.box([0,.616+.029*j,1.833],[.74,.012,.013], j%5 ? 0x535659 : chrome,'steel');
  }
  for (let j = 0; j < 3; j++) {
    b.box([0,.376+j*.038,1.845],[1.018,.008,.01], 0x454549,'matte');
  }
  b.box([0,.544,1.849],[1.273,.037,.019], trim);
  b.box([0,.782,1.836],[.85,.018,.033], chrome,'steel');
  b.box([0,.803,1.811],[1.264,.01,.011], trim);
  // No brand badge: three offset grille perforations and body-colour pins.
  for(let k=0;k<3;k++){
    const x=-.057+k*.055;
    b.box([x,.680+k*.014,1.848],[.025,.039,.009],0x354549,'matte',[0,0,-.32],.004);
    b.box([x,.706+k*.014,1.852],[.016,.006,.009],0x85999b,'vehicle');
  }
  for (const side of sides) {
    const x = .535*side;
    b.box([x,.694,1.769],[.376,.216,.092], trim,'matte',[0,side*.108,0],.041);
    b.box([x,.694,1.805],[.343,.184,.047],0x343c42,'gloss',[0,side*.108,0],.028);
    // Two distinct optical chambers: faceted reflector ribs, projector
    // aperture, warm position strip and a thin clear lens in front of them.
    for (const [off,rad,lit] of [[-.074,.064,false],[.068,.058,true]]) {
      const X=x+side*off, Z=1.842-off*.108;
      b.bulb([X,.702,Z],[rad,rad*.93,.016],lit?0xe1c798:0xb8b6a6,lit?'litReflector':'steel',undefined,16);
      b.ring([X,.702,Z+.013],rad*.83,.006,lit?0xffdeb1:0xbfc2b8,lit?'lens':'steel',undefined,20,5);
      for(let i=0;i<8;i++){
        const a=i*pi/4, cs=Math.cos(a),sn=Math.sin(a);
        b.rod([X+cs*rad*.39,.702+sn*rad*.36,Z+.016],[X+cs*rad*.78,.702+sn*rad*.72,Z+.018],.0028,0xabb1ae,'steel',4)
      }
      b.bulb([X,.702,Z+.020],[rad*(lit?.73:.46),rad*(lit?.69:.43),.012],lit?0xffe4bb:0xabb2ac,lit?'lens':'gloss');
      if(lit)b.bulb([X,.704,Z+.029],[.033,.026,.005],0xfff1d0,'projectorCore',undefined,12);
      else {
        // A warm pilot below the high-beam reflector reads at street distance.
        b.box([X,.675,Z+.023],[.075,.011,.006],0xffcf98,'lens',undefined,.003);
      }
    }
    b.box([x,.642,1.850],[.255,.014,.006],0xffd9a5,'lens',[0,side*.108,0],.003);
    b.box([x+side*.047,.759,1.843],[.141,.008,.006],0xffd9a5,'litReflector',[0,side*.108,0],.002);
    b.box([x,.694,1.869],[.333,.172,.013],0xb6c9d4,'lampCover',[0,side*.108,0],.005);
    b.ctx.headlampGlare.push(b.world([x+side*.068,.7,1.90]));
    b.light([x,.7,1.96],0xffecd5,48,15,'headlight');
    // Fluted amber turn signal lenses wrap around the corners of the fenders.
    b.box([side*.731,.697,1.72],[.099,.163,.139],0xe69139,'gloss',[0,side*.384,0],.032);
    b.box([side*.743,.538,1.776],[.146,.049,.061],trim,'matte',[0,side*.6,0]);
    b.box([side*.647,.416,1.803],[.151,.091,.048],trim,'matte',undefined,.017);
    b.box([side*.647,.416,1.828],[.123,.058,.023],0xb4b2a7,'steel');
    b.tube([[side*.447,.933,.937],[side*.502,.922,1.144],[side*.546,.878,1.47],[side*.556,.823,1.728]],.005,0x535659,'matte',9,4);
    // Twin resting wipers against the cowl.
    const center = side*.304;
    b.rod([center+.149,.966,.996],[center-.032,.993,.966],.01,trim);
    b.rod([center-.228,.999,.964],[center+.25,1.017,.943],.008,soot);
  }
  plate(b,1);
}

function rear(b) {
  b.box([0,.63,-1.809],[1.298,.024,.029],chrome,'steel');
  b.box([0,.54,-1.842],[1.291,.056,.026],trim);
  b.box([0,.858,-1.774],[.206,.059,.039],trim);
  b.box([0,.821,-1.786],[.189,.013,.018],chrome,'steel');
  b.rod([-.26,1.053,-1.722],[.221,1.041,-1.728],.013,trim);
  for (const side of sides) {
    const x = side*.683;
    b.box([x,.822,-1.715],[.216,.378,.123],trim,'matte',[0,-side*.21,0],.029);
    for (let i=0;i<3;i++) {
      b.box([x,.711+i*.111,-1.755],[.188,.104,.085],[0xdeded4,0xa82117,0xd27221][i],
        'gloss',[0,-side*.21,0],.023);
    }
  }
  b.rod([.489,.214,-1.62],[.489,.214,-1.864],.042,chrome,'steel',12);
  b.rod([.489,.214,-1.833],[.489,.214,-1.866],.036,soot,'matte',12);
  plate(b,-1);
}

function cabin(b) {
  const graphite = 0x282d31, fabric = 0x414347;
  const rounded = (pos,size,color,r=.024) => b.box(pos,size,color,'matte',undefined,r);
  rounded([0,.962,-.468],[1.411,.028,2.21],graphite);
  rounded([0,.993,.649],[1.377,.073,.474],graphite,.035);
  rounded([-.367,1.041,.572],[.392,.11,.249],trim,.049);
  // Japanese cars are driven on the right, which appears on the viewer's left.
  b.ring([-.356,1.079,.428],.167,.016,0x1c1d20,'matte',[-.292,0,0],23,6);
  b.rod([-.356,1.071,.419],[-.356,1.017,.599],.039,trim);
  b.rod([-.509,1.088,.422],[-.2,1.088,.422],.021,trim);
  rounded([0,1.449,-.525],[1.224,.036,1.819],graphite);
  b.rod([0,1.448,.355],[0,1.362,.346],.013,trim);
  rounded([0,1.366,.351],[.227,.068,.038],0x15191c,.012);
  for (const side of sides) {
    const x = side*.35;
    rounded([x,1.411,.319],[.38,.033,.13],fabric);
    for (const z of [-.079,-1.073]) {
      const h = z>-.5?1.305:1.276;
      rounded([x,1.085,z],[.434,.276,.153],fabric,.064);
      for (const d of sides) b.rod([x+d*.065,1.206,z],[x+d*.065,h,z],.008,chrome,'steel');
      rounded([x,h,z-.014],[.247,.143,.129],fabric,.054);
    }
    // Rubber surround of the windscreen and sun visor edge.
    b.rod([side*.645,.963,.975],[side*.543,1.449,.482],.015,trim);
  }
  b.rod([-.546,1.441,.496],[.546,1.441,.496],.011,trim);
  b.rod([-.62,.979,.967],[.62,.979,.967],.012,trim);
}

export function buildCar(b) {
  const slope = b.ctx.center(26.5) - b.ctx.center(25.5);
  b.setFrame(b.ctx.center(26)+.55,0,-26,-Math.atan(slope));
  b.ctx.headlampGlare=[];
  b.ctx.headlampAxis=b.world([0,0,1]).sub(b.world([0,0,0])).normalize();
  b.materials.projectorCore=b.finish('Focused dipped-beam source',.19,0,{emissive:0xffeed7,emissiveIntensity:72});
  b.materials.projectorCore.userData.noVoxel=true;
  b.materials.vehicle = b.finish('Mica lacquer', .225, .41);
  b.materials.lens = b.finish('Reflector housing', .25, .17,
    {emissive:0xffd5a8,emissiveIntensity:3.3});
  b.materials.litReflector=b.finish('Dipped-beam illuminated reflector',.23,.34,{emissive:0xffce94,emissiveIntensity:1.35});
  b.materials.lampCover=b.finish('Clear molded lamp cover',.10,.15,{transparent:true,opacity:.14,depthWrite:false});
  b.materials.windshield = b.finish('Tinted automobile glass', .11, .27,
    { transparent:true, opacity:.52, depthWrite:false, side:T.DoubleSide });
  // One baked view of THIS alley (eaves, wire silhouettes and bright windows),
  // not a generic blue environment. During the capture the sampler is null:
  // no material may sample a face while it is bound as the render target.
  const glazeLocal={value:null},glazeWeight={value:0};
  b.materials.windshield.onBeforeCompile=shader=>{
    shader.uniforms.glazeLocal=glazeLocal;shader.uniforms.glazeWeight=glazeWeight;
    shader.fragmentShader='uniform samplerCube glazeLocal; uniform float glazeWeight;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        float glassFres=pow(1.-clamp(dot(wn,eye),0.,1.),3.1);
        vec3 localScene=textureCube(glazeLocal,reflect(-eye,wn)).rgb;
        outgoingLight=mix(outgoingLight,localScene,glazeWeight*(.17+.66*glassFres));
        diffuseColor.a=mix(diffuseColor.a,.91,glassFres*glazeWeight);
        #include <opaque_fragment>`);
  };
  b.ctx.captureCarGlass=(renderer,scene)=>{
    if(glazeLocal.value)return;
    const probe=new T.WebGLCubeRenderTarget(64,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
    const cam=new T.CubeCamera(2.02,120,probe); // clip car itself from its probe
    cam.position.set(b.ctx.center(26)+.55,1.30,-26);
    const prev=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    try{
      cam.update(renderer,scene);
      glazeLocal.value=probe.texture;glazeWeight.value=1;
      scene.userData.carGlassProbe='64px scene-linear HDR cube, captured once';
    }catch(err){probe.dispose();console.warn('Local car glass probe unavailable:',err.message)}
    finally{renderer.setRenderTarget(prev,face,mip)}
  };
  b.box([0,.248,0],[1.472,.169,3.41],soot,'matte',undefined,.053);
  shell(b,[
    [.224,.738,1.739,-1.74,.21],[.249,.778,1.784,-1.786,.213],
    [.348,.809,1.811,-1.801,.186],[.493,.822,1.818,-1.818,.189],
    [.625,.826,1.812,-1.822,.193],[.721,.819,1.798,-1.814,.189],
    [.783,.814,1.795,-1.811,.177],[.828,.794,1.736,-1.796,.181],
    [.858,.789,1.627,-1.787,.167],[.893,.784,1.405,-1.778,.151],
    [.923,.775,1.079,-1.761,.131],[.947,.769,.976,-1.728,.126]
  ],paint,'vehicle',true);
  for (const side of sides) {
    b.box([0,.424,side*1.662],[1.646,.302,.369], paint,'vehicle',undefined,.094);
    b.box([0,.31,side*1.746],[1.539,.067,.19], trim,'matte',undefined,.034);
  }
  shell(b,[
    [.946,.766,.976,-1.728,.129],[.995,.757,.941,-1.698,.13],
    [1.216,.716,.716,-1.602,.125],
    [1.439,.667,.491,-1.508,.118],[1.476,.654,.435,-1.479,.118]
  ],glass,'windshield');
  shell(b,[
    [1.445,.668,.483,-1.526,.139],[1.489,.667,.444,-1.493,.149],
    [1.524,.616,.377,-1.449,.179],[1.551,.452,.266,-1.326,.214]
  ],paint,'vehicle',true);
  for (const side of sides) {
    for (const z of [-1.177,1.188]) wheel(b,side,z);
    const at = (x,y,z) => [side*x,y,z];
    const rail = (x,y,z, w,h,l, c, finish) => b.box(at(x,y,z),[w,h,l],c,finish);
    rail(.806,.44,0, .048,.068,1.693, trim);
    rail(.795,.228,0,.047,.039,1.796, chrome,'steel');
    rail(.768,.957,-.369,.024,.042,2.44,trim);
    rail(.816,.808,.064,.026,.025,2.857,chrome,'steel');
    rail(.657,1.488,-.51,.021,.022,1.742,chrome,'steel');
    b.tube([at(.698,.94,.978),at(.684,1.10,.836),at(.663,1.23,.701),at(.624,1.38,.553),at(.593,1.47,.447),at(.569,1.501,.397)],
      .038,paint,'vehicle',8,7);
    b.tube([at(.687,.947,-1.696),at(.624,1.235,-1.57),at(.579,1.476,-1.467)],
      .059,paint,'vehicle',6,8);
    for (const z of [-1.016,-.211,.826]) {
      b.tube([at(.806,.343,z),at(.825,.629,z),at(.794,.871,z),at(.772,.95,z)],
        .006,trim,'matte',6,4);
    }
    for (const z of [-1.038,-.226]) {
      b.box(at(.716,1.193,z),[.039,.509,.083],trim,'matte',[0,0,side*.2]);
      rail(.822,.762,z+.144,.046,.056,.15,trim);
      rail(.846,.772,z+.144,.017,.023,.12,chrome,'steel');
    }
    b.rod(at(.739,.975,.721),at(.901,1.056,.687),.034,trim);
    b.box(at(.924,1.088,.702),[.193,.119,.144],paint,'vehicle',[0,-side*.24,0],.044);
    b.box(at(.924,1.088,.637),[.154,.097,.033],0x81929f,'gloss',[0,-side*.24,0],.016);
    b.rod(at(.729,.989,.791),at(.631,1.434,.441),.013,trim);
  }
  b.rod([0,1.523,-1.213],[0,1.748,-1.416],.01, trim);
  cabin(b);
  front(b);
  rear(b);
}
