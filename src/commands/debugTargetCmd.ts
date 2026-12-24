import * as vscode from 'vscode';
import { TARGET_TYPE } from '../utilities/enums';
import { queryLaunchConfigurations } from '../utilities/general';
import { isRunDebugConfig, RunDebugConfig } from '../utilities/extensionInterfaces';
import { debugTargetByName } from '../run_debug/debug/debug';
import { ExtensionValueContext } from '../utilities/extensionContext';

export function registerDebugTargetCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.debugTarget', () => {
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

      debugTargetByName(extContext, targetName, launchConfig);
   });
   
   extContext.context.subscriptions.push(cmd);
}