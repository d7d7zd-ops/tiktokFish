import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import dawn from '@pmndrs/assets/hdri/dawn.exr.js'; // CC0
import { colorTexture, normalTexture } from '../core/textures.js';
import { WATER } from './water.js';
import { fbm, noise, lerp, smooth } from '../core/noise.js';

const ENV_ROT = 1.62; // 把日出最亮处转到水缸正后方

export function buildEnvironment(stage, water) {
  const { scene } = stage;

  // 直接解码 base64，避免 fetch(data:) 在严格 CSP 下被拦
  const bin = atob(dawn.split(',')[1]);
  const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
  const loader = new EXRLoader();
  loader.setDataType(THREE.HalfFloatType);
  const e = loader.parse(buf);
  const env = new THREE.DataTexture(e.data, e.width, e.height, e.format, e.type);
  env.colorSpace = THREE.LinearSRGBColorSpace;
  env.minFilter = env.magFilter = THREE.LinearFilter;
  env.wrapS = THREE.RepeatWrapping;
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  scene.environment = env;
  scene.background = env;
  scene.backgroundBlurriness = 0.12;
  scene.backgroundIntensity = 0.62;
  scene.environmentIntensity = 0.7;
  scene.backgroundRotation.y = scene.environmentRotation.y = ENV_ROT;
  water.setEnv(env, ENV_ROT);

  // 主光：带阴影的暖色斜上光
  const key = new THREE.DirectionalLight(0xffdcb0, 2.6);
  key.position.set(-7, 22, 9);
  key.target.position.set(0, 3, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 12, bottom: -12, near: 5, far: 45 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  scene.add(key, key.target);
  // 轮廓光：从日出方向打过来
  const rim = new THREE.DirectionalLight(0xffb487, 1.1);
  rim.position.set(5, 9, -14);
  scene.add(rim);

  // 镜头微俯，画面里看到的是栈台后面的湖面：画成散焦的黎明水面 + 光斑
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(60, 46), new THREE.ShaderMaterial({
    uniforms: { uTime: WATER.uTime },
    vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform float uTime;
    float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){
      float y=clamp((v.y+9.)/24.,0.,1.);                 // 0 近处 → 1 接近天际线
      vec3 c=mix(vec3(.030,.075,.125),vec3(.105,.115,.215),smoothstep(0.,.45,y));
      c=mix(c,vec3(.52,.22,.17),smoothstep(.35,.85,y));
      c=mix(c,vec3(1.05,.55,.26),smoothstep(.72,1.05,y));
      float s=n(vec2(v.x*.16,v.y*1.5-uTime*.12))*.6+n(vec2(v.x*.35+9.,v.y*3.2+uTime*.17))*.4;
      c*=.62+s*.75;
      float path=exp(-pow(v.x*.115,2.));                 // 日出倒影光带
      c+=vec3(1.,.48,.2)*path*pow(s,2.)*(.12+y*.75);
      for(int k=0;k<2;k++){                               // 镜头光斑
        vec2 g=vec2(v.x,v.y*1.25)*(k==0?.62:.95)+float(k)*17.,i=floor(g);
        float r=h(i),tw=.5+.5*sin(uTime*(.6+r*1.8)+r*40.);
        vec2 q=fract(g)-.5-(vec2(h(i+3.),h(i+7.))-.5)*.4;
        float d=length(q),R=.17+r*.12;
        float disc=smoothstep(R,R-.035,d)*(.8+.25*smoothstep(R*.5,R,d));
        c+=vec3(1.,.60,.30)*disc*tw*step(.62,r)*(.10+path*.5)*smoothstep(.05,.6,y);}
      gl_FragColor=vec4(c*mix(vec3(.42,.42,.46),vec3(.17,.15,.19),smoothstep(.3,1.,y)),1.);}`,
  }));
  lake.position.set(0, 0, -15);
  scene.add(lake);

  // 旧木平台
  const planks = 7;
  const grain = (u, v) => {
    const p = Math.floor(u * planks), f = u * planks - p;
    const warp = fbm(p * 9.1 + f * 2, v * 3, 2, 3) * 0.5;
    const ring = Math.sin((f + warp) * 15 + noise(p * 31 + f * 9, v * 4) * 4) * 0.5 + 0.5;
    const fine = noise(f * 90 + p * 77, v * 9);
    const gap = Math.min(f, 1 - f);
    return { p, ring, fine, gap: smooth(0.0, 0.022, gap) };
  };
  const map = colorTexture(1024, 1024, (u, v) => {
    const g = grain(u, v), tone = 0.78 + noise(g.p * 17.3) * 0.4;
    const k = (0.55 + g.ring * 0.25 + g.fine * 0.3) * tone * lerp(0.12, 1, g.gap) * (0.75 + fbm(u * 5, v * 5, 7) * 0.5);
    return [0.315 * k, 0.265 * k, 0.20 * k];
  }, { repeat: true });
  const nrm = normalTexture(1024, 1024, (u, v) => { const g = grain(u, v); return g.gap * 3 + g.ring * 0.25 + g.fine * 0.5; }, 1.1, { repeat: true });
  for (const t of [map, nrm]) { t.repeat.set(1.7, 1); t.anisotropy = 8; }
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(34, 0.6, 26),
    new THREE.MeshStandardMaterial({ map, normalMap: nrm, roughness: 0.62, metalness: 0 }));
  deck.position.set(0, -0.62, 6);
  deck.receiveShadow = true;
  scene.add(deck);

  // 缸体透出的青色光洒在木台上：一张加性贴花，省一盏灯
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(33, 25).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 v;void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;void main(){vec2 q=max(abs(v+vec2(0.,6.0))-vec2(4.4,2.8),0.);float d=length(q);
      gl_FragColor=vec4(vec3(.02,.20,.20)*exp(-d*.75),1.);}`,
  }));
  glow.position.set(0, -0.31, 6);
  scene.add(glow);

  // 远处的暖色灯串：泛光后形成景深光斑
  const n = 26, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.7, 1.05) }), n);
  const m = new THREE.Matrix4(), pts = [];
  for (let i = 0; i < n; i++) {
    const row = i < 13 ? 0 : 1, s = (i % 13) / 12;
    const x = lerp(-10, 10, s), sag = Math.pow(((s * 2) % 1) - 0.5, 2) * 6;
    const y = 15.2 + row * 2.1 + sag - 0.4, z = -7 - row * 4;
    bulbs.setMatrixAt(i, m.makeTranslation(x, y, z));
    pts.push([x, y + 0.12, z]);
  }
  scene.add(bulbs);
  for (const row of [0, 1]) {
    const c = new THREE.CatmullRomCurve3(pts.slice(row * 13, row * 13 + 13).map((p) => new THREE.Vector3(...p)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 60, 0.022, 4), new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 1 })));
  }
}
