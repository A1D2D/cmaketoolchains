import * as vscode from 'vscode';
import { ExtensionValueContext } from '../../utilities/extensionContext';

export function registerConfigureSettingsCommand(extContext: ExtensionValueContext) {
   const cmd = vscode.commands.registerCommand('cmaketoolchains.configureSettings', async () => {
      const options = extContext.isProjecteValid ? 
			['configure cmake: toolchains', 'configure cmake: profiles', 'configure cmake: targets', 'create new project'] : 
			['configure cmake: toolchains', 'create new project'];
      const selected = await vscode.window.showQuickPick(options, {
			placeHolder: 'Configure Cmake'
		});
		switch (selected) {
			case 'configure cmake: toolchains':
				vscode.commands.executeCommand('cmaketoolchains.configureToolchains');
				break;
			case 'configure cmake: profiles':
				vscode.commands.executeCommand('cmaketoolchains.configureProfiles');
				break;
			case 'configure cmake: targets':
				vscode.commands.executeCommand('cmaketoolchains.configureTargets');
				break;
			case 'create new project':
				vscode.commands.executeCommand('cmaketoolchains.createProject');
				break;
			default:
				break;
		}
   });
   extContext.context.subscriptions.push(cmd);
}