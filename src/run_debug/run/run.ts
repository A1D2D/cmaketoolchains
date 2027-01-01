import * as vscode from 'vscode';
import { resolveAndValidateTarget } from "../../buildTargets/validateTarget";
import { ExtensionValueContext } from "../../utilities/extensionContext";
import { Profile, RunDebugConfig, RunInstance, Toolchain } from "../../utilities/extensionInterfaces";
import { runCMakeBuild } from '../../buildTargets/build';
import path from 'path';
import * as cp from 'child_process';
import { PLATFORM_TYPE } from '../../utilities/enums';
import { getEnvValue } from '../../utilities/general';
import { getEnvironment } from '../../syncProfile/fixConfiguration';

export async function runTargetByName(extContext: ExtensionValueContext, targetName: string, launchConfig: RunDebugConfig | null) {
   const result = await resolveAndValidateTarget(extContext, targetName, launchConfig);
   if(!result) {
      return;
   }

   const [toolchainName, profileName, configName, toolchain, profile, target] = result;

   if(!target.artifacts || target.artifacts.length === 0) {
      vscode.window.showErrorMessage(`There are no avaliable target/artifact in profile ${profileName} with name ${targetName}`);
      extContext.console.log('error', `There are no avaliable target/artifact in profile ${profileName} with name ${targetName}`);
      return;
   }

   if (target.type?.toLowerCase() !== 'executable') {
      vscode.window.showErrorMessage(`The target has no executable artifact`);
      extContext.console.log('error', `The target has no executable artifact`);
      return;
   }

   try {
      await runCMakeBuild(extContext, profile, toolchain, configName, targetName);
   } catch (error) {
      if(!vscode.workspace.getConfiguration().get('cmaketoolchains.allowRunOnFailedBuilds')) {
         vscode.window.showErrorMessage(`${error}`);
         extContext.console.log('error', `${error}`);
         return;
      }
   }

   if(!launchConfig) {
      launchConfig = {
         type: 'cmake-toolchains',
         name: targetName,
         request: 'launch',
         target: targetName
      };
   }
   launchConfig.executable ??= target.artifacts[0]; 
   await runExecuteable(extContext, launchConfig, profile, toolchain);
}

async function runExecuteable(extContext: ExtensionValueContext, config: RunDebugConfig, profile: Profile, toolchain: Toolchain) {
   if(!config.executable) {
      vscode.window.showErrorMessage('No avaliable Executeable to run');
      extContext.console.log('error', 'No avaliable Executeable to run');
      return;
   }
   if(!extContext.elevated && config.runExternal === true) {
      config.runExternal = false;
      vscode.window.showErrorMessage('To run in external console start vscode with elevated privilages.');
      extContext.console.log('error', 'To run in external console start vscode with elevated privilages.');
   }

   config.cwd ??= path.dirname(config.executable);

   if(config.runExternal === true) {
      await runInExternalConsole(extContext, config, profile, toolchain);
   } else {
      await runInVsCode(extContext, config, profile, toolchain);
   }
}

async function runInExternalConsole(extContext: ExtensionValueContext, config: RunDebugConfig, profile: Profile, toolchain: Toolchain) {
   if (extContext.platform !== PLATFORM_TYPE.windows) {
      await runInVsCode(extContext, config, profile, toolchain);
      vscode.window.showWarningMessage("External CMD launch only works on Windows. Try using the debugger");
      extContext.console.log('warn', "External CMD launch only works on Windows. Try using the debugger");
      return;
   }

   if(!config.executable) {
      console.log("Error executeable not avaliable for launch");
      extContext.console.log('error', "Error executeable not avaliable for launch");
      return;
   }

   const args = config.programArgs?.join(' ') || '';
   const fullCommand = `"${config.executable}" ${args}`;
   const workDir = config.workDir || path.dirname(config.executable);
   
   const environmentScript = toolchain.environmentScript?.trim();
   let scriptStruct: { env: NodeJS.ProcessEnv; script: string } | null = extContext.toolchainsEnv.get(toolchain.name) ?? null;
   if (!environmentScript) {
      scriptStruct = null;
      extContext.toolchainsEnv.delete(toolchain.name);
   } else if (scriptStruct?.script !== environmentScript) {
      extContext.console.log('info', `[Environment] Configuring script ${environmentScript}`);
      scriptStruct = { env: await getEnvironment(environmentScript), script: environmentScript };
      extContext.toolchainsEnv.set(toolchain.name, scriptStruct);
   }
   const scriptEnv = scriptStruct?.env ?? null;

   cp.exec(`cmd.exe /c start cmd.exe /k ${fullCommand}`, {
      cwd: config.workDir ?? workDir,
      env: {
         ...process.env,
         ...scriptEnv,
         ...(profile.environment || {}),
         ...(config.environment || {}),
         PATH: [
            toolchain.toolsetFolder,
            getEnvValue(scriptEnv, 'PATH'),
            getEnvValue(process.env, 'PATH')
         ].filter(Boolean).join(extContext.platform === PLATFORM_TYPE.windows ? ';' : ':')
      }
   }).unref();
}

async function runInVsCode(extContext: ExtensionValueContext, config: RunDebugConfig, profile: Profile, toolchain: Toolchain) {
   await extContext.taskMrg.launchTask(extContext, config, profile, toolchain);
}

