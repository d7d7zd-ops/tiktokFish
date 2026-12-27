import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { TANK } from '../config.js';
import { LAYER_CLEAR } from '../core/stage.js';

const IN_W = TANK.w - TANK.glass * 2, IN_D = TANK.d - TANK.glass * 2;

/** 所有水下材质共享的 uniform */
export const WATER = {
  uTime: { value: 0 },
  uCaustic: { value: null },
  uBoxMin: { value: new THREE.Vector3(-IN_W / 2, 0, -IN_D / 2) },
  uBoxMax: { value: new THREE.Vector3(IN_W / 2, TANK.water, IN_D / 2) },
};

export const WATER_GLSL = `
uniform float uTime; uniform sampler2D uCaustic; uniform vec3 uBoxMin; uniform vec3 uBoxMax;
// 视线在水体内走过的长度（解析求交，不需要深度图）
float waterPath(vec3 p){
  vec3 rd=p-cameraPosition; float L=length(rd); rd/=L;
  vec3 a=(uBoxMin-cameraPosition)/rd, b=(uBoxMax-cameraPosition)/rd, m=min(a,b);
  return max(0., L-max(max(m.x,m.y),max(m.z,0.)));
}
float caustic(vec3 p){
  float dep=uBoxMax.y-p.y;
  return textureLod(uCaustic,(p.xz+vec2(.32,.18)*p.y)/5.2,clamp(1.2-dep*.1,0.,2.)).r;
}
vec3 waterTint(float y){ // 随深度变化的水体散射色
  float d=clamp((uBoxMax.y-y)/uBoxMax.y,0.,1.);
  return mix(vec3(.050,.47,.50),vec3(.004,.085,.145),pow(d,.75));
}
vec3 applyWater(vec3 col, vec3 p){
  if(p.y>uBoxMax.y+.02||p.y<0.||abs(p.x)>uBoxMax.x+.03||abs(p.z)>uBoxMax.z+.03) return col;
  float path=waterPath(p), dep=max(0.,uBoxMax.y-p.y);
  col*=exp(-(path+dep*.55)*vec3(.105,.022,.018));
  return mix(waterTint(p.y),col,exp(-path*.085));
}`;

/** 给任意内置材质加上水下吸收、散射与焦散。vertex 可注入额外形变代码 */
export function underwater(mat, { vertexPars = '', vertex = '', fragPars = '', frag = '', causticGain = 1, normal = '' } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WATER, mat.userData.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;varying vec3 vWp;\n${vertexPars}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${normal}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
        #endif
        vWp=(modelMatrix*wq).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${WATER_GLSL}\n${fragPars}`)
      .replace('#include <opaque_fragment>', `
        if(vWp.y<uBoxMax.y){
          float up=inverseTransformDirection(normal,viewMatrix).y;
          float dep=uBoxMax.y-vWp.y;
          float ca=caustic(vWp);
          outgoingLight+=diffuseColor.rgb*(.30+ca*1.9*${causticGain.toFixed(2)})*(max(0.,up*.8+.2)+.10)*exp(-dep*.085)*vec3(.92,1.,.98);
        }
        ${frag}
        #include <opaque_fragment>
        gl_FragColor.rgb=applyWater(gl_FragColor.rgb,vWp);`);
  };
  // 不同注入代码要用不同的 program
  const key = vertexPars + vertex + frag + fragPars + normal + causticGain;
  mat.customProgramCacheKey = () => key;
  return mat;
}

const FSV = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export class Water {
  constructor(stage) {
    this.r = stage.renderer;
    this.group = new THREE.Group();

    // —— 焦散：每帧烘焙一张 256² 可平铺贴图，供全场采样 ——
    this.causticRT = new THREE.WebGLRenderTarget(256, 256, {
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType, depthBuffer: false,
    });
    WATER.uCaustic.value = this.causticRT.texture;
    this.causticQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { uTime: WATER.uTime }, vertexShader: FSV,
      fragmentShader: `varying vec2 vUv;uniform float uTime;
      void main(){float T=uTime*.55+23.;vec2 p=mod(vUv*6.28318,6.28318)-250.,i=p;float c=1.;
        for(int n=0;n<5;n++){float t=T*(1.-3.5/float(n+1));
          i=p+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x));
          c+=1./length(vec2(p.x/(sin(i.x+t)/.005),p.y/(cos(i.y+t)/.005)));}
        c=1.17-pow(c/5.,1.4);gl_FragColor=vec4(vec3(pow(abs(c),8.)),1.);}`,
    }));

    // —— 涟漪：128×80 高度场，GPU 乒乓 ——
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false };
    this.sim = [new THREE.WebGLRenderTarget(128, 80, o), new THREE.WebGLRenderTarget(128, 80, o)];
    this.drops = [];
    this.uDrops = Array.from({ length: 10 }, () => new THREE.Vector4());
    this.simMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, uD: { value: this.uDrops } }, vertexShader: FSV,
      fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform vec4 uD[10];
      void main(){vec2 e=1./vec2(128.,80.);vec4 c=texture2D(t,vUv);
        float a=(texture2D(t,vUv+vec2(e.x,0.)).r+texture2D(t,vUv-vec2(e.x,0.)).r+texture2D(t,vUv+vec2(0.,e.y)).r+texture2D(t,vUv-vec2(0.,e.y)).r)*.25;
        c.g+=(a-c.r)*1.6;c.g*=.984;c.r=(c.r+c.g)*.998;
        for(int i=0;i<10;i++){vec2 d=(vUv-uD[i].xy)*vec2(${IN_W.toFixed(2)},${IN_D.toFixed(2)});
          c.r+=uD[i].w*exp(-dot(d,d)/(uD[i].z*uD[i].z));}
        gl_FragColor=vec4(clamp(c.rg,-1.,1.),0.,1.);}`,
    });
    this.simQuad = new FullScreenQuad(this.simMat);
    this.acc = 0;

    // —— 水面 ——
    const g = new THREE.PlaneGeometry(IN_W, IN_D, 72, 48).rotateX(-Math.PI / 2);
    this.uH = { value: this.sim[0].texture };
    this.surfMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...WATER, uH: this.uH, uRefr: { value: stage.refraction.texture }, uRefrOn: stage.uRefrOn, uEnv: { value: null }, uEnvRot: { value: 0 } },
      vertexShader: `uniform sampler2D uH;uniform float uTime;varying vec3 vP;varying vec2 vU;varying vec4 vC;
      void main(){vU=vec2(uv.x,1.-uv.y);vec3 p=position;
        p.y+=texture2D(uH,vU).r*.55+sin(p.x*1.3+uTime*1.1)*.018+sin(p.z*1.9-uTime*.9+p.x*.6)*.016;
        vP=(modelMatrix*vec4(p,1.)).xyz;vC=projectionMatrix*viewMatrix*vec4(vP,1.);gl_Position=vC;}`,
      fragmentShader: `uniform sampler2D uH,uRefr,uEnv;uniform float uRefrOn,uEnvRot;varying vec3 vP;varying vec2 vU;varying vec4 vC;
      ${WATER_GLSL}
      vec2 wav(vec2 p,float t){ // 细波纹的解析梯度
        vec2 g=vec2(0.);float a=.020;vec2 d=vec2(.8,.6);float f=2.6;
        for(int i=0;i<5;i++){g+=d*cos(dot(p,d)*f+t*(1.+float(i)*.35))*a*f*.5;d=mat2(.36,.93,-.93,.36)*d;f*=1.62;a*=.60;}
        return g;}
      vec3 env(vec3 d){float a=atan(d.z,d.x)+uEnvRot;return texture2D(uEnv,vec2(a*.159155+.5,asin(clamp(d.y,-1.,1.))*.31831+.5)).rgb;}
      void main(){
        vec2 e=1./vec2(128.,80.);
        vec2 gr=vec2(texture2D(uH,vU+vec2(e.x,0.)).r-texture2D(uH,vU-vec2(e.x,0.)).r,texture2D(uH,vU+vec2(0.,e.y)).r-texture2D(uH,vU-vec2(0.,e.y)).r);
        vec3 n=normalize(vec3(-gr.x*3.2,1.,-gr.y*3.2)+vec3(-wav(vP.xz,uTime*1.4),0.).xzy);
        vec3 V=normalize(cameraPosition-vP);
        float F=.02+.98*pow(1.-max(dot(n,V),0.),5.);
        vec3 R=reflect(-V,n);R.y=abs(R.y);
        vec3 refl=env(R);refl=refl/(1.+max(refl.r,max(refl.g,refl.b))*.75);  // 压住朝阳，避免水面整片过曝
        vec2 suv=vC.xy/vC.w*.5+.5;
        vec3 under=mix(waterTint(vP.y)*.9,texture2D(uRefr,suv+vec2(n.x,-n.z)*.05).rgb,uRefrOn);
        under=under*vec3(.86,1.02,1.)+vec3(.0,.03,.035);
        vec3 H=normalize(V+normalize(vec3(-.35,.75,-.55)));
        float sp=pow(max(dot(n,H),0.),420.)*2.2;
        // 贴玻璃处的弯月面高光
        vec2 ed=uBoxMax.xz-abs(vP.xz);float m=smoothstep(.09,.0,min(ed.x,ed.y));
        vec3 c=mix(under,refl,clamp(F,0.,.55))+vec3(1.,.93,.8)*sp+vec3(.35,.6,.62)*m*.45;
        gl_FragColor=vec4(c,mix(.72,1.,uRefrOn));}`,
    });
    this.surface = new THREE.Mesh(g, this.surfMat);
    this.surface.position.y = TANK.water;
    this.surface.layers.set(LAYER_CLEAR);
    this.surface.renderOrder = 2;
    this.group.add(this.surface);

    // —— 体积光束：几片平行面采样同一张焦散图，沿光线方向拉伸 ——
    const sg = new THREE.PlaneGeometry(IN_W, TANK.water - TANK.sand);
    const sm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...WATER },
      vertexShader: 'varying vec3 vP;void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);vP=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `varying vec3 vP;${WATER_GLSL}
      void main(){float d=(uBoxMax.y-vP.y)/uBoxMax.y;
        float x=vP.x+vP.y*.30;
        float c=textureLod(uCaustic,vec2(x/7.5,vP.z*.23+uTime*.006),2.6).r;
        c=smoothstep(.10,.75,c);
        float edge=smoothstep(0.,1.2,uBoxMax.x-abs(vP.x));
        gl_FragColor=vec4(vec3(.42,.95,.90)*c*exp(-d*2.1)*.115*edge,1.);}`,
    });
    const N = 5, shafts = new THREE.InstancedMesh(sg, sm, N), m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) shafts.setMatrixAt(i, m4.makeTranslation(0, (TANK.water + TANK.sand) / 2, -2.4 + i * 1.15));
    shafts.frustumCulled = false; shafts.layers.set(LAYER_CLEAR); shafts.renderOrder = 1;
    this.group.add(shafts);
  }

  setEnv(tex, rot) { this.surfMat.uniforms.uEnv.value = tex; this.surfMat.uniforms.uEnvRot.value = rot; }

  /** 在世界坐标 (x,z) 投一个涟漪 */
  drop(x, z, r = 0.25, a = -0.25) {
    if (this.drops.length < 40) this.drops.push([x / IN_W + 0.5, z / IN_D + 0.5, r, a]);
  }

  update(dt) {
    WATER.uTime.value += dt;
    this.acc = Math.min(this.acc + dt, 1 / 20);
  }

  /** GPU 部分单独一步，便于逻辑快进时跳过 */
  bake() {
    const r = this.r, prev = r.getRenderTarget();
    r.setRenderTarget(this.causticRT);
    this.causticQuad.render(r);
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      for (const u of this.uDrops) { const d = this.drops.shift(); d ? u.set(...d) : u.set(0, 0, 1, 0); }
      this.simMat.uniforms.t.value = this.sim[0].texture;
      r.setRenderTarget(this.sim[1]);
      this.simQuad.render(r);
      this.sim.reverse();
    }
    this.uH.value = this.sim[0].texture;
    r.setRenderTarget(prev);
  }
}
