# GameProject · Godot 项目工作区模板

修复版 2.2.1：新项目位于已有 Git 工作区且尚无暂存媒体时，健康检查不再误报缺少目录快照。模板 0.2.27 / 工作台 1.8.11；有暂存媒体仍要求目录快照。[修复与恢复](docs/releases/2.2.1.md)。

<!-- release:2.2.0 -->
Godot 工作区模板更新至 0.2.27，内置工作台 1.8.10。补齐需求分类和外部修改刷新、历史媒体恢复、Git 媒体体积检查、开发预览归档及实际引擎画面审阅约定。创建器仍只生成新项目骨架，已有项目按需对照适配。
[Release and recovery](docs/releases/2.2.0.md)


[English](README.en.md)

## 从本仓创建项目工作区

在本仓目录使用 Python 3.10+，先预览，再创建包外的新项目目录。

```text
python scripts/create-project.py --target ../my-game --name "My Game" --id my-game
python scripts/create-project.py --target ../my-game --name "My Game" --id my-game --apply
```

产物包含项目维护配置、领域规则与资源图册。后续在指定引擎目录建立真实 Godot 工程，并按实际任务验证。已有项目先审阅差异和数据归属。

## 独立使用与相关模块

本仓是 GameProject 的独立发布内容。按下方业务入口开始，实际环境要求见模块文档与 [module.json](module.json)。AWS 与 meta 可以按需要提供跨模块协作和宿主治理，当前用户授权与已有宿主规则保持权威。

模块相关能力、数据交接和安装审阅见 [协作说明](docs/module-cooperation.md)。只读取本次任务需要的入口，用户项目、账号、资料和工具运行环境按各业务文档放在包外。

```text
python .module/module_manager.py verify
python .module/module_manager.py related
python .module/module_manager.py audit --target <workspace> --modules <related-id>
python .module/module_manager.py fetch --target <workspace> --modules <related-id> --apply
```

先审阅已有同类模块、输入输出和数据归属，再按实际需要执行获取。已有同版本模块通过身份与库存核对后复用，具体业务接线沿协作说明决定。

<!-- module-panorama:start -->
```mermaid
flowchart LR
    brainstorm["Brainstorm"]
    fromdemotospec["FromDemoToSpec"]
    game_analysis_decision["GameAnalysisDecision"]
    game_presentation["GamePresentation"]
    game_project["GameProject"]
    knowledge["Knowledge"]
    meta["Meta"]
    prototype_assets["PrototypeAssets"]
    research["Research"]
    skills["Skills"]
    tools["Tools"]
    game_project -.-> brainstorm
    game_project -.-> fromdemotospec
    game_project -.-> game_analysis_decision
    game_project -.-> game_presentation
    game_project -.-> knowledge
    game_project -.-> meta
    game_project -.-> prototype_assets
    game_project -.-> research
    game_project -.-> skills
    game_project -.-> tools
```

虚线表示可选协作。具体用途与接口见 module.json 和协作说明。 / Dashed edges indicate optional cooperation. See module.json and the cooperation guide.
<!-- module-panorama:end -->

给正式游戏开发建立一个可维护的项目工作区：项目事实、产品与工程文档、既有决定、资源和构建各有入口，健康检查帮助发现断链、状态漂移与接收遗漏。当前提供 Godot 模板 0.2.27；这是工作区骨架，不含可玩游戏、场景或预装系统，Godot 工程由使用者选定版本后另行创建。

## 安装与新建项目

需要 Python 3.10+ 运行创建器、Node.js 22+ 运行维护检查。真正创建、构建和运行引擎时才需要项目选定的 Godot 4。meta、FromDemoToSpec、GamePresentation、Knowledge 和其他 package 都不是必装依赖。

在 AgentWorkSpace 发布仓先运行 `python scripts/workspace.py audit --target <workspace-path> --needs game-project`，审阅已有同类项目模板与流程；用 `init --mode compatible --packages game-project` 预览，加 `--apply` 安装到 modules/game-project。已有 AWS 安装用 `add --packages game-project`。

在目标工作区运行：

```text
python modules/game-project/scripts/create-project.py --target ./projects/my-game --name "My Game" --id my-game
python modules/game-project/scripts/create-project.py --target ./projects/my-game --name "My Game" --id my-game --apply
node projects/my-game/maintenance/scripts/health-check.mjs projects/my-game
```

可用 `--engine-directory Engine` 改默认 Game 目录。创建器核对模板清单和哈希，替换项目身份、更新工程目录与路由；预览不写入，现有目录、链接路径、模板包内与受管 modules/state 路径拒绝创建。发生部分写入失败时只恢复本次已写且字节未变的文件，其他写入者内容保留。报告成功后再按项目维护入口配置真实用途。

创建后 engine.state 仍为 not_initialized，Godot 版本与目标平台未定，资产和旧决定接收表为空，不生成 demo、启动器、Git 远端或周期任务。空决定接收警告说明尚无来源登记，不表示已经接收完毕。生成的项目不依赖模板包运行，移走或回滚模板包后仍可检查和维护副本。

## 已有项目与可选协作

已有项目不使用新建器覆盖。Agent 先核对项目现有维护方式、目录与引擎位置、决定来源、资源和交付流程；可以复用同等能力、选择性吸收模板，或保留原结构。实际改变范围、映射与回退点确定后才执行，不只按文件名判断兼容。

| 可选支持 | 怎样使用 | 缺少时 |
|---|---|---|
| FromDemoToSpec / Brainstorm | 整体保留已有原型及证据，再逐项接收已有决定；迁入 demo 与确定里程碑是另行审阅的项目动作 | 从真实需求与其他决定来源初始化，不制造原型或历史 |
| GamePresentation / PrototypeAssets | 在用户项目中定位资源合同，审核用途、来源、许可、工作版与引擎交付 | 可用已审阅的本地流程、手工或生成来源；合同缺失不冒称资源发布通过 |
| Knowledge / GameAnalysisDecision / Research | 针对实际判断缺口取得材料或分析，结果回到所属项目 | 使用项目事实和可用方法，明确相关证据限制 |
| Skills / Tools / meta 或现有框架 | 按需要使用方法、配置过的工具及宿主协作规则 | 不自动安装、启用、连接或替换宿主权威 |

既有项目或原型中的事实和决定由原文及当前领域文档拥有。模板不替项目做产品决定，不能把暂未实现的内容当作尚未决定，也不能把历史试玩认可移到新版本。

## 模板里有什么

| 目录 | 作用 |
|---|---|
| template/maintenance | 任务路由、状态、决定接收、资源、交付与升级；只读维护检查 |
| template/docs | 产品、工程、验证、交付与决定；草案、权威与历史分开 |
| template/assets | 空清单、规格、来源、工作版与交付版 |
| template/builds | Windows 构建分区与布局检查；尚无构建或启动器，不据此推定目标平台 |
| template/Game | 默认引擎位置说明；没有 project.godot |

模板入口见 [项目说明](template/README.md)、[维护入口](template/maintenance/README.md)、[初始化与原型接收](template/maintenance/workflows/initialization.md)及[工程指导](template/docs/engineering/godot-practices.md)。创建器只复制 [封存清单](template-inventory.json) 中的文件；新增通用内容先审阅，再更新来源清单和发行库存。

## 验证、升级与许可

```text
python -B -m unittest discover -s tests -v
node --test template/maintenance/scripts/test-build-layout.mjs template/maintenance/scripts/test-decision-reception.mjs
node template/maintenance/scripts/health-check.mjs template
```

AWS 升级更新模板库，回滚恢复安装器拥有的库文件；包外项目与其定制不被接管。已创建项目按 [选择性升级](template/maintenance/workflows/upgrade.md) 比较源/目标模板版本、实际 diff、项目定制与恢复点，选择必要变化后验证，不能直接重拷覆盖 SSOT。外部引擎、资源流程和工具配置另行管理。

本次 Windows 工程检查覆盖空模板结构、创建边界、决定接收、构建布局与安装恢复，不证明游戏可玩、跨项目收益、资源效果或其他系统已经验收。模板仅引用 Godot 官方说明，不附带 Godot 引擎或第三方游戏源码。作者原创代码与文档采用 [MIT](LICENSE)；未来导入素材和引擎的许可按各自来源保留。

模板0.2.21增加固定项目资源图册、分组和连续审阅、概览刷新、媒体归档、素材登记与语义审计。复制后通过项目自身maintenance入口运行；已有项目先审阅差异并选择性升级维护层，保留原catalog、审阅和素材数据。

## HTML 项目与独立资源工作台

[HTML Demo](html-demo/README.md) 0.3.0 提供锁定的源码与构建骨架，创建命令为 `node html-demo/create.mjs --project <new-project> --name <name> --apply`。项目规模选择见 [适用范围](docs/project-sizes.md)。Godot 模板 0.2.27 包含可独立使用的资源工作台、候选替换预览和连续审阅。已有项目按原选择性升级合同接收，项目数据和人工认可由宿主拥有。
