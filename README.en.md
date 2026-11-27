# GameProject

Patch 2.2.1 fixes health checks for an untracked new project inside an existing Git workspace. Template 0.2.27 / workbench 1.8.11; indexed media still require an indexed catalog. See [patch and recovery](docs/releases/2.2.1.md).

<!-- release:2.2.0 -->
Updates the Godot workspace template to 0.2.27 and workbench to 1.8.10: demand classification and refresh, historical media recovery, Git media budgets, preview archiving and native render review guidance. The creator produces new project scaffolds; existing projects require selective review.
[Release and recovery](docs/releases/2.2.0.md)

[简体中文](README.md)

Create an owned Godot project with maintenance and resource atlases.

This repository is the independent publication authority for GameProject. Start with the [domain guide](README.md) and the [module contract](module.json). Follow the listed runtime prerequisites. User projects, facts, accounts and runtime stay in user-owned locations. AWS and meta are optional collaboration and governance integrations.

```text
python .module/module_manager.py verify
python .module/module_manager.py related
python .module/module_manager.py audit --target <workspace> --modules <related-id>
python .module/module_manager.py fetch --target <workspace> --modules <related-id> --apply
```

Review existing workflows, ownership and interfaces before retrieval. The manager reuses a matching verified module and preserves existing directories and edits. Fetching a peer does not run its services or complete a business integration. See [cooperation](docs/module-cooperation.md) for handoff and recovery.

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

The [AWS overview](https://github.com/ZhongTyler/AgentWorkSpace) presents the full module network. This module retains original third-party notices and the reviewed 1.30.0 source record. Independent module versioning starts at 2.0.0.

## 2.1.0 additions

The Godot maintenance template is 0.2.27, with an independent art workbench and replacement candidates. The HTML template 0.3.0 includes a locked source/build scaffold and fixed MIT project-state support, so it works without FromDemoToSpec. Create it using `node html-demo/create.mjs --project <new-project> --name <name> --apply`. Review existing project customizations before selectively upgrading.
