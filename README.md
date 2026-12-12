# 静水鱼缸 · Stillwater Aquarium for PicoPako

[English](README.en.md) · [打开鱼缸](https://picopako.github.io/stillwater-aquarium/) · [原作](https://github.com/Candela683/stillwater-aquarium)

这是 [Candela683](https://github.com/Candela683) 的 Stillwater Aquarium 的 PICO Space Pro 适配。保留原作的鱼群、动植物、水面波动、造景和窗内视角，并提供同一场景的 WebXR 双目全空间模式。

![静水鱼缸桌面版实拍，均衡画质](docs/preview.webp)

[真机验收清单](PICO.md) · 预览取自桌面浏览器，不是头显画面。

## 怎么玩

- **窗口/桌面**：拖动旋转，滚轮或双指缩放；点鱼缸让鱼群散开并激起水波。「精细光学」可选用原作较重的光线追踪水面和玻璃。
- **PICO 全空间**：在支持 WebXR 的头显浏览器打开 HTTPS 页面，等鱼缸就绪后点击「进入全空间」并完成系统确认。视角由头显姿态实时驱动；用系统的指向选择（例如手柄或浏览器支持的捏合）轻点鱼缸。淡色准星只在指向可交互区域时出现，选择时在同一落点短暂扩散一圈。指向并点击鱼缸下方的退出铭牌，或持续注视约 1.4 秒，也可以通过头显系统菜单结束。
- 不支持沉浸式 WebXR 时仍可在窗口游览。启动和图形错误会显示提示。右上角可切换简体中文和英文。

全空间使用逐眼计算高光的轻量水面和磨砂玻璃材质、24 条可见鱼、较少的底砂实例及较低的植物更新频率。两眼共用一份模拟，每帧只更新一次，退出后恢复窗口画质。未声称已通过 PICO 真机测试，未测帧率，也未验证所有固件的捏合输入。

## 开发与部署

需要 Node.js 22.12 或更新版本。运行：

```bash
npm ci
npm test
npm run dev
npm run build
```

发布时，将本地构建的 `dist/` 放在 `gh-pages` 分支根目录，在 GitHub Pages 中选用该分支。

## 致谢与许可

感谢 [Candela683](https://github.com/Candela683) 开发[原作](https://github.com/Candela683/stillwater-aquarium)；本版从上游 `f2dcf01` 修改。代码采用 [MIT](LICENSE)，保留原作者版权。感谢 [Evan Wallace 的 WebGL Water](https://madebyevan.com/webgl-water/)（MIT）、[AeroPlankton 的 Neon Tetra Automated Swimming Rig](https://sketchfab.com/3d-models/neon-tetra-automated-swimming-rig-22cddb626d9f417e9baec7894e86cb73)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，鱼体归一化并调整动画、材质）、[Jenelle van Heerden / Poly Haven 的 Rock 07](https://polyhaven.com/a/rock_07)（[CC0](https://polyhaven.com/license)，简化几何并调整大小、色调）。详细归属见 [第三方许可](THIRD_PARTY_NOTICES.md)。
