import * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { RunDebugConfig } from '../utilities/extensionInterfaces';

let panel: vscode.WebviewPanel | undefined;

export async function openConfigureTargetsPanel(extContext: ExtensionValueContext) {
   if (panel) {
      panel.reveal();
      return;
   }

   const media = vscode.Uri.joinPath(extContext.context.extensionUri, 'media');
   const current = vscode.window.createWebviewPanel(
      'cmaketoolchains.configureTargets',
      'Configure Targets',
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] },
   );
   panel = current;

   let unsaved: RunDebugConfig[] | undefined;

   const save = async (list: RunDebugConfig[]) => {
      try {
         await extContext.launchConfigMrg.save(list);
         return true;
      } catch (e) {
         vscode.window.showErrorMessage(`Could not save target configurations: ${e}`);
         extContext.console.log('error', `Could not save target configurations: ${e}`);
         return false;
      }
   };

   current.webview.onDidReceiveMessage(async (msg) => {
      try {
         switch (msg.type) {
            case 'load': {
               unsaved = undefined;
               const targetNames = (extContext.getTargets() ?? []).map(target => target.name).filter(Boolean);
               current.webview.postMessage({ 
                  type: 'load', 
                  configs: await extContext.launchConfigMrg.load(),
                  targets: targetNames,
               });
               break;
            }
            case 'error':
               vscode.window.showErrorMessage(`Configure Targets panel: ${msg.message}`);
               extContext.console.log('error', `Configure Targets panel: ${msg.message}`);
               break;
            case 'draft':
               unsaved = msg.configs;
               break;
            case 'save':
               if (await save(msg.configs)) {
                  unsaved = undefined;
                  current.webview.postMessage({ type: 'saved', version: msg.version });
               }
               break;
            case 'browse': {
               const folder = msg.key === 'cwd';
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
         vscode.window.showErrorMessage(`Configure Targets panel: ${e}`);
         extContext.console.log('error', `Configure Targets panel: ${e}`);
      }
   });

   current.onDidDispose(async () => {
      panel = undefined;
      if (unsaved) {
         const answer = await vscode.window.showWarningMessage(
            'Save your target configuration changes?',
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
   const template = await vscode.workspace.fs.readFile(file('configureTargets.html'));
   const values: Record<string, string> = {
      csp: webview.cspSource,
      nonce: randomBytes(16).toString('hex'),
      style: webview.asWebviewUri(file('configureTargets.css')).toString(),
      script: webview.asWebviewUri(file('configureTargets.js')).toString(),
   };
   return Buffer.from(template).toString('utf8').replace(/{{(\w+)}}/g, (_, key) => values[key]);
}
