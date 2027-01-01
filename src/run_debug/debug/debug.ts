import * as vscode from 'vscode';
import { Profile, RunDebugConfig, Toolchain } from "../../utilities/extensionInterfaces";
import { runCMakeBuild } from "../../buildTargets/build";
import { debugWithLLDB } from "./debugLldb";
import path from "path";
import { ExtensionValueContext } from '../../utilities/extensionContext';
import { resolveAndValidateTarget } from '../../buildTargets/validateTarget';
import { debugWithC_CPP } from './debugC_Cpp';
import { DEBUGGER_TYPE, PLATFORM_TYPE } from '../../utilities/enums';
import { detectMsvcAbi, isMSVC } from '../../cmakeTools/generalUtilities';
import { getEnvironment } from '../../syncProfile/fixConfiguration';
import { getEnv, getEnvArray } from '../../utilities/general';
import { createBreakpoints } from './breakpointManager';

export async function debugTargetByName(extContext: ExtensionValueContext, targetName: string, launchConfig: RunDebugConfig | null) {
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
   debugExecuteable(extContext, launchConfig, profile, toolchain);
}

async function debugExecuteable(extContext: ExtensionValueContext, config: RunDebugConfig, profile: Profile, toolchain: Toolchain) {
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

   const llbdAvailable = extContext.availableExtensions.codeLldb;
   const cppToolsAvailable = extContext.availableExtensions.cppTools;

   const fromSettings: string | undefined = vscode.workspace.getConfiguration().get('cmaketoolchains.debugger');
   let preferedDebbugger: string = ((config.debugger || toolchain.debugger) || fromSettings) || DEBUGGER_TYPE.cpp_auto;
   if(typeof preferedDebbugger !== 'string') {
      preferedDebbugger = DEBUGGER_TYPE.cpp_auto;
   }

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

   const envObj = getEnv(scriptEnv, profile, config, toolchain, extContext);
   const envList = getEnvArray(scriptEnv, profile, config,  toolchain, extContext);

   const breakpoints: vscode.Breakpoint[] = config.debugOptions?.breakpoints ? createBreakpoints(config.debugOptions?.breakpoints, extContext.projectFolder) : [];

   if (llbdAvailable && cppToolsAvailable) {
      if (preferedDebbugger === DEBUGGER_TYPE.cpp_auto || preferedDebbugger === DEBUGGER_TYPE.cpp_dbg || preferedDebbugger === DEBUGGER_TYPE.cpp_vs) {
         await debugWithC_CPP(extContext, config, isMSVC(extContext, toolchain, preferedDebbugger), envList, breakpoints);
      } else {
         await debugWithLLDB(extContext, config, envObj, breakpoints);
      }
   } else if (llbdAvailable) {
      await debugWithLLDB(extContext, config, envObj, breakpoints);
   } else if (cppToolsAvailable) {
      await debugWithC_CPP(extContext, config, isMSVC(extContext, toolchain, preferedDebbugger), envList, breakpoints);
   } else {
      vscode.window.showErrorMessage("No avaliable debbuger plugin."); //TODO: Add option for download
      extContext.console.log('error', "No avaliable debbuger plugin.");
   }
}