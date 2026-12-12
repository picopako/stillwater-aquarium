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
assert.equal(scene.getObjectByName("gaze-exit-reticle").visible, false);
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
