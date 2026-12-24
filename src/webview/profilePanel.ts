import * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import type { ExtensionValueContext } from '../utilities/extensionContext';
import { toolchainsChanged } from './toolchainPanel';
import { Profile } from '../utilities/extensionInterfaces';

let panel: vscode.WebviewPanel | undefined;

export async function openProfilePanel(extContext: ExtensionValueContext) {
   if (panel) {
      panel.reveal();
      return;
   }

   const media = vscode.Uri.joinPath(extContext.context.extensionUri, 'media');
   const current = vscode.window.createWebviewPanel(
      'cmaketoolchains.profiles',
      'Profiles',
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] },
   );
   panel = current;

   let unsaved: Profile[] | undefined;

   const save = async (list: Profile[]) => {
      try {
         extContext.profiles = list;
         await extContext.saveProfiles();
         return true;
      } catch (e) {
         vscode.window.showErrorMessage(`Could not save profiles: ${e}`);
         extContext.console.log('error', `Could not save profiles: ${e}`);
         return false;
      }
   };

   const subscription = toolchainsChanged.event((toolchains) => {
      current.webview.postMessage({ type: 'toolchains', toolchains });
   });

   current.webview.onDidReceiveMessage(async (msg) => {
      try {
         switch (msg.type) {
            case 'load':
               unsaved = undefined;
               extContext.loadToolchains();
               extContext.loadProfiles();
               current.webview.postMessage({
                  type: 'load',
                  profiles: extContext.allProfiles,
                  toolchains: extContext.allToolchains.map((t) => t.name),
               });
               break;
            case 'error':
               vscode.window.showErrorMessage(`Profile panel: ${msg.message}`);
               extContext.console.log('error', `Profile panel: ${msg.message}`);
               break;
            case 'draft':
               unsaved = msg.profiles;
               break;
            case 'save':
               if (await save(msg.profiles)) {
                  unsaved = undefined;
                  current.webview.postMessage({ type: 'saved', version: msg.version });
               }
               break;
            case 'browse': {
               const folder = msg.key === 'buildDirectory';
               const picked = await vscode.window.showOpenDialog({
                  canSelectFiles: !folder,
                  canSelectFolders: folder,
                  canSelectMany: false,
               });
               if (picked) {
                  current.webview.postMessage({ type: 'picked', request: msg.request, path: picked[0].fsPath });
               }
               break;
            }
         }
      } catch (e) {
         vscode.window.showErrorMessage(`Profile panel: ${e}`);
         extContext.console.log('error', `Profile panel: ${e}`);
      }
   });

   current.onDidDispose(async () => {
      panel = undefined;
      subscription.dispose();
      if (unsaved) {
         const answer = await vscode.window.showWarningMessage(
            'Save your profiles changes?',
            { modal: true },
            'Save',
         );
         if (answer === 'Save') {
            await save(unsaved);
         }
      }
   });

   current.webview.html = await html(current.webview, media);
}

async function html(webview: vscode.Webview, media: vscode.Uri): Promise<string> {
   const file = (name: string) => vscode.Uri.joinPath(media, name);
   const template = await vscode.workspace.fs.readFile(file('profilePanel.html'));
   const values: Record<string, string> = {
      csp: webview.cspSource,
      nonce: randomBytes(16).toString('hex'),
      style: webview.asWebviewUri(file('profilePanel.css')).toString(),
      script: webview.asWebviewUri(file('profilePanel.js')).toString(),
   };
   return Buffer.from(template).toString('utf8').replace(/{{(\w+)}}/g, (_, key) => values[key]);
}
