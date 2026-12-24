import * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import { access } from 'fs/promises';
import * as path from 'path';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { Toolchain } from '../utilities/extensionInterfaces';

let panel: vscode.WebviewPanel | undefined;

export const toolchainsChanged = new vscode.EventEmitter<string[]>();

export async function openToolchainPanel(extContext: ExtensionValueContext) {
   if (panel) {
      panel.reveal();
      return;
   }

   const media = vscode.Uri.joinPath(extContext.context.extensionUri, 'media');
   const current = vscode.window.createWebviewPanel(
      'cmaketoolchains.toolchains',
      'Toolchains',
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] },
   );
   panel = current;

   let unsaved: Toolchain[] | undefined;

   const save = async (list: Toolchain[]) => {
      try {
         extContext.toolchains = list;
         await extContext.saveToolchains();
         toolchainsChanged.fire(list.map((t) => t.name));
         return true;
      } catch (e) {
         vscode.window.showErrorMessage(`Could not save toolchains: ${e}`);
         extContext.console.log('error', `Could not save toolchains: ${e}`);
         return false;
      }
   };

   current.webview.onDidReceiveMessage(async (msg) => {
      try {
         switch (msg.type) {
            case 'load':
               unsaved = undefined;
               extContext.loadToolchains();
               current.webview.postMessage({ type: 'load', toolchains: extContext.allToolchains });
               break;
            case 'error':
               vscode.window.showErrorMessage(`Toolchain panel: ${msg.message}`);
               extContext.console.log('error', `Toolchain panel: ${msg.message}`);
               break;
            case 'draft':
               unsaved = msg.toolchains;
               break;
            case 'save':
               if (await save(msg.toolchains)) {
                  unsaved = undefined;
                  current.webview.postMessage({ type: 'saved', version: msg.version });
               }
               break;
            case 'browse': {
               const folder = msg.key === 'toolsetFolder';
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
            case 'search': {
               const names = msg.value ? [msg.value] : (candidates[msg.key] ?? []);
               const found = await findOnPath(names);
               if (found) {
                  current.webview.postMessage({ type: 'picked', request: msg.request, path: found });
               } else {
                  vscode.window.showInformationMessage(`Not found on PATH: ${names.join(', ')}`);
                  extContext.console.log('info', `Not found on PATH: ${names.join(', ')}`);
               }
               break;
            }
         }
      } catch (e) {
         vscode.window.showErrorMessage(`Toolchain panel: ${e}`);
         extContext.console.log('error', `Toolchain panel: ${e}`);
      }
   });

   current.onDidDispose(async () => {
      panel = undefined;
      if (unsaved) {
         const answer = await vscode.window.showWarningMessage(
            'Save your toolchains changes?',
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
   const template = await vscode.workspace.fs.readFile(file('toolchainPanel.html'));
   const values: Record<string, string> = {
      csp: webview.cspSource,
      nonce: randomBytes(16).toString('hex'),
      style: webview.asWebviewUri(file('toolchainPanel.css')).toString(),
      script: webview.asWebviewUri(file('toolchainPanel.js')).toString(),
   };
   return Buffer.from(template).toString('utf8').replace(/{{(\w+)}}/g, (_, key) => values[key]);
}

const candidates: Record<string, string[]> = {
   cmake: ['cmake'],
   buildTool: ['ninja', 'make'],
   ccompiler: ['gcc', 'clang', 'cl', 'clang-cl'],
   cppcompiler: ['g++', 'clang++', 'cl', 'clang-cl'],
   linker: ['ld', 'lld', 'link'],
};

async function findOnPath(names: string[]): Promise<string | undefined> {
   const extension = process.platform === 'win32' ? '.exe' : '';
   const folders = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
   for (const name of names) {
      for (const folder of folders) {
         const full = path.join(folder, name.endsWith(extension) ? name : name + extension);
         try {
            await access(full);
            return full;
         } catch {
            // not in this folder
         }
      }
   }
   return undefined;
}
