import * as vscode from 'vscode';
import { isRunDebugConfig } from '../../utilities/extensionInterfaces';
import { debugTargetByName } from './debug';
import { ExtensionValueContext } from '../../utilities/extensionContext';

export function registerDebugConfigurationProvider(extContext: ExtensionValueContext) {
   const provider: vscode.DebugConfigurationProvider = {

      resolveDebugConfiguration(folder, config) {
         if (config.request !== 'launch') {return config;}
         return config;
      },

      async resolveDebugConfigurationWithSubstitutedVariables(folder, config, token) {
         if(!isRunDebugConfig(config)) {
            vscode.window.showErrorMessage('Invalid launch configuration');
            extContext.console.log('error', 'Invalid launch configuration');
            return undefined;
         }
         debugTargetByName(extContext, config.target, config);
         return undefined;
      }
   };

   extContext.context.subscriptions.push(
      vscode.debug.registerDebugConfigurationProvider(
         'cmake-toolchains',
         provider
      )
   );
}