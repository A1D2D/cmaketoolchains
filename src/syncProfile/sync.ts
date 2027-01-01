import * as vscode from 'vscode';

import { ExecOptions } from "child_process";
import { Profile, Toolchain } from "../utilities/extensionInterfaces";
import { detectGeneratorFromBuildTool, extractBuildPath, formatFlagList } from "../utilities/cmakeProcessor";
import { fixConfiguration, getEnvironment } from "./fixConfiguration";
import { getEnvValue, resolvePath } from '../utilities/general';
import { createCodeModelV1Query } from './createQuery';
import * as cp from 'child_process';
import { getCMakeCompilerInfo, parseCMakeFileApiReply } from './parseQuery';
import path from 'path';
import { ManagedTerminal, PseudoTerminal, TerminalLockGuard } from '../utilities/terminalManager';
import { updateCompileCommands } from '../cmakeTools/compileCommands';
import { ExtensionValueContext } from '../utilities/extensionContext';
import { PLATFORM_TYPE } from '../utilities/enums';

function executeCMakeSync(command: string, options: ExecOptions, terminal: PseudoTerminal): Promise<void> {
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

export async function runCMakeSync(extContext: ExtensionValueContext, profile: Profile, toolchain: Toolchain) {
   profile = fixConfiguration(profile);

   let buildPath: string | null = extractBuildPath(profile.cmakeOptions);

   if (!buildPath) {
      buildPath = profile.buildDirectory || (profile.buildType ? `build-${profile.buildType.toLowerCase()}` : 'build');
   }
   buildPath = resolvePath(extContext, buildPath);

   if (!buildPath) {
      vscode.window.showErrorMessage("Build path undefined.");
      extContext.console.log('error', "Build path undefined.");
      throw new Error("[Error] Build path undefined.");
   }

   const projectPath = extContext.projectFolder.uri.fsPath;
   const cmakeExecutable = toolchain.cmake || 'cmake';
   const buildType = profile.buildType ? `-DCMAKE_BUILD_TYPE=${profile.buildType}` : '';
   const buildTool = toolchain.buildTool ? `-DCMAKE_MAKE_PROGRAM=${toolchain.buildTool}` : '';
   const cCompiler = toolchain.ccompiler ? `-DCMAKE_C_COMPILER=${toolchain.ccompiler}` : '';
   const cppCompiler = toolchain.cppcompiler ? `-DCMAKE_CXX_COMPILER=${toolchain.cppcompiler}` : '';
   const linkerExec = toolchain.linker ? `-DCMAKE_LINKER=${toolchain.linker}` : '';

   const buildToolType = toolchain.buildTool ? detectGeneratorFromBuildTool(toolchain.buildTool) : '';
   const generatorValue = profile.generator || buildToolType;
   const generator = generatorValue ? `-G "${generatorValue}"` : '';

   const sourceFlag = '-S .';
   const buildFlag = `-B ${buildPath}`;

   const formaterdFlagListP = formatFlagList(profile.cmakeOptions);
   const formaterdFlagListT = formatFlagList(toolchain.cmakeOptions);

   const cmakeOpStr = [
      formaterdFlagListT || [],
      formaterdFlagListP || []
   ].filter(Boolean).join(' ');

   const relativePath = path.relative(projectPath, buildPath);

   const terminalId = `cmake-sync-${buildPath}`;
   let syncTerminalContainer: ManagedTerminal | undefined = extContext.terminalMrg.getTerminal(terminalId);
   if(!syncTerminalContainer) {
      syncTerminalContainer = extContext.terminalMrg.createTerminal(`CMake-Sync * ${relativePath}`, terminalId);
   }
   
   const syncTerminal = syncTerminalContainer.terminal;
   await syncTerminal.waitForAllTasks();
   syncTerminal.clear();
   syncTerminal.show(true);
   using guard = new TerminalLockGuard(syncTerminal);
   
   const environmentScript = toolchain.environmentScript?.trim();
   let scriptStruct: { env: NodeJS.ProcessEnv; script: string } | null = extContext.toolchainsEnv.get(toolchain.name) ?? null;
   if (!environmentScript) {
      scriptStruct = null;
      extContext.toolchainsEnv.delete(toolchain.name);
   } else if (scriptStruct?.script !== environmentScript) {
      syncTerminal.writeInfo(`[Environment] Configuring script ${environmentScript}`);
      scriptStruct = { env: await getEnvironment(environmentScript), script: environmentScript };
      extContext.toolchainsEnv.set(toolchain.name, scriptStruct);
   }
   const scriptEnv = scriptStruct?.env ?? null;

   syncTerminal.writeInfo(`[CMake] Configuring in ${projectPath}...`);

   const cmakeCommandList = [
      cmakeExecutable,
      cmakeOpStr.includes('-DCMAKE_BUILD_TYPE') ? '' : buildType,
      cmakeOpStr.includes('-DCMAKE_MAKE_PROGRAM') ? '' : buildTool,
      cmakeOpStr.includes('-DCMAKE_C_COMPILER') ? '' : cCompiler,
      cmakeOpStr.includes('-DCMAKE_CPP_COMPILER') ? '' : cppCompiler,
      cmakeOpStr.includes('-DCMAKE_LINKER') ? '' : linkerExec,
      cmakeOpStr.includes('-B') ? '' : buildFlag,
      cmakeOpStr.includes('-G') ? '' : generator,
      cmakeOpStr.includes('-S') ? '' : sourceFlag,
      cmakeOpStr.includes('-B') ? '' : buildFlag,
      cmakeOpStr,
      '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON'
   ];
   const cmakeCmd = cmakeCommandList.filter(Boolean).join(' ');

   const env = {
      ...process.env,
      ...scriptEnv,
      ...(profile.environment || {}),
      PATH: [
         toolchain.toolsetFolder,
         getEnvValue(profile.environment || {}, 'PATH'),
         getEnvValue(scriptEnv, 'PATH'),
         getEnvValue(process.env, 'PATH')
      ].filter(Boolean).join(extContext.platform === PLATFORM_TYPE.windows ? ';' : ':')
   };

   const options: ExecOptions = {
      cwd: projectPath,
      env: env
   };

   syncTerminal.writeInfo(`creating V1 Query files in build directory: ${buildPath}`);
   syncTerminal.writeInfo(`executed cmake command: ${cmakeCmd}`);

   await createCodeModelV1Query(buildPath);

   await executeCMakeSync(cmakeCmd, options, syncTerminal);

   syncTerminal.writeSuccess('CMake finished successfully.');
   syncTerminal.writeInfo("parse file API");

   const profileConfigurations = await parseCMakeFileApiReply(extContext, buildPath) ?? undefined;
   const buildToolCompilerEnv = getCMakeCompilerInfo(extContext, buildPath) ?? undefined;

   if(profileConfigurations || buildToolCompilerEnv || buildPath) {
      extContext.profileInfoMap.set(profile.name, {
         profileConfigurations: profileConfigurations,
         compilerEnv: buildToolCompilerEnv,
         buildPath: buildPath
      });
   } else {
      extContext.profileInfoMap.delete(profile.name);
   }
   extContext.console.log('info', "Succesful api reply parse");
   await updateCompileCommands(extContext, profile.name);
}