import * as vscode from 'vscode';
import { ExtensionValueContext } from "../../utilities/extensionContext";
import { openToolchainPanel } from '../../webview/toolchainPanel';

export function registerConfigureToolchainsCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.configureToolchains', async () => {
      openToolchainPanel(extContext);
   });
   
   extContext.context.subscriptions.push(cmd);
}