import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export interface Engine {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  focusGrade: { value: number };
  resize(): void;
  setRenderScale(scale: number): number;
  getRenderScale(): number;
  getMinimumRenderScale(): number;
  getMaximumRenderScale(): number;
  getRenderSize(): { width: number; height: number };
  setAntialiasing(enabled: boolean): void;
  getMaximumAnisotropy(): number;
  render(): void;
}

export function createEngine(host: HTMLElement): Engine {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#aebdc0');
  scene.fog = new THREE.FogExp2('#aebdc0', 0.0019);
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 450);
  // Keep native multisampling for the reliable baseline. Optional FXAA adds a
  // post-process layer on capable browsers without making it a boot dependency.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  const maximumPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  const boundedScale = (width: number, height: number): number => Math.min(1, width / (window.innerWidth * maximumPixelRatio), height / (window.innerHeight * maximumPixelRatio));
  let maximumRenderScale = boundedScale(1920, 1080);
  let minimumRenderScale = Math.min(maximumRenderScale, boundedScale(1280, 720) * 0.75);
  let renderScale = boundedScale(1600, 900);
  const applyRenderScale = (): void => {
    renderer.setPixelRatio(maximumPixelRatio * renderScale);
    composer.setPixelRatio(maximumPixelRatio * renderScale);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  };
  renderer.setPixelRatio(maximumPixelRatio * renderScale);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // DirectionalLight follows the player, so Three's default continuous shadow
  // update redraws the full shadow map on every frame. Lighting marks it dirty
  // at a controlled cadence instead.
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.domElement.id = 'canvas';
  host.appendChild(renderer.domElement);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(maximumPixelRatio * renderScale);
  composer.addPass(new RenderPass(scene, camera));
  // Keep post-processing to one inexpensive color/vignette pass. SSAO and
  // multi-level bloom were consuming a large part of the browser frame budget.
  const focusGrade = { value: 0 };
  const filmic = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uFocus: focusGrade,
      uCinematic: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uFocus;
      uniform float uCinematic;
      uniform vec2 uResolution;
      varying vec2 vUv;
      void main(){
        vec4 source=texture2D(tDiffuse,vUv);
        vec3 color=source.rgb;
        float gray=dot(color,vec3(0.299,0.587,0.114));
        if(uCinematic>0.5){
          vec2 px=3.0/uResolution;
          vec3 glow=vec3(0.0);
          for(int i=0;i<8;i++){
            float a=float(i)*0.7854;
            glow+=max(texture2D(tDiffuse,vUv+vec2(cos(a),sin(a))*px*(1.0+mod(float(i),2.0))).rgb-0.85,0.0);
          }
          color+=glow*0.05;
          color*=mix(vec3(0.93,0.98,1.08),vec3(1.08,1.01,0.91),smoothstep(0.02,0.6,gray));
          
          vec2 v=vUv*2.0-1.0;
          color*=1.0-0.07*smoothstep(0.35,1.8,dot(v,v));
          gray=dot(color,vec3(0.299,0.587,0.114));
        }
        vec3 sepia=vec3(gray*1.07,gray*0.91,gray*0.70);
        color=mix(color,sepia,0.48*uFocus);
        vec2 centered=vUv*2.0-1.0;
        float vignette=1.0-smoothstep(0.28,1.42,dot(centered,centered));
        color*=mix(1.0,mix(0.84,1.0,vignette),uFocus);
        gl_FragColor=vec4(color,source.a);
      }
    `,
  });
  composer.addPass(filmic);
  const fxaa = new ShaderPass(FXAAShader);
  fxaa.renderToScreen = false;
  composer.addPass(fxaa);
  composer.addPass(new OutputPass());
  let antialiasing = false;
  const updateFxaaResolution = (): void => {
    const { width, height } = engineRenderSize();
    (fxaa.uniforms['resolution']?.value as THREE.Vector2 | undefined)?.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  };
  const engineRenderSize = (): { width: number; height: number } => ({
    width: Math.round(window.innerWidth * maximumPixelRatio * renderScale),
    height: Math.round(window.innerHeight * maximumPixelRatio * renderScale),
  });
  const resize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    maximumRenderScale = boundedScale(1920, 1080);
    minimumRenderScale = Math.min(maximumRenderScale, boundedScale(1280, 720) * 0.75);
    renderScale = THREE.MathUtils.clamp(renderScale, minimumRenderScale, maximumRenderScale);
    applyRenderScale();
    filmic.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
    updateFxaaResolution();
  };
  window.addEventListener('resize', resize);
  return {
    renderer,
    scene,
    camera,
    focusGrade,
    resize,
    setRenderScale(scale: number): number {
      renderScale = THREE.MathUtils.clamp(scale, minimumRenderScale, maximumRenderScale);
      applyRenderScale();
      return renderScale;
    },
    getRenderScale: () => renderScale,
    getMinimumRenderScale: () => minimumRenderScale,
    getMaximumRenderScale: () => maximumRenderScale,
    getRenderSize: () => ({
      width: Math.round(window.innerWidth * maximumPixelRatio * renderScale),
      height: Math.round(window.innerHeight * maximumPixelRatio * renderScale),
    }),
    setAntialiasing(enabled: boolean): void { antialiasing = enabled; },
    getMaximumAnisotropy: () => renderer.capabilities.getMaxAnisotropy(),
    render: () => {
      fxaa.enabled = antialiasing;
      filmic.uniforms.uCinematic.value = antialiasing ? 1 : 0;
      if (focusGrade.value > 0.001 || antialiasing) composer.render();
      else renderer.render(scene, camera);
    },
  };
}

