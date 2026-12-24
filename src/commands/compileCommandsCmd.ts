import * as vscode from 'vscode';
import { CompileCommandsManager } from '../cmakeTools/compileCommands';
import { ExtensionValueContext } from '../utilities/extensionContext';


export function registerCompileCommandsCommand(extContext: ExtensionValueContext) {
   const manager = new CompileCommandsManager(extContext.context);

   const showStatusCommand = vscode.commands.registerCommand('cmaketoolchains.showCompileCommandStatus', () => {
      const status = manager.getConfigurationStatus();
      const statusText = status.map(s =>
         `${s.extension}: ${s.available ? '✓' : '✗'} available, ${s.configured ? '✓' : '✗'} configured`
      ).join('\n');

      vscode.window.showInformationMessage('Compile Commands Configuration Status', {
         modal: true,
         detail: statusText
      });
      extContext.console.log('info', statusText);
   });

   extContext.context.subscriptions.push(showStatusCommand);
}