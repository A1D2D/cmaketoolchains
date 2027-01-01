import * as vscode from 'vscode';
import path from "path";
import { Profile, RunDebugConfig, Toolchain } from "../utilities/extensionInterfaces";
import { fixConfiguration, getEnvironment } from "../syncProfile/fixConfiguration";
import { ManagedTerminal, PseudoTerminal, TerminalLockGuard } from "../utilities/terminalManager";
import * as cp from 'child_process';
import { formatFlagList } from '../utilities/cmakeProcessor';
import { ExecOptions } from 'child_process';
import { getEnvValue } from '../utilities/general';
import { runCMakeSync } from '../syncProfile/sync';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { resolveAndValidateTarget } from './validateTarget';
import { PLATFORM_TYPE } from '../utilities/enums';

function executeCMakeBuild(command: string, options: cp.ExecOptions, terminal: PseudoTerminal): Promise<void> {
   return new Promise<void>((resolve, reject) => {
      const child = cp.exec(command, options);

      child.stdout?.on('data', (data: Buffer) => {
         terminal.write(`${data.toString()}`);
      });

      child.stderr?.on('data', (data: Buffer) => {
         terminal.writeError(data.toString());
      });

      child.once('error', reject);

      child.on('close', (code, signal) => {
         if (code === 0) {
            resolve();
         } else {
            terminal.writeError(`CMake exited with code ${code}`);
            reject(new Error(`CMake exited with code ${code}`));
         }
      });
   });
}

export async function runCMakeBuild(extContext: ExtensionValueContext, profile: Profile, toolchain: Toolchain, buildConfig: string | null, selectedTarget: string) {
   profile = fixConfiguration(profile);

   if(vscode.workspace.getConfiguration().get('cmaketoolchains.syncOnBuild')) {
      try {
         await runCMakeSync(extContext, profile, toolchain);
      } catch (error) {
         vscode.window.showErrorMessage(`${error}`);
         extContext.console.log('error', `${error}`);
      }
   }

   const profileInfo = extContext.profileInfoMap.get(profile.name);
   if(!profileInfo?.buildPath) {
      vscode.window.showErrorMessage('No buildPath or projectPath');
      extContext.console.log('error', 'No buildPath or projectPath');
      return;
   }

   const buildPath = profileInfo?.buildPath;
   const projectPath = extContext.projectFolder.uri.fsPath;

   const cmakeExecutable = toolchain.cmake || 'cmake';
   const buildDirFlag = `--build "${buildPath}"`;
   const buildConfigFlag = buildConfig ? `--config "${buildConfig}"` : '';
   const buildTargetFlag = `--target "${selectedTarget}"`;
   
   const buildOptions = formatFlagList(profile.buildOptions);
   
   const relativePath = path.relative(projectPath, buildPath);
   
   const terminalId = `cmake-build-${buildPath}`;
   let buildTerminalContainer: ManagedTerminal | undefined = extContext.terminalMrg.getTerminal(terminalId);
   if(!buildTerminalContainer) {
      buildTerminalContainer = extContext.terminalMrg.createTerminal(`CMake-Build * ${relativePath}`, terminalId);
   }
   
   const buildTerminal = buildTerminalContainer.terminal;
   await buildTerminal.waitForAllTasks();
   buildTerminal.clear();
   buildTerminal.show(true);
   using guard = new TerminalLockGuard(buildTerminal);

   const environmentScript = toolchain.environmentScript?.trim();
   let scriptStruct: { env: NodeJS.ProcessEnv; script: string } | null = extContext.toolchainsEnv.get(toolchain.name) ?? null;
   if (!environmentScript) {
      scriptStruct = null;
      extContext.toolchainsEnv.delete(toolchain.name);
   } else if (scriptStruct?.script !== environmentScript) {
      buildTerminal.writeInfo(`[Environment] Configuring script ${environmentScript}`);
      scriptStruct = { env: await getEnvironment(environmentScript), script: environmentScript };
      extContext.toolchainsEnv.set(toolchain.name, scriptStruct);
   }
   const scriptEnv = scriptStruct?.env ?? null;

   const cmakeCmd = [
      `${cmakeExecutable}`,
      `${buildOptions.includes("--build") ? '' : buildDirFlag}`,
      `${buildOptions.includes("--config") ? '' : buildConfigFlag}`,
      `${buildOptions.includes("--target") ? '' : buildTargetFlag}`,
      `${buildOptions}`
   ].filter(Boolean).join(' ');

   const options: ExecOptions = {
      cwd: projectPath,
      env: {
         ...process.env,
         ...scriptEnv,
         ...(profile.environment || {}),
         PATH: [
            toolchain.toolsetFolder,
            getEnvValue(scriptEnv, 'PATH'),
            getEnvValue(process.env, 'PATH')
         ].filter(Boolean).join(extContext.platform === PLATFORM_TYPE.windows ? ';' : ':')
      }
   };

   buildTerminal.writeInfo(`[CMake] build command: ${cmakeCmd}`);

   await executeCMakeBuild(cmakeCmd, options, buildTerminal);
   buildTerminal.writeSuccess('CMake finished successfully.');
}

export async function buildTargetByName(extContext: ExtensionValueContext, targetName: string, launchConfig: RunDebugConfig | null) {
   const result = await resolveAndValidateTarget(extContext, targetName, launchConfig);
   if(!result) {
      return;
   }

   const [toolchainName, profileName, configName, toolchain, profile, target] = result;

   try {
      await runCMakeBuild(extContext, profile, toolchain, configName, targetName);
   } catch (error) {
      vscode.window.showErrorMessage(`${error}`);
      extContext.console.log('error', `${error}`);
   }
}