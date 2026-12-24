import * as vscode from "vscode";
import { DebugBreakpointConfig } from "../../utilities/extensionInterfaces";

export class BreakpointManager {
   private _pendingBreakpoints: vscode.Breakpoint[][] = [];
   private _sessionBreakpoints = new Map<string, vscode.Breakpoint[]>();

   constructor(context: vscode.ExtensionContext) {
      context.subscriptions.push(
         vscode.debug.onDidStartDebugSession(session => {
            const breakpoints = this._pendingBreakpoints.shift();

            if (breakpoints){
               this._sessionBreakpoints.set(session.id, breakpoints);
            }
         }),

         vscode.debug.onDidTerminateDebugSession(session => {
            const breakpoints = this._sessionBreakpoints.get(session.id);

            if (breakpoints) {
               vscode.debug.removeBreakpoints(breakpoints);
               this._sessionBreakpoints.delete(session.id);
            }
         })
      );
   }

   async launch(folder: vscode.WorkspaceFolder | undefined, config: vscode.DebugConfiguration, breakpoints: vscode.Breakpoint[]): Promise<boolean> {
      vscode.debug.addBreakpoints(breakpoints);
      this._pendingBreakpoints.push(breakpoints);

      const success = await vscode.debug.startDebugging(folder, config);

      if (!success) {
         const index = this._pendingBreakpoints.indexOf(breakpoints);

         if (index !== -1){
            this._pendingBreakpoints.splice(index, 1);
         }

         vscode.debug.removeBreakpoints(breakpoints);
      }

      return success;
   }
}

export function createBreakpoints(configs: DebugBreakpointConfig[], workspaceFolder?: vscode.WorkspaceFolder): vscode.Breakpoint[] {
   const breakpoints: vscode.Breakpoint[] = [];

   for (const config of configs) {
      if (config.enabled === false) {
         continue;
      }

      switch (config.type) {
         case "source": {
            if (config.line < 1) {
               continue;
            }

            const file = config.file.replace(
               "${workspaceFolder}",
               workspaceFolder?.uri.fsPath ?? ""
            );

            breakpoints.push(
               new vscode.SourceBreakpoint(
                  new vscode.Location(
                     vscode.Uri.file(file),
                     new vscode.Position(config.line - 1, 0)
                  ),
                  true,
                  config.condition,
                  config.hitCondition,
                  config.logMessage
               )
            );
            break;
         }

         case "function": {
            breakpoints.push(
               new vscode.FunctionBreakpoint(
                  config.name,
                  true,
                  config.condition,
                  config.hitCondition
               )
            );
            break;
         }
      }
   }

   return breakpoints;
}