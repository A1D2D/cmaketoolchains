import * as vscode from 'vscode';
import { ProifleInfo, QuickPickWithHiden } from '../utilities/extensionInterfaces';
import { queryLaunchConfigurations, sortTargetsByIndexAndType } from '../utilities/general';
import path from 'path';
import { TARGET_TYPE } from '../utilities/enums';
import { ExtensionValueContext } from '../utilities/extensionContext';

let targetStatusBar: vscode.StatusBarItem;

export function registerSelectTargetCommand(extContext: ExtensionValueContext) {
   targetStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 4);
	targetStatusBar.command = 'cmaketoolchains.selectTarget';

   extContext.loadSelected();
	if (extContext.selected.target) {
		updateTargetStatusBar(extContext, extContext.selected.target);
	} else {
      updateTargetStatusBar(extContext, 'default');
   }

   const cmd = vscode.commands.registerCommand('cmaketoolchains.selectTarget', async () => {
      extContext.loadSelected();
      if(!extContext.selected.profile) {
         return;
      }
      const selectedProfile =  extContext.selected.profile;
      let options: QuickPickWithHiden[] = [];

      let profileInfo: ProifleInfo | null = extContext.profileInfoMap.get(selectedProfile) || null;

      while(!profileInfo) {
         extContext.console.log('error', "Current profile is not loaded.");
         const action = await vscode.window.showWarningMessage(
            "Current profile is not loaded. press Sync.",
            'Sync Selected profile'
         );
      
         if (action === 'Sync Selected profile') {
            await vscode.commands.executeCommand('cmaketoolchains.syncCMake');
            profileInfo = extContext.profileInfoMap.get(selectedProfile) || null;
         } else {
            return;
         }
      }

      const configNames = [...profileInfo.profileConfigurations?.keys() ?? []];
      const selectedConfigName = extContext.selected.config ?? '';
      switch (configNames.length) {
         case 0:
            vscode.window.showErrorMessage("There is no valid configuration in the build.");
            extContext.console.log('error', "There is no valid configuration in the build.");
            return 0;
         case 1:
            extContext.selected.config = null;
            break;
         default:
            if(!configNames.find(name => name === selectedConfigName)) {
               extContext.selected.config = configNames[0];
            }
            break;
      }
      await extContext.saveSelected();

      const launchConfigurations = queryLaunchConfigurations(extContext).filter(config => {
         const p = config.platform?.toLowerCase();
         return config.type === 'cmake-toolchains' && !p || p === 'all' || p === extContext.platform.toLowerCase();
      });

      if(launchConfigurations && launchConfigurations.length > 0) {
         options.push({
            label: 'launchConfigs',
            kind: vscode.QuickPickItemKind.Separator
         });

         for (const lConfig of launchConfigurations) {
            options.push({
               label: (extContext.selected.type === TARGET_TYPE.launchConfig && lConfig.name === extContext.selected.target) ? `[Launch Config-Current] ${lConfig.name}  ` : `[Launch Config] ${lConfig.name}  `,
               value: lConfig.name,
               type: TARGET_TYPE.launchConfig
            });
         }
      }

      let targets = extContext.selected.config ? profileInfo.profileConfigurations?.get(extContext.selected.config) : profileInfo.profileConfigurations?.values().next().value;

      if(targets) {
         targets = sortTargetsByIndexAndType(targets);

         options.push({
            label: 'targets',
            kind: vscode.QuickPickItemKind.Separator
         });

         for (const target of targets) {
            if(target.projectIndex !== 0 || target.type?.toLowerCase() === 'utility') {
               break;
            }
            const artifactInfo = target.artifacts?.map(artifact => path.basename(artifact)).filter(Boolean).join(', ');
            const targetName = target.name;
            options.push({
               label: (extContext.selected.type === TARGET_TYPE.standardTarget && targetName === extContext.selected.target) ? `[Target-Current] ${targetName}  ` : `[Target] ${targetName}  `,
               detail: target.type || undefined,
               value: targetName,
               description: artifactInfo,
               type: TARGET_TYPE.standardTarget
            });
         }
      }

      //Navigation:
      options.push({
         label: 'navigation',
         kind: vscode.QuickPickItemKind.Separator
      });

      options.push({
         label: '[Other Targets And Configs]',
         navigation: 'other_targets_and_configs'
      });
      options.push({
         label: '[Edit Target Config]',
         navigation: 'edit_target_config'
      });

      const placeHolderString = [extContext.selected.profile, extContext.selected.config, extContext.selected.target, extContext.selected.type === TARGET_TYPE.launchConfig ? 'launch config' : null].filter(Boolean).join(" * ");

      const selected = await vscode.window.showQuickPick(options, {
			placeHolder: `Select Target, Current: ${placeHolderString}`
		});

      if (selected?.navigation === 'edit_target_config') {
			vscode.commands.executeCommand('cmaketoolchains.configureTargets');
			return;
		}

      if (selected?.type === TARGET_TYPE.standardTarget) {
         extContext.selected.target = selected.value ?? null;
         extContext.selected.type = TARGET_TYPE.standardTarget;
         await extContext.saveSelected();
         updateTargetStatusBar(extContext, extContext.selected.target || 'default');
         return;
      }

      if (selected?.type === TARGET_TYPE.launchConfig) {
         extContext.selected.target = selected.value ?? null;
         extContext.selected.type = TARGET_TYPE.launchConfig;
         await extContext.saveSelected();
         updateTargetStatusBar(extContext, extContext.selected.target || 'default');
         return;
      }


      if(selected?.navigation === 'other_targets_and_configs') {
         while(true) {
            const action = await targetSelector(extContext, selectedProfile, profileInfo);
            if(action === 0) {
               return;
            } else if(action === 2) {
               vscode.commands.executeCommand('cmaketoolchains.selectTarget');
               break;
            }
         }
      }
   });
   extContext.context.subscriptions.push(cmd);
}

async function targetSelector(extContext: ExtensionValueContext, selectedProfile: string, profileInfo: ProifleInfo) {
   let options: QuickPickWithHiden[] = [];

   const configNames = [...profileInfo.profileConfigurations?.keys() ?? []];

   switch (configNames.length) {
      case 0:
         vscode.window.showErrorMessage("There is no valid configuration in the build.");
         extContext.console.log('error', "There is no valid configuration in the build.");
         return 0;
      case 1: {
         extContext.selected.config = null;
         await extContext.saveSelected();
         break;
      }
      default: {
         extContext.loadSelected();
         const selected = extContext.selected.config ?? '';
         if(!configNames.find(name => name === selected)) {
            extContext.selected.config = configNames[0];
            await extContext.saveSelected();
         }

         options.push({
            label: 'configs',
            kind: vscode.QuickPickItemKind.Separator
         });

         for (const configName of configNames) {
            options.push({
               label: configName === extContext.selected.config ? `[Config-Current] ${configName}  ` : `[Config] ${configName}  `,
               value: configName,
               type: TARGET_TYPE.standardConfig
            });
         }
         break;
      }
   }

   let targets = extContext.selected.config ? profileInfo.profileConfigurations?.get(extContext.selected.config) : profileInfo.profileConfigurations?.values().next().value;

   if(targets) {
      targets = sortTargetsByIndexAndType(targets);

      options.push({
         label: 'targets',
         kind: vscode.QuickPickItemKind.Separator
      });

      let prevProjId = -1;
      for (const target of targets) {
         if(prevProjId !== target.projectIndex) {
            prevProjId = target.projectIndex;
               options.push({
               label: `Project: ${target.projectIndex}`,
               kind: vscode.QuickPickItemKind.Separator
            });
         }
         const artifactInfo = target.artifacts?.map(artifact => path.basename(artifact)).filter(Boolean).join(', ');
         
         const targetName = target.name;
         options.push({
            label: (extContext.selected.type === TARGET_TYPE.standardTarget && targetName === extContext.selected.target) ? `[Target-Current] ${targetName}  ` : `[Target] ${targetName}  `,
            detail: target.type || undefined,
            value: targetName,
            description: artifactInfo,
            type: TARGET_TYPE.standardTarget
         });
      }
   }

   //Navigation:
   options.push({
      label: 'navigation',
      kind: vscode.QuickPickItemKind.Separator
   });

   options.push({
      label: '[Go Back]',
      navigation: 'back'
   });

   options.push({
      label: '[Edit Target Config]',
      navigation: 'edit_target_config'
   });

   const placeHolderString = [extContext.selected.profile, extContext.selected.config, extContext.selected.target, extContext.selected.type === TARGET_TYPE.launchConfig ? 'launch config' : null].filter(Boolean).join(" * ");

   const selected = await vscode.window.showQuickPick(options, {
      placeHolder: `Select Target, Current: ${placeHolderString}`
   });

   if (selected?.navigation === 'edit_target_config') {
      vscode.commands.executeCommand('cmaketoolchains.configureTargets');
      return 0;
   }

   if (selected?.type === TARGET_TYPE.standardConfig) {
      extContext.selected.config = selected.value ?? null;
      await extContext.saveSelected();
      return 1;
   }

   if (selected?.type === TARGET_TYPE.standardTarget) {
      extContext.selected.target = selected.value ?? null;
      extContext.selected.type = TARGET_TYPE.standardTarget;
      await extContext.saveSelected();
      updateTargetStatusBar(extContext, extContext.selected.target || 'default');
      return 0;
   }

   if(selected?.navigation === 'back') {
      return 2;
   }

   return 0;
}

function updateTargetStatusBar(extContext: ExtensionValueContext, selectedTarget: string) {
   targetStatusBar.text = `Target: ${selectedTarget}`;
   targetStatusBar.tooltip = 'Click to change cmake target';
   targetStatusBar.show();
   extContext.updateRunableTarget();
}