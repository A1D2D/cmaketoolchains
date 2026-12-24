import * as vscode from 'vscode';
import * as path from 'path';
import { Toolchain } from '../utilities/extensionInterfaces';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { DEBUGGER_TYPE, PLATFORM_TYPE } from '../utilities/enums';

//Check cmake project
async function hasFile(directory: vscode.Uri, filename: string): Promise<boolean> {
   try {
      const entries = await vscode.workspace.fs.readDirectory(directory);

      return entries.some(([name, type]) =>
         name.toLowerCase() === filename.toLowerCase() &&
         (type & vscode.FileType.File) !== 0
      );
   }
   catch {
      return false;
   }
}

async function containsExtensionOf(directory: vscode.Uri, extension: string): Promise<boolean> {
   try {
      const entries = await vscode.workspace.fs.readDirectory(directory);

      return entries.some(([name, type]) => {
         if ((type & vscode.FileType.File) === 0) {return false;}

         return name.toLowerCase().endsWith(extension);
      });
   }
   catch {
      return false;
   }
}

export async function isCMakeWorkspace(folder: vscode.WorkspaceFolder): Promise<boolean> {
   const root = folder.uri;

   const hasCMakeLists = await hasFile(root, 'CMakeLists.txt');
   const hasPresets = await hasFile(root, 'CMakePresets.json');
   const hasCache = await hasFile(root, 'CMakeCache.txt');
   const hasCMakeFile = await containsExtensionOf(root, '.cmake');

   if (hasCMakeLists || hasPresets || hasCache || hasCMakeFile) {return true;}
   return false;
}

export function getPlatform(): string {
   switch (process.platform) {
      case 'win32': return PLATFORM_TYPE.windows;
      case 'linux': return PLATFORM_TYPE.linux;
      case 'darwin': return PLATFORM_TYPE.macos;
      default: return process.platform;
   }
}

//get workspace path
const MULTI_WORKSPACE_SELECTED_FOLDER_KEY = 'cmaketoolchains.selectedProjectFolder';

function normalizePath(p: string): string {
   const normalized = path.normalize(p);
   return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function findFolderByPath(folders: readonly vscode.WorkspaceFolder[], targetPath: string | undefined): vscode.WorkspaceFolder | undefined {
   if (!targetPath) {
      return undefined;
   }
   const normalizedTarget = normalizePath(targetPath);
   return folders.find(f => normalizePath(f.uri.fsPath) === normalizedTarget);
}

export async function getWorkspaceFolder(context: vscode.ExtensionContext, forcePick = false): Promise<vscode.WorkspaceFolder | undefined> {
   const folders = vscode.workspace.workspaceFolders;

   if (!folders || folders.length === 0) {
      vscode.window.showErrorMessage('No workspace folder open!');
      return undefined;
   }

   if (folders.length === 1) {
      return folders[0];
   }

   const savedPath = context.workspaceState.get<unknown>(MULTI_WORKSPACE_SELECTED_FOLDER_KEY);
   if (savedPath !== undefined && typeof savedPath === 'string') {
      const savedFolder = findFolderByPath(folders, savedPath);
         if (!forcePick && savedFolder) {
         return savedFolder;
      }
   }
   
   const picked = await vscode.window.showQuickPick(
      folders.map(folder => ({
         label: folder.name,
         description: folder.uri.fsPath,
         folder
      })),
      { placeHolder: 'Select a workspace folder' }
   );

   if (!picked) {
      return undefined;
   }

   await context.workspaceState.update(MULTI_WORKSPACE_SELECTED_FOLDER_KEY, picked.folder.uri.fsPath);
   return picked.folder;
}

export async function switchProjectFolder(context: vscode.ExtensionContext): Promise<void> {
   const folders = vscode.workspace.workspaceFolders ?? [];

   if (folders.length > 1) {
      let savedPath = context.workspaceState.get<unknown>(MULTI_WORKSPACE_SELECTED_FOLDER_KEY);

      let currentFolder = undefined;
      if (savedPath !== undefined && typeof savedPath === 'string') {
         currentFolder = findFolderByPath(folders, savedPath);
      }

      const picked = await vscode.window.showQuickPick(
         folders.map(folder => ({
            label: folder.name,
            description:
               currentFolder && normalizePath(folder.uri.fsPath) === normalizePath(currentFolder.uri.fsPath)
                  ? `(Current) ${folder.uri.fsPath}`
                  : folder.uri.fsPath,
            folder
         })),
         { placeHolder: 'Select which workspace folder to use' }
      );

      if (!picked) {
         return;
      }

      if (currentFolder && normalizePath(picked.folder.uri.fsPath) === normalizePath(currentFolder.uri.fsPath)) {
         return;
      }

      await context.workspaceState.update(MULTI_WORKSPACE_SELECTED_FOLDER_KEY, picked.folder.uri.fsPath);
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
      return;
   }

   const action = await vscode.window.showInformationMessage(
      folders.length === 1
         ? `Currently using "${folders[0].name}". There are no other workspace folders to switch to.`
         : 'No workspace folder is currently open.',
      'Add Folder to Workspace...'
   );

   if (action === 'Add Folder to Workspace...') {
      await vscode.commands.executeCommand('workbench.action.addRootFolder');
   }
}

export function detectMsvcAbi(toolchain: Toolchain): boolean {
   if (toolchain.buildTool && toolchain.buildTool.includes('msbuild')) {
      return true;
   }

   if (toolchain.cppcompiler || toolchain.ccompiler) {
      const compilerPath = toolchain.cppcompiler || toolchain.ccompiler;
      
      if (compilerPath && (
         (compilerPath.includes('cl') && !compilerPath.includes('clang')) || 
         compilerPath.includes('msvc') || 
         compilerPath.includes('clang-cl'))) {
         return true;
      }
   }

   if (toolchain.linker) {
      const linkerPath = toolchain.linker;
      
      if (linkerPath && (linkerPath.includes('link') || linkerPath.includes('msvc'))) {
         return true;
      }
   }

   return false;
}

export function isMSVC(extContext: ExtensionValueContext, toolchain: Toolchain, preferedDebbugger: string) {
   if(extContext.platform !== PLATFORM_TYPE.windows) {
      return false;
   }
   switch (preferedDebbugger) {
      case DEBUGGER_TYPE.cpp_auto:
         return detectMsvcAbi(toolchain);
      case DEBUGGER_TYPE.cpp_dbg:
         return false;
      case DEBUGGER_TYPE.cpp_vs:
         return true;
      default:
         return false;
   }
}