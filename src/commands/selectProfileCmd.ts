import * as vscode from 'vscode';
import { QuickPickWithHiden } from '../utilities/extensionInterfaces';
import { updateCompileCommands } from '../cmakeTools/compileCommands';
import { ExtensionValueContext } from '../utilities/extensionContext';

let profileStatusBar: vscode.StatusBarItem;

export function registerSelectProfileCommand(extContext: ExtensionValueContext) {
   profileStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 5);
   profileStatusBar.command = "cmaketoolchains.selectProfile";

   extContext.loadSelected();
	if (extContext.selected.profile) {
		updateProfileStatusBar(extContext.selected.profile);
	} else {
      updateProfileStatusBar('default');
   }

   const cmd = vscode.commands.registerCommand('cmaketoolchains.selectProfile', async () => {
      extContext.loadProfiles();

      let options: QuickPickWithHiden[] = [];

      const profileOptions: QuickPickWithHiden[] = extContext.profiles.map(profile => ({
         label: extContext.profileInfoMap.get(profile.name) ? 
            (profile.name === extContext.selected.profile ? `${profile.name} (Loaded-Current)` : `${profile.name} (Loaded)`) :
            (profile.name === extContext.selected.profile ? `${profile.name} (Current)` : `${profile.name}`),
         value: profile.name
      })).filter(Boolean);

      options.push({
         label: 'profiles',
         kind: vscode.QuickPickItemKind.Separator
      });

      options = [...options, ...profileOptions];

      options.push({
         label: 'navigation',
         kind: vscode.QuickPickItemKind.Separator
      });

      options.push({
         label: '[Edit CMake Profiles]',
         navigation: "edit_cmake_profile"
      });

      const selected = await vscode.window.showQuickPick(options, {
			placeHolder: 'Select CMake Profile'
		});

      if (selected?.navigation === "edit_cmake_profile") {
			vscode.commands.executeCommand('cmaketoolchains.configureProfiles');
			return;
		}

      if (selected?.value) {
         extContext.selected.profile = selected.value;
         extContext.saveSelected();
			updateProfileStatusBar(selected.value);
         await updateCompileCommands(extContext, selected.value);
		}
   });
   extContext.context.subscriptions.push(cmd);
}

function updateProfileStatusBar(selectedProfile: string) {
   profileStatusBar.text = `Profile: ${selectedProfile}`;
   profileStatusBar.tooltip = 'Click to change cmake profile';
   profileStatusBar.show();
}

