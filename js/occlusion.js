// Occlusion culling for the city. After the scene is drawn, an invisible box round each city chunk is drawn against the
// depth buffer inside a WebGL2 occlusion query. A chunk whose box showed no pixels is hidden next frame (and the frame
// after it is tested again), so blocks behind the buildings in front of you cost nothing. Chunks near the camera are
// never hidden, so shadows and reflections close by don't pop. With no WebGL2 query support this switches itself off.
import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';

export class OcclusionPass extends Pass {
  constructor(renderer, camera, chunks) {
    super(); this.needsSwap = false; this.camera = camera; this.chunks = chunks; this.enabled = true; this.hidden = 0;
    const gl = renderer.getContext(); this.gl = gl;
    this.ok = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    this.scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (const c of chunks) {
      const m = new THREE.Mesh(geo, mat); c.box.getCenter(m.position); c.box.getSize(m.scale); m.scale.addScalar(2); m.frustumCulled = true; m.matrixAutoUpdate = false; m.updateMatrix();
      m.geometry.boundingSphere = null; m.userData.c = c; c.proxy = m; c.query = null; c.waiting = false; c.occluded = false;
      m.onBeforeRender = () => { c.seen = true; if (!this.ok || c.waiting) return; c.query = c.query || gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, c.query); c.active = true; };
      m.onAfterRender = () => { if (c.active) { gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); c.active = false; c.waiting = true; } };
      this.scene.add(m);
    }
  }
  // read last frame's answers and set what to draw this frame; call before rendering
  apply(cam) {
    if (!this.ok || !this.enabled) { for (const c of this.chunks) c.occluded = false; return; }
    const gl = this.gl; let h = 0;
    for (const c of this.chunks) {
      const d = c.box.distanceToPoint(cam.position);
      if (c.waiting && gl.getQueryParameter(c.query, gl.QUERY_RESULT_AVAILABLE)) { c.occluded = !gl.getQueryParameter(c.query, gl.QUERY_RESULT); c.waiting = false; }
      if (d < 160 || !c.seen) c.occluded = false; c.seen = false;
      if (c.occluded) h++;
    }
    this.hidden = h;
  }
  render(renderer, writeBuffer, readBuffer) {
    if (!this.ok || !this.enabled) return;
    const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.render(this.scene, this.camera); renderer.autoClear = ac;
  }
}
