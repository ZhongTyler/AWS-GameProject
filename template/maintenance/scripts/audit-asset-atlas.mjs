import {isMain} from '../../assets/workbench/scripts/project.mjs';
import {runCLI} from '../../assets/workbench/scripts/audit-asset-atlas.mjs';
// Compatibility entry. Implementation belongs to the workbench.
export * from '../../assets/workbench/scripts/audit-asset-atlas.mjs';
if (isMain(import.meta.url)) await runCLI();
