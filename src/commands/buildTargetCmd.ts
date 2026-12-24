import * as vscode from 'vscode';
import { buildTargetByName, runCMakeBuild } from '../buildTargets/build';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { isRunDebugConfig, RunDebugConfig } from '../utilities/extensionInterfaces';
import { TARGET_TYPE } from '../utilities/enums';
import { queryLaunchConfigurations } from '../utilities/general';

export function registerBuildTargetCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.buildTarget', async () => {
      extContext.loadSelected();
      let targetName: string | null = null;
      let launchConfig: RunDebugConfig | null = null;
      if(extContext.selected.type === TARGET_TYPE.launchConfig) {
         const launchConfigurations = queryLaunchConfigurations(extContext).filter(isRunDebugConfig);
         launchConfig = launchConfigurations.find(cfg => cfg.name === extContext.selected.target) ?? null;
         targetName = launchConfig?.target ?? null;
      } else {
         targetName = extContext.selected.target;
      }
      if(!targetName) {
         vscode.window.showErrorMessage("There is no selected target.");
         extContext.console.log('error', "There is no selected target.");
         return;
      }

      buildTargetByName(extContext, targetName, launchConfig);
   });
   
   extContext.context.subscriptions.push(cmd);
}