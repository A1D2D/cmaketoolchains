import * as vscode from 'vscode';
import { RunDebugConfig } from '../../utilities/extensionInterfaces';
import { ExtensionValueContext } from '../../utilities/extensionContext';

export async function debugWithLLDB(extContext: ExtensionValueContext, config: RunDebugConfig, envObj: { [key: string]: string }, breakpoints: vscode.Breakpoint[]) {
   const dbgConfig: vscode.DebugConfiguration = {
      type: 'lldb',
      request: 'launch',
      name: `Debug ${config.name}`,
      program: config.executable,
      args: config.programArgs ?? [],
      cwd: config.cwd,
      terminal: config.runExternal ? 'external' : undefined,
      console: config.runExternal ? 'externalTerminal' : undefined,
      env: envObj,
      stopOnEntry: config.debugOptions?.stopAtEntry ?? false,
      sourceMap: config.debugOptions?.sourceMappings ?? undefined
   };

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