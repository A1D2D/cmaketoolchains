import * as vscode from 'vscode';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { isRunDebugConfig, RunDebugConfig } from '../utilities/extensionInterfaces';
import { TARGET_TYPE } from '../utilities/enums';
import { queryLaunchConfigurations } from '../utilities/general';
import { runTargetByName } from '../run_debug/run/run';

export function registerRunTargetCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.runTarget', async () => {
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

      runTargetByName(extContext, targetName, launchConfig);
   });
   
   extContext.context.subscriptions.push(cmd);
}