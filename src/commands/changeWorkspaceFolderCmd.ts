import * as vscode from 'vscode';
import { switchProjectFolder } from '../cmakeTools/generalUtilities';

export function registerChangeWorkspaceFolderCommand(context: vscode.ExtensionContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.changeWorkspaceFolder', async () => {
      switchProjectFolder(context);
   });
   context.subscriptions.push(cmd);
}