const copy = {
  en: {
    title: "Stillwater Aquarium", lang: "中文", langLabel: "切换到中文",
    canvas: "Aquascape with schooling fish", credit: "Credits & licences",
    ready: "PICO-ready view", readyHelp: "Drag to orbit · scroll or pinch to zoom · tap the tank to scatter fish",
    loading: "Preparing the aquarium…", failure: "The aquarium could not start. WebGL 2 is required; check the browser and retry.",
    interrupted: "Graphics were interrupted. Reload to resume.",
    retry: "Retry", high: "Detailed optics", low: "Balanced optics", waitQuality: "Preparing optics…",
    failQuality: "Detailed optics unavailable. Balanced view is still running.",
    enter: "Enter Full Space", exit: "Exit Full Space", noXR: "Full Space unavailable",
    compatible: "Full Space available", secure: "Full Space needs HTTPS or localhost. The window view remains available.",
    unsupported: "This browser does not support immersive WebXR. The window view remains available.",
    pending: "Confirm the session in your headset…", xrFailed: "Could not start Full Space. The window view remains available.",
    inXR: "Aim and pinch to ripple the glass. To leave, pinch at the plaque or hold your aim on it. A controller works when hands are not tracked.", dwell: "Pinch or hold aim",
  },
  "zh-Hans": {
    title: "静水鱼缸", lang: "English", langLabel: "Switch to English",
    canvas: "有游鱼和水草的造景鱼缸", credit: "作者与许可证",
    ready: "已就绪", readyHelp: "拖动旋转 · 滚轮或双指缩放 · 轻点鱼缸惊动鱼群",
    loading: "正在准备鱼缸…", failure: "鱼缸启动失败。请确认浏览器支持 WebGL 2，再重试。",
    interrupted: "图形渲染已中断。刷新页面可恢复。",
    retry: "重试", high: "精细光学", low: "均衡画质", waitQuality: "正在准备精细光学…",
    failQuality: "无法切换精细光学，均衡画质仍可使用。",
    enter: "进入全空间", exit: "退出全空间", noXR: "全空间不可用",
    compatible: "可以进入全空间", secure: "全空间需要 HTTPS 或 localhost，仍可在窗口内游览。",
    unsupported: "当前浏览器不支持沉浸式 WebXR，仍可在窗口内游览。",
    pending: "请在头显内确认会话…", xrFailed: "无法进入全空间，仍可在窗口内游览。",
    inXR: "瞄准玻璃后捏合可激起涟漪。对准铭牌捏合或保持瞄准即可退出；无手势追踪时可用手柄。", dwell: "捏合或保持瞄准",
  },
};
const el = (id) => document.getElementById(id);
let lang;
try { lang = localStorage.getItem("stillwater-language"); } catch { /* restricted storage */ }
if (!copy[lang]) lang = (navigator.languages || [navigator.language]).find(l => /^(zh|en)(-|$)/i.test(l || ""))?.toLowerCase().startsWith("zh") ? "zh-Hans" : "en";
let state = "loading", phase = "loading", quality = "balanced", xr = "checking";
let tank;
const localized = (key) => copy[lang][key];
function update() {
  document.documentElement.lang = lang;
  document.documentElement.dataset.boot = phase === "loading" ? "pending" : phase;
  document.title = localized("title") + " · PicoPako";
  el("title").textContent = localized("title");
  el("tank").setAttribute("aria-label", localized("canvas"));
  el("help").textContent = localized("readyHelp");
  el("status").textContent = localized(state);
  el("loading-text").textContent = localized(state);
  el("loading").hidden = phase === "ready";
  el("retry").hidden = phase !== "error";
  el("retry").textContent = localized("retry");
  el("credit").textContent = localized("credit");
  el("language").textContent = localized("lang");
  el("language").setAttribute("aria-label", localized("langLabel"));
  el("quality").textContent = localized(quality === "preparing" ? "waitQuality" : quality === "detailed" ? "low" : "high");
  el("quality").disabled = phase !== "ready" || quality === "preparing" || xr === "active" || xr === "pending";
  el("immersive").textContent = localized(xr === "active" ? "exit" : xr === "unavailable" ? "noXR" : "enter");
  el("immersive").disabled = phase !== "ready" || !["available", "active"].includes(xr) || quality === "preparing";
}
el("retry").addEventListener("click", () => location.reload());
el("language").addEventListener("click", () => {
  lang = lang === "en" ? "zh-Hans" : "en";
  try { localStorage.setItem("stillwater-language", lang); } catch { /* optional preference */ }
  update();
  tank?.redrawPanel();
});
el("quality").addEventListener("click", () => tank?.toggleDetailed());
el("immersive").addEventListener("click", () => tank?.toggleXR());
el("tank").addEventListener("webglcontextlost", () => {
  phase = "error"; state = "interrupted"; update();
});
update();
const messages = {
  localized,
  quality(value) { quality = value; update(); },
  xr(value) { xr = value; update(); },
  status(value) { state = value; update(); },
};
try {
  // A paint opportunity for the loading UI before scene construction.
  await new Promise(resolve => setTimeout(resolve, 0));
  const { startAquarium } = await import("./aquascape.js");
  tank = await startAquarium(messages);
  state = "ready"; phase = "ready"; update();
  clearTimeout(window.stillwaterBootTimer);
  tank.probeXR();
} catch (error) {
  console.error("[Stillwater] startup failed", error);
  phase = "error"; state = "failure"; update();
}
