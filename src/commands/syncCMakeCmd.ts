import * as vscode from 'vscode';
import { runCMakeSync } from '../syncProfile/sync';
import { ExtensionValueContext } from '../utilities/extensionContext';

export function registerSyncCMakeCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.syncCMake', async () => {
      extContext.loadSelected();
      if(!extContext.selected.profile) {
         vscode.window.showErrorMessage("Selected profile invalid.");
         extContext.console.log('error', "Selected profile invalid.");
         return;
      }
      extContext.loadProfiles();
      const profile = extContext.profiles.find(p => p.name === extContext.selected.profile);
      if(!profile) {
         vscode.window.showErrorMessage("Selected profile not found.");
         extContext.console.log('error', "Selected profile not found.");
         return;
      }

      extContext.loadToolchains();
      const toolchain = extContext.toolchains.find(tc => tc.name === profile.toolchain);
      if (!toolchain) {
			vscode.window.showErrorMessage("Toolchain not found set by the current selected cmake profile.");
			extContext.console.log('error', "Toolchain not found set by the current selected cmake profile.");
			return;
		}

      try {
         await runCMakeSync(extContext, profile, toolchain);
      } catch (error) {
         vscode.window.showErrorMessage(`${error}`);
         extContext.console.log('error', `${error}`);
      }
   });
   extContext.context.subscriptions.push(cmd);
}

export async function loadAllAvaliableProfiles(extContext: ExtensionValueContext) {
   extContext.loadProfiles();
   for (const profile of extContext.profiles) {
      if(!profile) {
         vscode.window.showErrorMessage("Selected profile not found.");
         extContext.console.log('error', "Selected profile not found.");
         return;
      }

      extContext.loadToolchains();
      const toolchain = extContext.toolchains.find(tc => tc.name === profile.toolchain);
      if (!toolchain) {
         vscode.window.showErrorMessage("Toolchain not found set by the current selected cmake profile.");
         extContext.console.log('error', "Toolchain not found set by the current selected cmake profile.");
         return;
      }

      try {
         await runCMakeSync(extContext, profile, toolchain);
      } catch (error) {
         vscode.window.showErrorMessage(`${error}`);
         extContext.console.log('error', `${error}`);
      }
   }
}