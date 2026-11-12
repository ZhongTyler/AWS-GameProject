import {isMain} from '../../assets/workbench/scripts/project.mjs';
import {runCLI} from '../../assets/workbench/scripts/archive-atlas-media.mjs';
// Compatibility entry. Implementation belongs to the workbench.
export * from '../../assets/workbench/scripts/archive-atlas-media.mjs';
if (isMain(import.meta.url)) await runCLI();
