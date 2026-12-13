import * as T from "three";
import { tankClickPoint } from "./tank-clicks.js";
import { classifyPinch, pinchRatio } from "./xr-gesture.js";

const EXIT_DELAY = 1400;
const RIPPLE_FLASH = 520;
const REPEAT_MS = 320;
// Let a concurrently delivered system selectstart claim the gesture's target.
const ARBITRATION_MS = 65;
const forward = new T.Vector3(0, 0, -1);

/** One stereo view of the existing aquarium; no replacement physics or flat video. */
export function installImmersion({
  renderer, scene, rig, camera, controls, fish, width, depth, waterY,
  tap, onSessionChange, onInterrupt = () => {}, ui,
}) {
  const manager = renderer.xr;
  manager.enabled = true;
  manager.setReferenceSpaceType("local-floor");
  manager.setFramebufferScaleFactor(0.72);
  manager.setFoveation?.(0.65);
  const plaque = document.createElement("canvas");
  plaque.width = 768;
  plaque.height = 192;
  const ctx = plaque.getContext("2d");
  const panelTexture = new T.CanvasTexture(plaque);
  panelTexture.colorSpace = T.SRGBColorSpace;
  const tint = 0xb8f4dc;
  const flat = (extra = {}) => new T.MeshBasicMaterial({
    color: tint, side: T.DoubleSide, toneMapped: false, ...extra,
  });
  const panel = new T.Mesh(new T.PlaneGeometry(0.8, 0.2), flat({
    color: 0xffffff, map: panelTexture, transparent: true, depthWrite: false,
  }));
  panel.name = "exit-plaque";
  panel.position.set(0, 0.52, 3.77);
  panel.rotation.x = -0.45;
  panel.visible = false;
  panel.renderOrder = 9;
  scene.add(panel);
  const progress = new T.Mesh(new T.PlaneGeometry(0.66, 0.006), flat());
  progress.visible = false;
  progress.renderOrder = 10;
  panel.add(progress);

  const reticleGeometry = new T.RingGeometry(0.011, 0.015, 24);
  const reticleInk = flat({ transparent: true, opacity: 0.85, depthWrite: false });
  const rippleRing = new T.Mesh(new T.RingGeometry(0.026, 0.031, 32),
    flat({ transparent: true, opacity: 0, depthWrite: false }));
  rippleRing.name = "selected-ripple";
  rippleRing.visible = false;
  rippleRing.renderOrder = 12;
  scene.add(rippleRing);

  // Short lived optical feedback at exactly the point used for hit testing.
  // Pool the tracked pointers (two hands/controllers and one optional source).
  const pointers = Array.from({length: 3}, (_, i) => {
    const dot = new T.Mesh(reticleGeometry, reticleInk);
    dot.name = "tracked-reticle-" + i;
    dot.visible = false;
    dot.renderOrder = 11;
    const path = new T.BufferGeometry();
    path.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(6), 3).setUsage(T.DynamicDrawUsage));
    const line = new T.Line(path, new T.LineBasicMaterial({
      color: tint, transparent: true, opacity: 0.18, toneMapped: false, depthWrite: false,
    }));
    line.name = "tracked-ray-" + i;
    line.visible = false;
    line.frustumCulled = false;
    line.renderOrder = 10;
    scene.add(dot, line);
    return { dot, line, path };
  });
  const viewerReticle = new T.Mesh(reticleGeometry, reticleInk);
  viewerReticle.name = "view-aim-reticle";
  viewerReticle.visible = false;
  viewerReticle.renderOrder = 11;
  scene.add(viewerReticle);

  let focused = false, dwellStart = null, activeSession, desktopState, ending = false;
  let inputTargetingPanel = false, flashStart = null, lastRippleAt = -Infinity;
  const handStates = new Map();
  const nativeHandArmed = new Set();
  const systemPresses = new Map();
  const pendingRay = new T.Ray(), pendingImpact = new T.Vector3();
  let pendingHand = null, pendingHit = null, pendingAt = 0;
  let lastSystemAt = -Infinity, activeHands = false;
  const caster = new T.Raycaster();
  const position = new T.Vector3(), rotation = new T.Quaternion();
  const ray = new T.Ray(), point = new T.Vector3(), impact = new T.Vector3();
  const worldRotation = new T.Quaternion();
  const tmp = new T.Vector3(), dir = new T.Vector3();
  const tankBounds = new T.Box3(
    new T.Vector3(-width / 2, 0.15, -depth / 2),
    new T.Vector3(width / 2, waterY, depth / 2),
  );

  function redrawPanel() {
    const active = focused || inputTargetingPanel;
    ctx.clearRect(0, 0, 768, 192);
    // A frosted plaque rather than a persistent, brightly coloured HUD.
    ctx.fillStyle = active ? "#163c36f5" : "#081918df";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(6, 6, 756, 180, 54);
    else ctx.rect(6, 6, 756, 180);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = active ? "#a6e8c7" : "#567f73";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e7f6ee";
    ctx.font = "bold 55px system-ui, sans-serif";
    ctx.fillText(ui.localized("exit"), 384, 68);
    ctx.fillStyle = "#adc9bd";
    ctx.font = "32px system-ui, sans-serif";
    ctx.fillText(ui.localized("dwell"), 384, 127);
    panelTexture.needsUpdate = true;
  }
  redrawPanel();

  function posedRay(pose) {
    const { position: p, orientation: q } = pose.transform;
    position.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
    rotation.set(q.x, q.y, q.z, q.w).premultiply(worldRotation);
    ray.origin.copy(position);
    ray.direction.copy(forward).applyQuaternion(rotation).normalize();
  }
  function pick() {
    caster.ray.copy(ray);
    const exit = caster.intersectObject(panel, false)[0];
    const glass = ray.intersectBox(tankBounds, impact);
    if (exit && (!glass || exit.distance < ray.origin.distanceTo(glass))) {
      impact.copy(exit.point);
      return "exit";
    }
    return glass ? "tank" : null;
  }
  function placeReticle(obj, hit, scale = 1) {
    obj.position.copy(hit).addScaledVector(ray.direction, -0.018);
    dir.copy(ray.direction).negate();
    // Plane front faces the pointer, not a fixed world screen.
    obj.quaternion.setFromUnitVectors(normal, dir);
    obj.scale.setScalar(scale);
    obj.visible = true;
  }
  const normal = new T.Vector3(0, 0, 1);
  function showPointer(pointer) {
    const range = ray.origin.distanceTo(impact);
    placeReticle(pointer.dot, impact, Math.max(0.65, Math.min(1.65, range * 0.55)));
    // No long laser running across the peaceful scene: only a near-tip segment.
    const start = tmp.copy(impact).addScaledVector(ray.direction, -Math.min(0.25, range * 0.1));
    const ends = pointer.path.attributes.position;
    ends.setXYZ(0, start.x, start.y, start.z);
    ends.setXYZ(1, pointer.dot.position.x, pointer.dot.position.y, pointer.dot.position.z);
    ends.needsUpdate = true;
    pointer.line.visible = true;
  }
  function endSession() {
    if (!activeSession || ending) return;
    ending = true;
    activeSession.end().catch(() => { ending = false; });
  }
  function browserAim(frame, ref) {
    for (const source of frame.session?.inputSources ?? []) {
      if (source.targetRayMode !== "gaze") continue;
      const pose = frame.getPose(source.targetRaySpace, ref);
      if (pose) return pose;
    }
    return null;
  }
  function aimForHand(frame, ref, source) {
    // A system aim ray is optional and is not evidence of eye-tracker access.
    // If it points to a target, a deliberate hand pinch may confirm it.
    const system = browserAim(frame,ref);
    if (system) { posedRay(system); const hit = pick(); if (hit) return hit; }
    const hand = frame.getPose(source.targetRaySpace,ref);
    if (hand) { posedRay(hand); return pick(); }
    return null;
  }
  function activate(hit,now) {
    if (hit === "exit") { endSession(); return; }
    if (hit !== "tank" || now-lastRippleAt<REPEAT_MS) return;
    const tapPoint = tankClickPoint(ray, fish.filter(f => f.group.visible), { width, depth, waterY }, point);
    if (tapPoint) {
      lastRippleAt=now;
      flashStart = null;
      rippleRing.scale.setScalar(1); rippleRing.material.opacity=.8;
      placeReticle(rippleRing, impact, 1);
      tap(tapPoint);
    }
  }
  function nativeStart(event) {
    const ref=manager.getReferenceSpace(), source=event.inputSource;
    if (!ref || !panel.visible || ending || activeSession?.visibilityState!=="visible") return;
    if (source.targetRayMode==="transient-pointer" && !source.hand) {
      const pose=event.frame.getPose(source.targetRaySpace,ref);
      if (!pose) return;
      posedRay(pose);
      const hit=pick();
      if (!hit) return;
      systemPresses.set(source,{hit,ray:ray.clone(),impact:impact.clone()});
      pendingHand=null;
      return;
    }
    if (source.hand &&
        !handStates.get(source)?.jointSeen && pinchRatio(event.frame,source,ref)===null) {
      nativeHandArmed.add(source);
    }
  }
  function nativeEnd(event) {
    systemPresses.delete(event.inputSource);
    nativeHandArmed.delete(event.inputSource);
  }
  function sourcesChanged(event) {
    for (const source of event.removed ?? []) {
      systemPresses.delete(source); nativeHandArmed.delete(source);
      if (pendingHand===source) pendingHand=null;
    }
  }
  function select(event) {
    const ref = manager.getReferenceSpace(), source=event.inputSource;
    if (!panel.visible || !ref || ending || activeSession?.visibilityState !== "visible") return;
    if (source.targetRayMode==="transient-pointer" && !source.hand) {
      const start=systemPresses.get(source);
      let hit;
      if (start) {
        ({hit}=start); ray.copy(start.ray); impact.copy(start.impact);
        systemPresses.delete(source);
      } else {
        const pose = event.frame.getPose(source.targetRaySpace, ref);
        if (!pose) return;
        posedRay(pose); hit=pick();
      }
      if (!hit) return;
      pendingHand=null; lastSystemAt=event.timeStamp;
      activate(hit,event.timeStamp);
      return;
    }
    if (source.hand) {
      const armed=nativeHandArmed.delete(source);
      // Never count the browser select and directly measured pinch together.
      if (!armed || handStates.get(source)?.jointSeen || pinchRatio(event.frame,source,ref)!==null) return;
      activate(aimForHand(event.frame,ref,source),event.timeStamp);
      return;
    }
    if (activeHands) return;
    const pose = event.frame.getPose(source.targetRaySpace, ref);
    if (!pose) return;
    posedRay(pose);
    activate(pick(),event.timeStamp);
  }
  function clearInteraction() {
    dwellStart = null;
    nativeHandArmed.clear(); systemPresses.clear(); pendingHand=null; lastSystemAt=-Infinity;
    for(const state of handStates.values())state.state="unknown";
    activeHands=false;
    progress.visible = viewerReticle.visible = rippleRing.visible = false;
    flashStart = null;
    for (const p of pointers) p.dot.visible = p.line.visible = false;
    if (focused || inputTargetingPanel) {
      focused = inputTargetingPanel = false;
      redrawPanel();
    }
  }
  function visibility() {
    if (activeSession?.visibilityState !== "visible") { clearInteraction(); onInterrupt(); }
  }
  function start() {
    desktopState = {
      position: camera.position.clone(), quaternion: camera.quaternion.clone(),
      aspect: camera.aspect, projection: camera.projectionMatrix.clone(),
    };
    controls.enabled = false;
    rig.position.set(0, 0, 5.4);
    rig.updateMatrixWorld(true);
    rig.getWorldQuaternion(worldRotation);
    panel.visible = true;
    handStates.clear(); nativeHandArmed.clear(); lastRippleAt=-Infinity;
    panel.updateWorldMatrix(true, false);
    onSessionChange(true);
    ui.xr("active");
    ui.status("inXR");
  }
  function end() {
    activeSession?.removeEventListener("selectstart", nativeStart);
    activeSession?.removeEventListener("select", select);
    activeSession?.removeEventListener("selectend", nativeEnd);
    activeSession?.removeEventListener("inputsourceschange", sourcesChanged);
    activeSession?.removeEventListener("visibilitychange", visibility);
    activeSession = null;
    ending = false;
    panel.visible = false;
    clearInteraction();
    rig.position.set(0, 0, 0);
    rig.updateMatrixWorld(true);
    if (desktopState) {
      camera.position.copy(desktopState.position);
      camera.quaternion.copy(desktopState.quaternion);
      camera.aspect = desktopState.aspect;
      camera.projectionMatrix.copy(desktopState.projection);
      camera.projectionMatrixInverse.copy(desktopState.projection).invert();
      desktopState = null;
    }
    controls.enabled = true;
    controls.update();
    onSessionChange(false);
    ui.xr("available");
    ui.status("compatible");
  }
  manager.addEventListener("sessionstart", start);
  manager.addEventListener("sessionend", end);

  return {
    get active() { return manager.isPresenting; },
    async probeXR() {
      if (!globalThis.isSecureContext) {
        ui.xr("unavailable"); ui.status("secure"); return;
      }
      try {
        const supported = await navigator.xr?.isSessionSupported("immersive-vr");
        ui.xr(supported ? "available" : "unavailable");
        ui.status(supported ? "compatible" : "unsupported");
      } catch {
        ui.xr("unavailable"); ui.status("unsupported");
      }
    },
    async toggleXR() {
      if (activeSession) { endSession(); return; }
      ui.xr("pending"); ui.status("pending");
      let candidate;
      try {
        // Keep the permission call in the click's synchronous execution, before any await.
        candidate = await navigator.xr.requestSession("immersive-vr", {
          requiredFeatures: ["local-floor"], optionalFeatures: ["hand-tracking"],
        });
        activeSession = candidate;
        candidate.addEventListener("selectstart", nativeStart);
        candidate.addEventListener("select", select);
        candidate.addEventListener("selectend", nativeEnd);
        candidate.addEventListener("inputsourceschange", sourcesChanged);
        candidate.addEventListener("visibilitychange", visibility);
        await manager.setSession(candidate);
        // A hint only: never block entry or alter the desktop path.
        if (candidate.updateTargetFrameRate && Array.from(candidate.supportedFrameRates ?? []).includes(90)) {
          void candidate.updateTargetFrameRate(90).catch(() => {});
        }
      } catch (error) {
        console.warn("[Stillwater] immersive session unavailable", error);
        if (candidate) {
          candidate.removeEventListener("selectstart", nativeStart);
          candidate.removeEventListener("select", select);
          candidate.removeEventListener("selectend", nativeEnd);
          candidate.removeEventListener("inputsourceschange", sourcesChanged);
          candidate.removeEventListener("visibilitychange", visibility);
          await candidate.end().catch(() => {});
        }
        activeSession = null;
        ui.xr("available"); ui.status("xrFailed");
      }
    },
    update(now, xrFrame) {
      const ref = manager.getReferenceSpace();
      if (!xrFrame || !ref || activeSession?.visibilityState !== "visible") {
        clearInteraction(); return;
      }
      if (rippleRing.visible) {
        flashStart ??= now;
        const life = Math.min(1, (now - flashStart) / RIPPLE_FLASH);
        rippleRing.scale.setScalar(1 + life * 2.7);
        rippleRing.material.opacity = .8 * (1 - life) ** 2;
        rippleRing.visible = life < 1;
      }
      let onPanel = false, count = 0;
      const sources=xrFrame.session.inputSources;
      activeHands=false;
      for(const source of sources){
        if(!source.hand)continue;
        const pose=xrFrame.getPose(source.targetRaySpace,ref);
        const ratio=pinchRatio(xrFrame,source,ref);
        const hand=handStates.get(source) ?? {state:"unknown",jointSeen:false};
        const classified=classifyPinch(hand.state,ratio);
        hand.state=classified.state;
        hand.jointSeen ||= ratio!==null;
        handStates.set(source,hand);
        if (pendingHand===source&&ratio===null) pendingHand=null;
        if(!pose&&ratio===null)continue;
        activeHands=true;
        const hit=aimForHand(xrFrame,ref,source);
        if(hit){
          if(count<pointers.length)showPointer(pointers[count++]);
          onPanel ||= hit==="exit";
          if (classified.fire && !systemPresses.size && now-lastSystemAt>=ARBITRATION_MS) {
            pendingHand=source; pendingHit=hit; pendingAt=now;
            pendingRay.copy(ray); pendingImpact.copy(impact);
          }
          if(!activeSession||ending){clearInteraction();return}
        }
      }
      for(const [source] of handStates)if(!Array.prototype.includes.call(sources,source)){
        handStates.delete(source);nativeHandArmed.delete(source);
      }
      if (pendingHand && !Array.prototype.includes.call(sources,pendingHand)) pendingHand=null;
      if (pendingHand && now-pendingAt>=ARBITRATION_MS) {
        pendingHand=null;
        ray.copy(pendingRay); impact.copy(pendingImpact); activate(pendingHit,now);
        if (!activeSession||ending) { clearInteraction(); return; }
      }
      if(!activeHands)for(const source of sources){
        if(source.hand||source.targetRayMode!=="tracked-pointer")continue;
        const pose=xrFrame.getPose(source.targetRaySpace,ref);
        if(!pose)continue;
        posedRay(pose);
        const hit=pick();
        if(!hit)continue;
        if(count<pointers.length)showPointer(pointers[count++]);
        onPanel ||= hit==="exit";
      }
      if(ending){clearInteraction();return}
      for (; count < pointers.length; count++)
        pointers[count].dot.visible = pointers[count].line.visible = false;
      const pointerChanged = inputTargetingPanel !== onPanel;
      inputTargetingPanel = onPanel;
      const gaze = browserAim(xrFrame,ref) || xrFrame.getViewerPose(ref);
      let underGaze = false;
      if (gaze && !onPanel) {
        posedRay(gaze);
        underGaze = pick() === "exit";
      }
      if (underGaze) placeReticle(viewerReticle, impact, .8);
      else viewerReticle.visible = false;
      if (underGaze !== focused || pointerChanged) {
        focused = underGaze; redrawPanel();
      }
      if (!underGaze) {
        dwellStart = null; progress.visible = false; return;
      }
      dwellStart ??= now;
      const portion = Math.min(1, Math.max(0, (now - dwellStart) / EXIT_DELAY));
      progress.visible = portion > 0;
      progress.scale.x = Math.max(portion, 0.001);
      progress.position.set(-0.33 + 0.33 * portion, -0.073, 0.002);
      if (portion >= 1) {
        clearInteraction();
        endSession();
      }
    },
    redrawPanel,
  };
}
