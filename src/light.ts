import * as T from 'three'

// Reconstruct camera-space distances for ambient occlusion in either projection.
export function lighting(renderer: T.WebGLRenderer, scene: T.Scene) {
  const hemi = new T.HemisphereLight(0xfffaff, 0xf1ddce, 1.06)
  const key = new T.DirectionalLight(0xfff1dc, 1.55)
  key.position.set(-2.6, 6, -3.2)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = 0.005
  key.shadow.bias = -0.0001
  key.shadow.radius = 12
  key.shadow.intensity = 0.68
  const fill = new T.DirectionalLight(0xfff7f1, 1.16)
  fill.position.set(4, 1.6, 5)
  scene.add(key, hemi, fill)
  scene.environmentIntensity = 0.38
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const target = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
  })
  const postScene = new T.Scene()
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        colorTex: { value: target.texture },
        depthTex: { value: target.depthTexture },
        frustum: { value: new T.Vector2() },
        clip: { value: new T.Vector2() },
        perspective: { value: false },
        samples: { value: 32 },
        pixel: { value: new T.Vector2() },
      },
      vertexShader: `varying vec2 vUv;
    void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    uniform sampler2D colorTex;
    uniform sampler2D depthTex;
    uniform vec2 frustum;
    uniform vec2 clip;
    uniform bool perspective;
    uniform int samples;
    uniform vec2 pixel;
    varying vec2 vUv;
    vec3 positionAt(vec2 uv){
      float d=texture2D(depthTex,uv).r;
      float z=perspective ? clip.x*clip.y/(clip.y-d*(clip.y-clip.x)) : mix(clip.x,clip.y,d);
      return vec3((uv-.5)*frustum*(perspective?z:1.),-z);
    }
    vec3 slope(vec3 p,vec2 stepUV){
      vec3 a=positionAt(vUv+stepUV)-p;
      vec3 b=p-positionAt(vUv-stepUV);
      return abs(a.z)<abs(b.z)?a:b;
    }
    void main(){
      vec4 c=texture2D(colorTex,vUv);
      vec3 p=positionAt(vUv);
      if(-p.z<clip.y-.01){
        vec2 scale=frustum*(perspective?-p.z:1.);
        vec2 d=pixel*scale;
        vec3 norm=normalize(cross(slope(p,vec2(pixel.x,0)),slope(p,vec2(0,pixel.y))));
        float occ=0.;
        float phi=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        for(int i=0;i<samples;i++){
          float portion=(float(i)+.5)/float(samples);
          float rad=.26*portion*portion+d.x*1.7;
          vec2 off=vec2(cos(phi),sin(phi))*rad;
          phi+=2.399963;
          vec3 sep=positionAt(vUv+off/scale)-p;
          float dist=max(.00001,length(sep));
          occ+=max(0.,dot(norm,sep)/dist-.065)*(1.-smoothstep(.0,.36,dist));
        }
        c.rgb*=exp(-vec3(2.86,3.04,3.27)*occ/float(samples));
        // Compress highlights while keeping natural midtones.
        vec3 over=max(c.rgb-.745,0.);
        c.rgb=min(c.rgb,vec3(.745))+.255*(1.-exp(-over/.255));
      }
      gl_FragColor=c;
      #include <colorspace_fragment>
      gl_FragColor.rgb*=gl_FragColor.a;
    }`,
    }),
  )
  quad.frustumCulled = false
  postScene.add(quad)
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  return {
    draw(camera: T.OrthographicCamera | T.PerspectiveCamera, moving = false) {
      const size = renderer.getDrawingBufferSize(new T.Vector2())
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y)
      const u = quad.material.uniforms
      // Keep motion responsive on high-density displays. Restore full quality at rest.
      u.samples.value = moving ? 12 : 32
      const projection = camera.projectionMatrix.elements
      u.frustum.value.set(2 / projection[0], 2 / projection[5])
      u.perspective.value = camera instanceof T.PerspectiveCamera
      u.clip.value.set(camera.near, camera.far)
      u.pixel.value.set(1 / size.x, 1 / size.y)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.render(postScene, ortho)
    },
    update(radius: number) {
      Object.assign(key.shadow.camera, {
        left: -radius,
        right: radius,
        top: radius,
        bottom: -radius,
        near: 0.1,
        far: radius * 4 + 12,
      })
      key.position.set(-2.6, 6, -3.2).multiplyScalar(Math.max(1, radius / 4))
      key.shadow.camera.updateProjectionMatrix()
      renderer.shadowMap.needsUpdate = true
    },
    dispose() {
      key.shadow.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
      target.dispose()
    },
  }
}
