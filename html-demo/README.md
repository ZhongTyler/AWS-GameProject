# HTML Demo 轻量项目模板

版本 0.4.0。面向 Brainstorm → F2S → 可独立启动 HTML → 试玩与有界优化的小项目。维护与交付做法提取自现有 [Godot 模板](../template/maintenance/README.md)，设计、决定、验证和状态合同复用 [F2S 项目工具](https://github.com/ZhongTyler/AWS-FromDemoToSpec/blob/v2.1.0/docs/project-tools.md)。本版补齐实际工程骨架、依赖锁定、构建、版本选择及产物校验。

本模板对应工作区[三档规范](../docs/project-sizes.md)的中型多文件 HTML 项目。小型单文件 Demo 进入 F2S Demo，正式 Godot 工程进入大型模板。

## 项目结构

```text
项目目录/
  AGENTS.md / .gitattributes / .gitignore
  project-entry.md
  design-baseline.md
  decisions-and-issues.md
  verification-and-delivery.md
  project-state.json
  package.json / package-lock.json / vite.config.mjs
  src/          index.html / main.mjs / config.mjs / style.css
  assets/       runtime/ 构建资源，原件与说明按需分存说明
  references/   旧材料及本轮采用去向
  archive/      退役内容、归档索引与恢复说明
  tests/        管线合同及后续玩法回归
  scripts/      build.mjs
  builds/       README.md，后续 candidates/<id>/ 和 current.json
  maintenance/
    README.md / project-config.json / health.mjs / build-support.mjs
    vendor/prototype-project.mjs
```

新目录默认二十八个文件。项目入口合并目标、当前版本、停点、下一步和恢复方法。源码、素材、参考材料、运行产物和维护各有位置。已有 AGENTS.md、.gitattributes、.gitignore 保留并报告，其他管理或源码目标冲突会拒绝覆盖，由负责者比较合并本轮采用内容。

默认是原生 JavaScript 模块的浏览器启动壳，玩法和引擎按本轮设计选择。初始画面只展示项目标题与开发准备状态，游戏规则、完整一局及真人验收仍由 F2S 制作形成。

设计、决定和验证可合并，通过 `maintenance/project-config.json` 的 `documents` 将 entry、design、decisions、verification、maintenance 映射到实际文件。同步 Markdown 引用后可移除旧占位文件，健康检查按角色去重读取。已有项目未配置时沿旧路径检查。

## 初始化、开发与构建

需要 Node.js 20.19 或 22.12 及其后续受支持版本。从工作区根执行初始化。

```powershell
node html-demo/create.mjs --project <new-project> --name MyDemo
node html-demo/create.mjs --project <new-project> --name MyDemo --apply
```

默认预览，`--apply` 才写入。旧 MD、HTML 与已有内容按原身份保全。已具备管理文件的项目先比较合并所需能力，初始化中断按维护入口核对部分产物。

在生成的项目目录执行。

```powershell
npm ci --ignore-scripts
npm run dev
npm run build
npm run verify -- --id <构建ID>
npm run select -- --id <构建ID>
npm run check
npm test
npm run test:build
```

Vite 固定 7.3.8，vite-plugin-singlefile 固定 2.3.4，解析后的依赖与完整性由 package-lock.json 锁定。生成的项目副本可自行安装、开发、构建和检查，F2S 状态检查器也以固定哈希复制进项目。[Vite 构建文档](https://vite.dev/guide/build)、[singlefile 官方说明](https://github.com/richardtallent/vite-plugin-singlefile)

## 构建与交付合同

- 开发入口为 `src/index.html`，本机开发服务通过 `npm run dev` 启动，默认只监听本机。
- 构建默认以来源摘要作为 ID，也可显式 `npm run build -- --id v0.1.0`。源码、素材、构建配置、工具脚本和锁文件进入来源清单，实际打包依赖超出声明时失败。
- 成功版本在 `builds/candidates/<id>/` 包含独立 `game.html` 和 `build.json`。收据绑定输入、工具版本、最终字节与 SHA-256。同 ID 的不同来源或不同输出被拒绝，重复一致构建可复用。
- 构建固定 production 模式，默认关闭隐式环境文件与变量注入。运行配置进入明确的源码／数据输入，调整策略时同步验证。
- 构建以锁串行，临时目录完成后才成为候选。构建期间来源变化会失败，失败现场保留在本机目录，原当前入口保全。
- 当前候选经验证后显式选择，指针原子替换。选择旧版本先恢复相应来源并验证。构建、选定版本、F2S 认可与交付阶段各自按实际结果记录。
- 默认 Git 属性保全源码、素材、证据与构建的实际字节。已有属性文件由负责者审阅合并，版本记录与输入清单可据此恢复。
- 构建工具许可与显式登记的素材／运行库声明封入 HTML，收据绑定其内容哈希。可见署名和其他来源条件由游戏实际实现与验收核对，登记入口见 assets/README.md。
- 交付从最终 HTML、独立于源码目录实际运行，验证离线请求、首次操作、完整一局、结束／重开、关键异常、视口、音频及必要持久化；静态检查与默认管线测试各按其范围解释。

构建器依赖经 JS import、CSS url 或明确内联消费素材，public 目录关闭。需要 Worker、独立 WASM、动态网络资源或其他引擎构建时，先验证相应适配与单 HTML 目标的兼容性，实际声明能力和运行条件。

## 归档

项目内 `archive/README.md` 为归档索引，批次按 `archive/YYYY-MM-DD-主题/` 存放，记录原路径、原因、版本、替代入口及恢复步骤。当前证据引用先保全，候选构建保持原位置，由索引链接。归档、恢复与清理流程见 [归档入口模板](template/project/archive/README.md)，健康检查核对索引及其直接本地链接。

## 维护与维护自身

[项目维护流程](template/maintenance.md)覆盖开工接手、设计与功能改动、删除归档、素材与依赖、试玩反馈、交付、回退和模板升级。固定检查器、状态证据、链接、源码语法、当前候选及来源一致性由本地健康检查处理。新增源码、构建、版本、资源、测试和归档均列出对应维护动作，变更后按影响同步配置、记录与验证。

[维护流程自身的维护](template/maintenance.md#维护流程自身的维护)覆盖触发、源 owner、反例验证、版本与项目采用同步、真实效果及保留／简化／回退。本节同样用于其自身改动，回看与真实任务和里程碑合并。

模板维护源在本目录，F2S 正文与状态合同由 F2S 拥有，工具接口回 Tools。生成结构、维护合同或检查行为变化时更新版本、反例和受影响入口。项目升级比较本地适配并保留恢复点，旧项目按实际采用版本记录。

## 验证范围

本轮查漏补齐了以下内容。

| 原缺口 | 当前承载 |
|---|---|
| 项目代码与目录职责 | src、assets、references、tests、scripts、builds |
| 可重复安装与构建 | 固定依赖、锁文件、本机开发入口、单 HTML 构建 |
| 产物身份与恢复 | 来源清单、不可变候选、当前指针、失败现场、版本恢复 |
| 实际工程回归 | 源码漂移、构建失败、未登记输入、篡改、并发及离线浏览器验证 |
| 资源与许可随交付保留 | 素材登记、工具许可内嵌、项目声明入口 |

玩法测试、存档迁移、随机种子、音频启用与设备适配随具体设计落实，交付验收沿 F2S 的真实运行证据。首个游戏开工时据此完成第一次项目消费回看。

```powershell
node --test html-demo/tests/template.contract.mjs
```

合同覆盖初始化保护、并发／中断、独立项目、状态与来源漂移及构建相关负例。项目内 `npm run test:build` 另提供可重复的实际构建正反例。构建与浏览器实跑证据见 [validation.json](validation.json)。本模板随 GameProject 2.1.0 独立发布，首个真实游戏及长期维护效果随实际消费验证。

## 可选的固定种子回归

生成项目后按 balance/README.md 接入 tests/seeded-runner.mjs。失败时保留种子、步骤和输入轨迹。未接入游戏逻辑时不能据此判断平衡或试玩体验。
