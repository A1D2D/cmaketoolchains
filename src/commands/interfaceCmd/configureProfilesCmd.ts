import * as vscode from 'vscode';
import { ExtensionValueContext } from '../../utilities/extensionContext';
import { openProfilePanel } from '../../webview/profilePanel';

export function registerConfigureProfilesCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.configureProfiles', async () => {
      openProfilePanel(extContext);
   });
   
   extContext.context.subscriptions.push(cmd);
}