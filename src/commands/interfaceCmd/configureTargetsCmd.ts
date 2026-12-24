import * as vscode from 'vscode';
import { ExtensionValueContext } from "../../utilities/extensionContext";
import { openConfigureTargetsPanel } from '../../webview/configureTargets';

export function registerConfigureTargetsCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.configureTargets', async () => {
      openConfigureTargetsPanel(extContext);
   });
   
   extContext.context.subscriptions.push(cmd);
}