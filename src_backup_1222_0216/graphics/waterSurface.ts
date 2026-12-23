import * as THREE from 'three';

const waterTime = { value: 0 };
export function updateWaterSurfaces(time: number): void { waterTime.value = time; }

/** Directional ripples and view-dependent sky reflection on a lit water surface. */
export function createWaterSurface(shore = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#28646a', roughness: .24, metalness: .08,
    transparent: true, opacity: .92, side: THREE.DoubleSide, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.uWaterTime = waterTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 vWaterPosition;
      varying vec2 vWaterUv;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vWaterPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vWaterUv = uv;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      uniform float uWaterTime;
      varying vec3 vWaterPosition;
      varying vec2 vWaterUv;
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 p = vWaterPosition.xz;
      float t = uWaterTime;
      float a = dot(p,vec2(.62,.31)) + t*.84;
      float b = dot(p,vec2(-.46,1.17)) - t*1.03;
      float c = dot(p,vec2(2.8,1.31)) + t*1.52 + sin(b*.47)*.7;
      float d = dot(p,vec2(-3.9,5.7)) - t*1.85 + sin(a)*.6;
      float detail = 1.0 - smoothstep(22.0,75.0,distance(cameraPosition,vWaterPosition));
      float ripple = sin(a)*.46 + sin(b)*.30 + sin(c)*.16*detail + sin(d)*.08*detail;
      diffuseColor.rgb *= .92 + ripple*.13;
      ${shore ? `float shoreDistance = min(vWaterUv.x,1.0-vWaterUv.x);
      float bank = 1.0-smoothstep(.01,.12,shoreDistance);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.19,.20,.105), (1.0-smoothstep(.015,.24,shoreDistance))*.58);
      float foam = bank * smoothstep(.15,.72,ripple + sin(c)*.14*detail);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.65,.72,.67),foam*.72);`
      : `float shoreDistance = .5-length(vWaterUv-vec2(.5));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.19,.20,.105), (1.0-smoothstep(.0,.18,shoreDistance))*.5);`}
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec2 slope = cos(a)*vec2(.62,.31)*.15 + cos(b)*vec2(-.46,1.17)*.095
        + cos(c)*vec2(2.8,1.31)*.045*detail + cos(d)*vec2(-3.9,5.7)*.012*detail;
      normal = normalize(mat3(viewMatrix) * normalize(vec3(-slope.x,1.0,-slope.y)));
    `).replace('#include <opaque_fragment>', `
      vec3 eye = normalize(cameraPosition-vWaterPosition);
      vec3 waterN = normalize(vec3(-slope.x,1.0,-slope.y));
      float fresnel = .025 + .975*pow(1.0-max(dot(eye,waterN),0.0),5.0);
      vec3 reflected = reflect(-eye,waterN);
      vec3 sky = mix(vec3(.46,.58,.62),vec3(.12,.28,.42),smoothstep(0.0,.85,reflected.y));
      outgoingLight = mix(outgoingLight,sky,fresnel*.72);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => shore ? 'water-surface-shore-v1' : 'water-surface-v1';
  return material;
}
