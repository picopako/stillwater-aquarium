// Palm-normalized, hysteretic pinch. A restored hand must first open.
export function classifyPinch(previous, ratio) {
  if (!Number.isFinite(ratio)) return { state: "unknown", fire: false };
  if (ratio >= .42) return { state: "open", fire: false };
  if (ratio <= .25 && previous === "open") return { state: "closed", fire: true };
  if (ratio <= .25) return { state: "closed", fire: false };
  return { state: previous, fire: false };
}
export function pinchRatio(frame, source, referenceSpace) {
  if (!source.hand || typeof frame.getJointPose !== "function") return null;
  const joint = (name) => {
    const space = source.hand.get(name);
    return space ? frame.getJointPose(space, referenceSpace)?.transform.position : null;
  };
  const thumb = joint("thumb-tip"), index = joint("index-finger-tip");
  const wrist = joint("wrist"), middle = joint("middle-finger-metacarpal");
  if (!thumb || !index || !wrist || !middle) return null;
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const palm = distance(wrist,middle);
  return palm > .015 ? distance(thumb,index)/palm : null;
}
