# FleetSignals HRI

从一台停住的仓储机器人，到 144 台车共享的求助队列。两个独立的离线行为实验共用同一批仿真背景、匿名场次号和配对分析工具。

**直接打开 [index.html](index.html)** 拖动时间滑块，比较动态翻片和固定灯位，切换完整、两半、只见中段或挡住中段。无需服务器、网络或登录。正式参与者请绕过预览，直接打开对应实验。

| 本机入口 | 参与者要做什么 | 设计 |
| --- | --- | --- |
| [实验 1](web/test.html) | 看一秒无声三维片段，分辨小车状态 | 4 练习 + 48 正式，2 表达 × 2 屏幕 × 3 视野 × 4 状态 |
| [实验 2](web/fleet.html) | 在 3 台求助车中选首单，可拒绝 AI 建议 | 2 练习 + 24 正式，纯文本与叠加地图各 12 题 |

[主持与分析手册](PROTOCOL.md) · [核验快照](verification.json) · [资产索引](assets/index.json) · [许可及参考文献](ATTRIBUTION.md)

**灯效版本**　assets/ 中的 .blend、.glb、.mp4 均为原始旧灯效资产。体验新版零重合灯码，请下载仓库后直接打开根目录的 [index.html](index.html)。

## 可复核的增量

- 灯带搜索 10,368 个受约束候选。每帧 24 段亮 6 段。原版仅见中段的两对重合已消除。新编码在 17 个连续八段窗口下均能区分四态的离散图案。数字差异无法证明人眼能辨认。
- 逐项重算 480 个留出事件的 1,440 种首单结果，保留每个候选的等待和代价。选题用种子 181216，题目按地图、预演胜负和平局、成本差距配对。地图箭头来自第 18 拍的真实仿真依赖边。
- 完整测试只用脚本和合成被试，**real_participants = 0**。未验证实体机器人、真人理解或行为效应。示例视频和三维文件保存初版设计，最新灯码由网页运行。

## 复现

已验证环境为 Python 3.14、Node.js 24、Playwright 1.64.1 与 Edge。页面运行不依赖开发工具。分析只用 Python，依赖版本见 [requirements.txt](requirements.txt)。全套核验还要让 Node 能解析 playwright 并有本地 Chromium 或 Edge，可设 BROWSER_PATH 指定可执行文件。依赖需预装。全流程从仓库根运行，读取本仓数据，不会访问上游。

~~~powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
# 本机若使用项目内的临时依赖
if (Test-Path output/deps) { $env:PYTHONPATH = (Resolve-Path output/deps).Path }
$localPW = Join-Path $HOME '.codex/playwright-runtime/node_modules'
if (Test-Path (Join-Path $localPW 'playwright')) { $env:NODE_PATH = $localPW }
python -B scripts/check.py
~~~

核验将新结果放进 output/verification.json，保留根目录审核快照。真实时钟帧数与本机浏览器版本会变化。以下命令便于单项排查。

~~~powershell
python -B scripts/optimize.py       # 重建 web/code.js
node scripts/verify.cjs
node scripts/bank.cjs               # 重建 web/bank.js
node scripts/plan.cjs --write       # 重建 data/scoring.json
python -B -m pytest -q
python -B -O -m pytest -q
node scripts/browser.cjs
python -B scripts/synthetic.py --n 36
python -B scripts/analyze.py output/synthetic-36
python -B scripts/power.py --shift 0.5 --p10 0.25 --p01 0.05
~~~

pytest 在优化模式下会提示 Python 原生断言被禁用。检查使用显式异常，测试覆盖两种模式。浏览器核验有真实时钟练习和加速的全程测试，加速抽帧会刻意产生质量标记。输出目录、CSV、临时环境和实验结果默认不入 Git。

[Moving AI Lab](https://movingai.com/benchmarks/mapf.html) 地图与任务来自 ODC-By 1.0 数据。引用 Stern 等（SoCS 2019）。三维渲染包含 Three.js 0.187.0（MIT）。[Blender](assets/FOLD18.blend) · [GLB](assets/FOLD18.glb) · [30 秒原版短片](assets/FOLD18.mp4)。第三方许可见署名页。项目原创代码和模型尚未指定对外授权条款。
