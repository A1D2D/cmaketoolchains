import * as vscode from "vscode";
import { ExtensionValueContext } from "../utilities/extensionContext";
import { BuildTarget, Profile, ProifleInfo, RunDebugConfig, Toolchain } from "../utilities/extensionInterfaces";

export async function resolveAndValidateTarget(extContext: ExtensionValueContext, targetName: string, launchConfig: RunDebugConfig | null) : Promise<[string, string, string | null, Toolchain, Profile, BuildTarget] | null>  {
   const profileName = extContext.selected.profile;
   const configName = extContext.selected.config;
   if(!profileName) {
      vscode.window.showErrorMessage("There is no selected profile.");
      extContext.console.log('error', "There is no selected profile.");
      return null;
   }

   extContext.loadProfiles();
   const profile = extContext.profiles.find(p => p.name === profileName);
   if(!profile) {
      vscode.window.showErrorMessage("Selected profile not found.");
      extContext.console.log('error', "Selected profile not found.");
      return null;
   }

   const toolchainName = profile.toolchain;
   extContext.loadToolchains();
   const toolchain = extContext.toolchains.find(tc => tc.name === toolchainName);
   if (!toolchain) {
      vscode.window.showErrorMessage("Toolchain not found set by the current selected cmake profile.");
      extContext.console.log('error', "Toolchain not found set by the current selected cmake profile.");
      return null;
   }

   let profileInfo: ProifleInfo | null = extContext.profileInfoMap.get(profileName) || null;
   
   while(!profileInfo) {
      extContext.console.log('error', "Current profile is not loaded.");
      const action = await vscode.window.showWarningMessage(
         "Current profile is not loaded. press Sync.",
         'Sync Selected profile'
      );
   
      if (action === 'Sync Selected profile') {
         await vscode.commands.executeCommand('cmaketoolchains.syncCMake');
         profileInfo = extContext.profileInfoMap.get(profileName) || null;
      } else {
         return null;
      }
   }

   let targets = configName ? profileInfo.profileConfigurations?.get(configName) : profileInfo.profileConfigurations?.values().next().value;

   if(!targets) {
      vscode.window.showErrorMessage(`There are no avaliable targets in profile ${profileName}`);
      extContext.console.log('error', `There are no avaliable targets in profile ${profileName}`);
      return null;
   }

   const target = targets.find(target => target.name === targetName);

   if(!target) {
      vscode.window.showErrorMessage(`There is no target in profile ${profileName} with name ${targetName}`);
      extContext.console.log('error', `There is no target in profile ${profileName} with name ${targetName}`);
      return null;
   }

   return [
      toolchainName,
      profileName,
      configName,

      toolchain,
      profile,
      target
   ];
}