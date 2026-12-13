# PICO 验收 / PICO verification

本版已通过 Node 单元测试、模拟 WebXR 生命周期测试，以及 Chromium/SwiftShader 在 `/stillwater-aquarium/` 子路径的生产构建启动测试。另在 Chromium 中用模拟 XR 会话驱动真实的左右眼 WebGL 视口，验证两眼均有独立画面并可退出。尚未戴机验收。下列步骤不是已通过的结果。

1. **入口**：在头显浏览器 HTTPS 打开 Pages，确认就绪提示、语言切换和窗口内旋转/点鱼。对照手机或电脑的无 XR 回退。拒绝沉浸许可时窗口仍可用。
2. **全空间**：面向前方点击入口；左右眼应看到同一鱼群和水波，不使用扁平屏幕。走动/俯身测试桌面边缘双眼连贯、近鱼立体与水面反光。核对指向环与触发后扩散的波纹是否在同一落点，离开鱼缸或失去追踪时应立即隐藏。先断开手柄，验证左右手捏合、追踪丢失和单次输入只激起一圈水波。若固件将系统确认作为独立输入送给 WebXR，再试手指方向与系统瞄准落点不一致：系统确认应命中自己的位置，不应误退出；最后再测手柄备用。
3. **恢复**：退出面板可以由系统选择或持续注视约 1.4 秒触发。离开面板或摘下头显应重置停留时间。系统退出、再次进入、拒绝许可都应保持窗口模式可用，并恢复原来的环绕视角及所选画质。
4. **性能**：分别记录首次加载、冷启动第一对双目帧和稳定观看；固定站位、刷新率与固件。对比水波和鱼群持续运行时的 P95 帧间隔、严重卡顿与实际刷新率，记录设备温度和重复轮次。不要用桌面无头烟测估算 PICO 帧率；部分动效已降频，但头部姿态不降频。

The build passed Node checks, a mocked WebXR lifecycle suite, and a Chromium/SwiftShader launch from the Pages subpath. For the new optics, a synthetic XR session exercised two real WebGL viewports in Chromium: both received visible, distinct output and the app returned to the window. Headset results are still pending. Verify join/permission denial, stereo depth and head motion, controller/pinch select, gaze dwell reset and exit, and returning to the original window camera and quality. Measure cold-load and steady-state frame pacing on real hardware before claiming performance.

## Gesture acceptance

- Open then pinch over the near glass, hold, release, and repeat. One pinch should make exactly one ripple, even if the browser also sends a native select. If tracking vanishes on a closed hand, reacquire and open before retrying.
- When the browser exposes system aim, check that its highlight and a confirming pinch use the same glass spot; otherwise use the hand ray. The controller is only a fallback without active hands. For hands-free exit, confirm aim hold, look-away cancellation and that occluded time is excluded. Do not call head direction or generic browser aim raw eye tracking.
- Input routing and gestures were exercised with mock XR frames; verify real pinch precision, system aim availability and motion comfort on a PICO before making a headset claim.

## 90 Hz 目标 / 90 Hz target

- PICO 路径在运行时明确列出 90 Hz 时才请求它，不支持或拒绝时仍正常进入。XR 缓冲由 0.80 降至 0.72：目标像素数少约 19%，实际尺寸由浏览器决定；只在支持时提示固定注视中心渲染（不是眼动追踪）。保留抗锯齿，不改窗口模式画质。水面法线改为片元导数，省去 XR 中每次水面更新的 CPU 网格法线重算；如近看出现明显三角面，请降低这个改动的优先级而非牺牲原作观感。
- URL 加 `?xrstats=1`，浏览器控制台运行 `stillwaterXRStats()`。每次沉浸进入重置；不可见/遮挡立即断开计时，退出保留本轮汇总。只统计每对双眼一次回调的本地间隔，不采集轨迹、不上传。
- 90 Hz 的整帧周期是约 11.11 ms，不是可全部分配给应用的 GPU 预算。真机验收按同一固件、站位和操作跑三轮各 60 秒，另记首次进场；目标平均回调接近 90、P95 ≤ 12 ms、记录 ≥50 ms 卡顿。同步用头显性能工具核对实际刷新、GPU 及掉帧，再锁定质量档，不把 API 批准 90 Hz 当作实际稳定 90 FPS。

Request 90 Hz only if the XR runtime advertises it. The 0.72 scale targets about 19% fewer stereo pixels than 0.80; actual viewport size is compositor-dependent. Fixed foveation is a hint and MSAA is kept. Water still moves at the same solver rate, but XR computes face normals on the GPU instead of rebuilding mesh normals on the CPU. Enable local cadence summaries with `?xrstats=1` and inspect `stillwaterXRStats()` after exit. The 11.11 ms period is the total 90 Hz frame budget; validate in three matched 60 s headset runs, reporting callback FPS, P95, stalls and compositor/thermal counters separately. No physical headset result is claimed.
