import * as vscode from 'vscode';
import { RunDebugConfig } from '../../utilities/extensionInterfaces';
import { ExtensionValueContext } from '../../utilities/extensionContext';

export async function debugWithC_CPP(extContext: ExtensionValueContext, config: RunDebugConfig, msvc: boolean, envArray: {name: string; value: string;}[], breakpoints: vscode.Breakpoint[]) {
   let dbgConfig: vscode.DebugConfiguration;
   if(msvc) {
      const cppvsConfig: vscode.DebugConfiguration = {
         name: `Debug ${config.name}`,
         type: 'cppvsdbg',
         request: 'launch',
         program: config.executable,
         args: config.programArgs ?? [],
         cwd: config.cwd,
         console: config.runExternal ? 'externalTerminal' : 'integratedTerminal',
         environment: envArray,

         stopAtEntry: config.debugOptions?.stopAtEntry ?? false,
         sourceFileMap: config.debugOptions?.sourceMappings ?? undefined,
         logging: config.debugOptions ? {
            engineLogging: config.debugOptions?.logEngine ?? undefined,
            trace: config.debugOptions?.logTrace ?? undefined,
            traceResponse: config.debugOptions?.logTraceResponse ?? undefined,
         } : undefined
      };
      dbgConfig = cppvsConfig;
   } else {
      const setupCommands: {
         text: string;
         description?: string;
         ignoreFailures?: boolean;
      }[] = [];

      if(config.debugOptions?.prettyPrinting ?? true) {
         setupCommands.push({
            text: "-enable-pretty-printing",
            ignoreFailures: true
         });
      }

      if(config.debugOptions?.disableASLR ?? false) {
         setupCommands.push({
            text: "interpreter-exec console \"set disable-randomization on\"",
            ignoreFailures: true
         });
      }


      const cppdbgConfig: vscode.DebugConfiguration = {
         name: `Debug ${config.name}`,
         type: 'cppdbg',
         request: 'launch',
         program: config.executable,
         args: config.programArgs ?? [],
         cwd: config.cwd,
         externalConsole: config.runExternal ? 'true' : undefined,
         environment: envArray,

         stopAtEntry: config.debugOptions?.stopAtEntry ?? false,
         sourceFileMap: config.debugOptions?.sourceMappings ?? undefined,
         setupCommands: setupCommands,
         logging: config.debugOptions ? {
            engineLogging: config.debugOptions?.logEngine ?? undefined,
            trace: config.debugOptions?.logTrace ?? undefined,
            traceResponse: config.debugOptions?.logTraceResponse ?? undefined,
         } : undefined
      };
      dbgConfig = cppdbgConfig;
   }
   

   const success = await extContext.breakpointMrg.launch(extContext.projectFolder, dbgConfig, breakpoints);
   if (success) {
      setTimeout(() => {
         vscode.window.activeTerminal?.show(true);
      }, 1000);
   } else {
      vscode.window.showErrorMessage('Failed to start debugger');
      extContext.console.log('error', 'Failed to start debugger');
   }
}