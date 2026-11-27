# 美术资源工作台

[媒体提交与外置](docs/git-media.md)规定过程图片、当前审阅图、体积预算与历史恢复。提交前运行 `node assets/workbench/scripts/check-git-media.mjs .`，推送前追加 `--base <已核实远端提交>` 检查完整待送达区间。

本模块可独立加入已有项目，也是项目模板的一部分。需要Node.js 20或更新版本和浏览器。界面、数据合同、审计、媒体归档、健康检查、安装和测试均在本目录维护。

## 独立安装

先运行导出命令得到独立分发目录，可复制或压缩后交给其他用户。导出内容由module.json限定，包含实现、合同、测试及空数据种子。

```powershell
node assets/workbench/scripts/export.mjs E:/Exports/art-asset-workbench
```

在导出目录中运行下列命令，将模块合并到一个已存在的项目目录。

```powershell
node scripts/install.mjs E:/MyGame --id my-game --name 我的游戏
```

目标模块位于assets/workbench，项目资源默认位于assets。可通过--assets Art/Resources指定独立数据目录，--engine Engine启用工程资产/安装适配。已有资源清单和文件保留，冲突模块文件拒绝覆盖，相同版本可重复安装。

项目根目录运行以下命令。Windows可直接打开assets/workbench/open.cmd。

```powershell
node assets/workbench/scripts/asset-atlas.mjs .
node assets/workbench/scripts/health-check.mjs .
node assets/workbench/scripts/audit-asset-atlas.mjs . --output atlas-audit.json
node assets/workbench/scripts/archive-atlas-media.mjs .
```

媒体归档默认只读，显式--archive才写入索引。项目自己的catalog、版本、门、审阅和采用保持原归属。独立安装不会创建游戏工程或宿主维护框架。

## 制作人反馈处理

Agent收到审阅结果后，按[持续推进规则](docs/maintenance.md#制作人意见后的持续推进)读取全部备注并推进制作、自审和返审，包括采用项的追加要求。登记或提交属于中间进展，直至本轮交付项待制作人审阅，或遇到需要制作人回答的实际问题。

## 配置与维护

project.json既可保存独立项目身份、assets.directory及可选engine，也可用host_config显式连接项目配置。access_roots可增加供本机预览的项目子目录。工程安装适配未启用时，健康结果明确列出未执行的工程安装范围。

模块自身增删改先读docs/maintenance.md和docs/module.md。项目健康检查调用checkWorkbench，旧宿主脚本保持薄兼容入口。Node测试使用headless浏览器，截图目录已存在即拒绝复写。更新模块文件须重新核对module.json，已有用户修改需先比较后迁移。

## 目录

- [scripts/](scripts/README.md)提供启动、存储、安装、检查和测试。
- [docs/](docs/README.md)拥有工作台功能、审计和维护合同。
- [defaults/](defaults/README.md)提供首次安装的数据种子，已有项目数据保留。

- [adapters/](adapters/README.md)隔离可选项目/引擎核对。

模块代码沿项目模板现有MIT许可，见LICENSE。项目素材、来源和采用记录按各自许可与证据维护。
