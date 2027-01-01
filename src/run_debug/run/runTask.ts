import * as vscode from 'vscode';
import { ExtensionValueContext } from "../../utilities/extensionContext";
import { Profile, RunDebugConfig, RunInstance, Toolchain } from '../../utilities/extensionInterfaces';
import { getEnvValue } from '../../utilities/general';
import { getEnvironment } from '../../syncProfile/fixConfiguration';
import { PLATFORM_TYPE } from '../../utilities/enums';

export class TaskMannager {
   public runInstances: Map<string, RunInstance[]>;

   constructor(context: vscode.ExtensionContext) {
      this.runInstances = new Map<string, RunInstance[]>();

      const subscription = vscode.tasks.registerTaskProvider("cmaketoolchains-run", {
         provideTasks() {
            return [];
         },

         resolveTask(task) {
            return task;
         }
      });
      context.subscriptions.push(subscription);
   }

   async onTaskEnded(e: vscode.TaskProcessEndEvent) {
      for (const instances of this.runInstances.values()) {
         for (const instance of instances) {
            if (instance.execution === e.execution) {
               instance.running = false;
               instance.execution = undefined;
               return;
            }
         }
      }
   }

   getDisplayName(name: string, id: number) {
      return id === 1 ? name : `${name} #${id}`;
   }

   getInstance(name: string): RunInstance {
      let instances = this.runInstances.get(name);

      if (!instances) {
         instances = [];
         this.runInstances.set(name, instances);
      }

      let instance = instances.find(x => !x.running);

      if (!instance) {
         instance = {
            id: instances.length + 1,
            running: false
         };

         instances.push(instance);
      }

      instance.running = true;

      return instance;
   }

   public async launchTask(extContext: ExtensionValueContext, config: RunDebugConfig, profile: Profile, toolchain: Toolchain) {
      if(!config.executable) {
         console.log("Error executeable not avaliable for launch");
         return;
      }

      const instance = this.getInstance(config.name);

      const task = new vscode.Task(
         {
            type: "cmaketoolchains-run",
            instanceId: `id-${config.name}-${instance.id}`
         },
         vscode.TaskScope.Workspace,
         `Run ${this.getDisplayName(config.name, instance.id)}`,
         "cmaketoolchains"
      );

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

      const options: vscode.ProcessExecutionOptions = {
         cwd: config.cwd,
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
      };

      task.execution = new vscode.ProcessExecution(
         config.executable,
         config.programArgs || [],
         options
      );

      task.presentationOptions = {
         clear: true,
         panel: vscode.TaskPanelKind.Shared
      };

      const execution = await vscode.tasks.executeTask(task);

      instance.running = true;
      instance.execution = execution;
   }
}