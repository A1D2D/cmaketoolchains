import * as vscode from 'vscode';
import { ExtensionValueContext } from './utilities/extensionContext';
import { getPlatform, getWorkspaceFolder } from './cmakeTools/generalUtilities';
import { loadAllAvaliableProfiles, registerBuildTargetCommand, registerChangeWorkspaceFolderCommand, registerCompileCommandsCommand, registerConfigureProfilesCommand, registerConfigureSettingsCommand, registerConfigureTargetsCommand, registerConfigureToolchainsCommand, registerDebugTargetCommand, registerRunTargetCommand, registerSelectProfileCommand, registerSelectTargetCommand, registerSyncCMakeCommand } from './commands';
import { isElevated } from './utilities/general';
import { registerDebugConfigurationProvider } from './run_debug/debug/debuggerAdapter';
import { registerCreateProjectCommand } from './commands/interfaceCmd/createProjectCmd';

let extContext: ExtensionValueContext | null = null;

export async function activate(context: vscode.ExtensionContext) {
	const projectFolder = await getWorkspaceFolder(context);
	registerChangeWorkspaceFolderCommand(context);
	
	if(!projectFolder) { return; }

	if (!extContext) {
		extContext = new ExtensionValueContext(context, projectFolder);
	}
	if(!extContext) {
		return;
	}

	registerCreateProjectCommand(extContext);

	extContext.updateCMakeContext().then(() => {
		if(extContext && extContext.isCMakeProject && vscode.workspace.getConfiguration().get('cmaketoolchains.syncOnStartUp')) {
			loadAllAvaliableProfiles(extContext);
		}
	});

	extContext.platform = getPlatform();
	extContext.elevated = isElevated();
	extContext.updateAvaliableExtensions();

	const list = await extContext.launchConfigMrg.load();

	const message = `CMakeToolchains started on ${extContext.platform} platform ${ extContext.elevated ? "with" : "with out"} elevated privilages!`;
	console.log(message);

	//Sync:
	registerSelectProfileCommand(extContext);
	registerSyncCMakeCommand(extContext);
	//Build:
	registerSelectTargetCommand(extContext);
	registerBuildTargetCommand(extContext);
	//Run:
	registerRunTargetCommand(extContext);
	registerDebugTargetCommand(extContext);
	//other:
	registerConfigureSettingsCommand(context);
	registerConfigureToolchainsCommand(extContext);
	registerConfigureProfilesCommand(extContext);
	registerConfigureTargetsCommand(extContext);
	registerCompileCommandsCommand(context);

	context.subscriptions.push(
		vscode.workspace.onDidCreateFiles(() => {extContext?.updateCMakeContext();}),
		vscode.workspace.onDidDeleteFiles(() => {extContext?.updateCMakeContext();}),
		vscode.workspace.onDidRenameFiles(() => {extContext?.updateCMakeContext();}),
		vscode.workspace.onDidChangeWorkspaceFolders(() => {extContext?.updateCMakeContext();}),
		vscode.extensions.onDidChange(() => {extContext?.updateAvaliableExtensions();})
	);

	registerDebugConfigurationProvider(extContext);
}

export function deactivate() {
	if (extContext) {
		extContext.cleanup();
		extContext = null;
	}
}

