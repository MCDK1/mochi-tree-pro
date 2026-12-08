# MochiTree Pro（基于 xjsbx8/mochi-tree 的移动端与微信分享增强版）

本项目基于开源项目 **[xjsbx8/mochi-tree](https://github.com/xjsbx8/mochi-tree)**（MIT License，Copyright © 2026 MochiServe Studio）进行二次优化升级，完整保留原版 9 帧 360° 麻薯青蛙转台图集、三段式黑曜火漆开幕、流变软体交互与 12 座炉边派对体验，重点解决手机与微信环境下的加载与性能瓶颈。

## 主要增强
1. **零外链与双产物离线运行**：本地打包 `three@0.128.0`、`lz-string` 与轻量自研彩带粒子，移除原版 `cdnjs` / `jsdelivr` / `@mediapipe/hands` 外链依赖；支持部署分包版（`dist/`）与离线单文件（`dist-single/index.html`）。
2. **移动端 GPU 深度减负**：
   - 156 颗高定珠宝挂件由 312 个独立 Mesh 合并为 3 个 `InstancedMesh`（直降 309 Draw Calls）；
   - 手机端松针粒子与镜面反射分级减负（53,000 → 10,500 + 3,500），并支持「自动 / 极致 / 省电」画质档位与低帧率自动降档；
   - 手机端转台动态图集降载限频上传（最高 15fps + 脏检查），关闭常驻 `preserveDrawingBuffer`，轻量化移动端毛玻璃合成开销。
3. **手机与微信交互适配**：补齐 `safe-area-inset` 安全区、单行防遮挡顶栏、双行无裁切底栏（恢复手机端镜头切换）、竖屏自适应机位及**双指捏合缩放手势**。
4. **全状态短链与微信导出**：`lz-string` 压缩全场景状态与多条自定义贺卡进 `#s=...`（并把首条自定义贺卡融入开幕第二章聚光祝福）；明信片改为高清轻量 JPEG 并带微信长按保存引导；新增 6 秒 360° 环绕短视频录制（带兼容性探测与降级提示）。

## 本地开发与构建
```bash
npm install
npm run dev          # 本地开发
npm run build        # 构建线上分包（dist/）
npm run build:single # 构建零依赖单文件离线版（dist-single/index.html）
```
