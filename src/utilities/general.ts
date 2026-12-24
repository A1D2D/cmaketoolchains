import { execFileSync } from 'child_process';
import * as vscode from 'vscode';
import path from 'path';
import { BuildTarget, Toolchain } from './extensionInterfaces';
import { ExtensionValueContext } from './extensionContext';
import { PLATFORM_TYPE } from './enums';

function isRunningAsAdmin(): boolean {
   try {
      const result = execFileSync(
         'powershell.exe',
         [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            '[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
         ],
         { encoding: 'utf8', timeout: 3000 }
      );

      return result.trim().toLowerCase() === 'true';
   } catch {
      return false;
   }
}

export function isElevated(): boolean {
   if (process.platform === 'win32') {
      return isRunningAsAdmin();
   }

   return process.geteuid?.() === 0;
}

export function resolvePath(extContext: ExtensionValueContext, p: string): string {
   return path.isAbsolute(p) ? p : path.join(extContext.projectFolder.uri.fsPath, p);
}

export function sortTargetsByIndexAndType(targets: BuildTarget[]): BuildTarget[] {
   const typeOrder: Record<string, number> = {
      executable: 1,
      static_library: 2,
      dynamic_library: 2,
      utility: 3
   };

   return targets.sort((a, b) => {
      const indexDiff = a.projectIndex - b.projectIndex;
      if (indexDiff !== 0) {
         return indexDiff;
      }

      const typeA = typeOrder[a.type?.toLowerCase() ?? ""] ?? 99;
      const typeB = typeOrder[b.type?.toLowerCase() ?? ""] ?? 99;

      return typeA - typeB;
   });
}

export function queryLaunchConfigurations(extContext: ExtensionValueContext): vscode.DebugConfiguration[] {
   const launchConfig = vscode.workspace.getConfiguration("launch", extContext.projectFolder.uri);

   const configurations = launchConfig.inspect<vscode.DebugConfiguration[]>("configurations");

   const workspaceConfigs = configurations?.workspaceFolderValue ?? [];
   const projectConfigs = configurations?.workspaceValue ?? [];
   const globalConfigs = configurations?.globalValue ?? [];

   const allConfigs = new Map<string, vscode.DebugConfiguration>();

   for (const config of globalConfigs) {
      if (config.name) { allConfigs.set(config.name, config); }
   }

   for (const config of projectConfigs) {
      if (config.name) { allConfigs.set(config.name, config); }
   }

   for (const config of workspaceConfigs) {
      if (config.name) { allConfigs.set(config.name, config); }
   }

   const launchConfigurations = [...allConfigs.values()];
   return launchConfigurations;
}

export function getEnvValue(env: NodeJS.ProcessEnv | null, name: string): string | undefined {
   const key = Object.keys(env ?? {}).find(
      key => key.toLowerCase() === name.toLowerCase()
   );

   return key ? env?.[key] : undefined;
}

type EnvMap = { [key: string]: string | undefined };

export function getEnv(scriptEnv: EnvMap | null, profile: { environment?: EnvMap }, config: { environment?: EnvMap }, toolchain: { toolsetFolder?: string }, extContext: { platform: string }): { [key: string]: string } {

   const mergedEnv = {
      ...scriptEnv,
      ...process.env,
      ...(profile.environment || {}),
      ...(config.environment || {}),
      PATH: [
         toolchain.toolsetFolder,
         getEnvValue(scriptEnv, 'PATH'),
         getEnvValue(process.env, 'PATH')
      ].filter(Boolean).join(extContext.platform === PLATFORM_TYPE.windows ? ';' : ':')
   };
   return mergedEnv;
}

export function getEnvArray(scriptEnv: EnvMap | null, profile: { environment?: EnvMap }, config: { environment?: EnvMap }, toolchain: { toolsetFolder?: string }, extContext: { platform: string }) {
   const env = getEnv(scriptEnv, profile, config, toolchain, extContext);
   return Object.entries(env).map(([name, value]) => ({
      name, value: String(value)
   }));
}