# 工作台脚本

- external-media.mjs核对外置历史媒体清单，并从本地档案按哈希恢复缺失文件。test-external-media.mjs覆盖恢复状态、当前版本保护、审阅键稳定、档案损坏、重复执行与已有修改保护。

- asset-atlas.mjs和asset-atlas-store.mjs负责本机服务、读取、并发校验与保存。
- install.mjs合并安装，export.mjs导出可分发模块。
- health-check.mjs聚合模块完整性、数据/媒体、用途和可选工程适配检查。
- audit-asset-atlas.mjs输出逐项梳理，archive-atlas-media.mjs管理媒体归档索引。
- check-assets.mjs和check-releases.mjs核对原始资源、四门、交付与可选安装协议。
- test-standalone.mjs覆盖独立安装/合并/重复/冲突/失败回收/导出，test-atlas-audit.mjs覆盖模型反例，test-asset-atlas.mjs覆盖headless浏览器交互。

浏览器测试传项目根、--evidence不存在的新目录及--browser浏览器程序路径。稳定验证先复用当前有效证据，输出目录拒绝重写。

## 目录

无下级目录。
## 媒体提交检查

[check-git-media.mjs](check-git-media.mjs)只读检查暂存区，或用--base核对未送达媒体对象；[test-git-media.mjs](test-git-media.mjs)验证过程图准入、精确哈希及体积预算。合同见[媒体提交与外置](../docs/git-media.md)。
