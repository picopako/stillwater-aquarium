import assert from "node:assert/strict";
import * as T from "three";
import { installImmersion } from "../src/immersion.js";
const fakeContext = { clearRect() {}, beginPath() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {} };
globalThis.document = { createElement: () => ({ getContext: () => fakeContext }) };
Object.defineProperty(globalThis, "isSecureContext", { value: true });
const scene = new T.Scene(), rig = new T.Group(), camera = new T.PerspectiveCamera();
const controls = { enabled: true, update() {} };
camera.position.set(7, 4.6, 10);
rig.add(camera); scene.add(rig);
const previous = camera.position.clone();
const changes = [], status = [], mode = [], selections = [], request = [], targets = [];
let session;
class MockXRSession extends EventTarget {
  visibilityState = "visible";
  inputSources = [];
  supportedFrameRates = new Float32Array([72, 90]);
  async updateTargetFrameRate(v) { targets.push(v); }
  async end() {
    manager.isPresenting = false;
    manager.dispatchEvent({ type: "sessionend" });
  }
}
const manager = new T.EventDispatcher();
manager.setReferenceSpaceType = (v) => assert.equal(v, "local-floor");
manager.setFramebufferScaleFactor = (v) => assert.equal(v, 0.72);
manager.getReferenceSpace = () => ({});
manager.setSession = async (s) => {
  session = s;
  manager.isPresenting = true;
  manager.dispatchEvent({ type: "sessionstart" });
};
let rejected = false;
Object.defineProperty(globalThis, "navigator", { value: { xr: {
  isSessionSupported: async (m) => m === "immersive-vr",
  requestSession: async (m, options) => {
    request.push([m, options.requiredFeatures]);
    if (rejected) throw new Error("mock user decline");
    return new MockXRSession();
  }
} } });
const api = installImmersion({
  renderer: { xr: manager }, scene, rig, camera, controls,
  fish: [], width: 6, depth: 3, waterY: 2.86,
  tap: (p) => selections.push(p.clone()),
  onSessionChange: (v) => changes.push(v),
  ui: { localized: (k) => k, status: (v) => status.push(v), xr: (v) => mode.push(v) },
});
await api.probeXR();
assert.equal(mode.at(-1), "available");
await api.toggleXR();
assert.deepEqual(request[0], ["immersive-vr", ["local-floor"]]);
assert.deepEqual(targets, [90]);
assert.equal(controls.enabled, false);
assert.equal(rig.position.z, 5.4);
assert.equal(api.active, true);
const viewer = new T.Vector3(0, 1.5, 0);
const direction = (x,y,z) => new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,-1), new T.Vector3(x,y,z).normalize());
const fakePose = (orientation) => ({ transform: { position: viewer, orientation } });
const fakeFrame = (orientation) => ({
  session, getPose: () => fakePose(orientation), getViewerPose: () => fakePose(orientation),
});
const click = new Event("select");
Object.assign(click, {
  frame: fakeFrame(direction(0,0,-1)),
  inputSource: { targetRaySpace: {} },
});
const ahead = direction(0,0,-1);
const reticle = scene.getObjectByName("tracked-reticle-0");
const rayLine = scene.getObjectByName("tracked-ray-0");
const ripple = scene.getObjectByName("selected-ripple");
session.inputSources = [{targetRayMode: "tracked-pointer", targetRaySpace: {}}];
api.update(10, fakeFrame(ahead));
assert.equal(selections.length, 0, "hover must not act");
assert.equal(reticle.visible, true);
assert.equal(rayLine.visible, true);
assert.ok(Math.abs(reticle.position.z - 1.518) < .001);
session.dispatchEvent(click);
assert.equal(selections.length, 1, "one browser select, one tank action");
assert.ok(selections[0].z < 1.5 && selections[0].z > 1);
assert.ok(ripple.visible);
assert.ok(ripple.position.equals(reticle.position), "same visible and actual impact point");
api.update(20, fakeFrame(ahead));
assert.equal(ripple.material.opacity, .8);
api.update(540, fakeFrame(ahead));
assert.equal(ripple.visible, false);
session.inputSources = [];
api.update(600, fakeFrame(ahead));
assert.equal(reticle.visible, false, "tracking loss clears cursor");
assert.equal(rayLine.visible, false);
const target = direction(0, .52-1.5, 3.77-5.4);
api.update(660, fakeFrame(target));
api.update(700, fakeFrame(direction(0,0,-1)));
api.update(1000, fakeFrame(target));
api.update(1600, fakeFrame(target));
assert.equal(api.active, true, "looking away resets dwell");
session.visibilityState = "hidden";
session.dispatchEvent(new Event("visibilitychange"));
session.visibilityState = "visible";
api.update(1700, fakeFrame(target));
api.update(3020, fakeFrame(target));
assert.equal(api.active, true, "hidden interval does not count");
api.update(3100, fakeFrame(target));
assert.equal(api.active, false, "continuous gaze can exit without hand input");
assert.equal(controls.enabled, true);
assert.equal(scene.getObjectByName("view-aim-reticle").visible, false);
assert.ok(previous.equals(camera.position));
assert.equal(rig.position.z, 0);
assert.deepEqual(changes, [true, false]);
rejected = true;
const warn = console.warn; console.warn = () => {};
await api.toggleXR();
console.warn = warn;
assert.equal(api.active, false);
assert.equal(status.at(-1), "xrFailed");
assert.equal(mode.at(-1), "available");
console.log("PASS: mocked WebXR negotiation, tank ray, cancellation, gaze reset, hidden interval, and restored window camera.");

const tracker = {targetRayMode:"tracked-pointer",targetRaySpace:{},hand:new Map(["thumb-tip","index-finger-tip","wrist","middle-finger-metacarpal"].map(k=>[k,k]))};
const controller = {targetRayMode:"tracked-pointer",targetRaySpace:{}};
const systemAim = {targetRayMode:"gaze",targetRaySpace:{}};
const handFrame = (ratio, withAim=false) => {
  const f=fakeFrame(ahead);
  f.getPose=(space)=>space===systemAim.targetRaySpace
    ? fakePose(direction(0,.12,-1))
    : fakePose(withAim?direction(1,0,0):ahead);
  f.getJointPose=(key)=>ratio===null?null:({transform:{position:{
    x:key==="index-finger-tip"?ratio*.06:0,
    y:key==="wrist"?-.06:0,z:0
  }}});
  return f;
};
function dispatchInput(type,source,frame,timestamp) {
  const e=new Event(type);
  Object.assign(e,{frame,inputSource:source});
  Object.defineProperty(e,"timeStamp",{value:timestamp});
  session.dispatchEvent(e);
}
assert.equal(api.active,false,"rejected session left inactive");
rejected=false;
await api.toggleXR();
session.inputSources=[tracker,controller,systemAim];
api.update(4000,handFrame(.2,true));
assert.equal(selections.length,1,"held on acquisition must not fire");
api.update(4010,handFrame(.6,true));
dispatchInput("select",controller,handFrame(.6,true),4020);
assert.equal(selections.length,1,"controller cannot act while hand is tracked");
api.update(4130,handFrame(.2,true));
assert.equal(selections.length,1,"joint pinch waits briefly for system targeting");
api.update(4196,handFrame(.2,true));
assert.equal(selections.length,2,"system ray aims, measured intentional pinch confirms");
dispatchInput("selectstart",tracker,handFrame(.2,true),4197);
dispatchInput("select",tracker,handFrame(.2,true),4198);
assert.equal(selections.length,2,"native select cannot duplicate joint pinch");
api.update(4200,handFrame(null,true));
api.update(4600,handFrame(.2,true));
assert.equal(selections.length,2,"tracking loss requires open before another pinch");
api.update(4700,handFrame(.6,true));
api.update(4800,handFrame(.24,true));
api.update(4866,handFrame(.24,true));
assert.equal(selections.length,3);
const nativeHand={...tracker,targetRaySpace:{},hand:new Map(tracker.hand)};
session.inputSources=[nativeHand,controller];
api.update(5250,handFrame(null));
dispatchInput("select",nativeHand,handFrame(null),5300);
assert.equal(selections.length,3,"orphan hand select must not act");
dispatchInput("selectstart",nativeHand,handFrame(null),5310);
dispatchInput("select",nativeHand,handFrame(null),5320);
assert.equal(selections.length,4,"browser-managed hand pinch fallback works");
dispatchInput("select",nativeHand,handFrame(null),5330);
assert.equal(selections.length,4,"native hand completion is one shot");
session.inputSources=[controller];
api.update(5720,fakeFrame(ahead));
dispatchInput("select",controller,fakeFrame(ahead),5730);
assert.equal(selections.length,5,"controller works when no hands are tracked");
await api.toggleXR();

console.log("PASS: pinch hysteresis and rearming, optional system ray, duplicate prevention, native hand and controller fallback.");

await api.toggleXR();
const transient={targetRayMode:"transient-pointer",targetRaySpace:{}};
const mixed=(ratio,handAim,eventAim)=>{
  const f=handFrame(ratio);
  f.getPose=(space)=>fakePose(space===transient.targetRaySpace?eventAim:handAim);
  return f;
};
const miss=direction(1,0,0), otherTank=direction(.34,0,-1);
session.inputSources=[tracker,controller];
api.update(6000,mixed(.6,miss,ahead));
api.update(6010,mixed(.2,miss,ahead));
dispatchInput("selectstart",transient,mixed(.2,miss,ahead),6020);
dispatchInput("select",controller,mixed(.2,ahead,ahead),6030);
assert.equal(selections.length,5,"controller still cannot act during tracked hand");
dispatchInput("select",transient,mixed(.2,miss,otherTank),6080);
dispatchInput("selectend",transient,mixed(.2,miss,otherTank),6081);
assert.equal(selections.length,6,"system target survives a simultaneous tracked hand that misses");
assert.ok(Math.abs(selections.at(-1).x)<.001,"target comes from transient start, not release position");

// Joint threshold first, followed by system confirmation. Joint aims at EXIT,
// but the system confirmation aims at the tank, even if the pinch is held.
api.update(6500,mixed(.6,target,otherTank));
api.update(6510,mixed(.2,target,otherTank));
assert.equal(api.active,true,"joint-directed exit waits for arbitration");
dispatchInput("selectstart",transient,mixed(.2,target,otherTank),6530);
api.update(6650,mixed(.2,target,otherTank));
assert.equal(api.active,true,"hold cannot let the displaced joint target fire");
dispatchInput("select",transient,mixed(.2,target,otherTank),6750);
dispatchInput("selectend",transient,mixed(.2,target,otherTank),6751);
assert.equal(selections.length,7); assert.ok(selections.at(-1).x>1);
assert.equal(api.active,true);

// Opposite order: the complete system action precedes the joint threshold.
api.update(7100,mixed(.6,target,ahead));
dispatchInput("selectstart",transient,mixed(.6,target,ahead),7110);
dispatchInput("select",transient,mixed(.6,target,ahead),7111);
dispatchInput("selectend",transient,mixed(.6,target,ahead),7112);
api.update(7120,mixed(.2,target,ahead));
api.update(7260,mixed(.2,target,ahead));
assert.equal(selections.length,8);assert.ok(Math.abs(selections.at(-1).x)<.001);
assert.equal(api.active,true,"later duplicate joint gesture never exits");

// Pending joint events must not act after their hand disappears or session blurs.
api.update(7600,mixed(.6,target,ahead));
api.update(7610,mixed(.2,target,ahead));
api.update(7700,mixed(null,target,ahead));
assert.equal(api.active,true,"lost tracking cancels pending joint exit");
api.update(7900,mixed(.6,target,ahead));
api.update(7910,mixed(.2,target,ahead));
session.visibilityState="hidden"; session.dispatchEvent(new Event("visibilitychange"));
session.visibilityState="visible"; api.update(8100,mixed(.2,target,ahead));
assert.equal(api.active,true,"visibility reset cancels pending joint exit");
await api.toggleXR();
console.log("PASS: transient/hand divergent rays in both input orders; no wrong exit, duplicate or controller takeover.");
