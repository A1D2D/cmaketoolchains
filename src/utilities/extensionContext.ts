import * as vscode from 'vscode';
import { BuildTarget, ExtensionAvailability, isRunDebugConfig, Profile, ProifleInfo, RunDebugConfig, SelectedItems, Toolchain } from './extensionInterfaces';
import { PsudoTerminalManager } from './terminalManager';
import { isCMakeWorkspace } from '../cmakeTools/generalUtilities';
import { EXTENSION_IDS, TARGET_TYPE } from './enums';
import { TaskMannager as TaskManager } from '../run_debug/run/runTask';
import { BreakpointManager } from '../run_debug/debug/breakpointManager';
import { queryLaunchConfigurations } from './general';
import { LaunchConfigurationManager } from './launchConfigManager';
import { ConsoleOutput } from './outputConsole';

export class ExtensionValueContext {
   private _projectFolder: vscode.WorkspaceFolder | null;
   private _isCMakeProject = false;
   private _isTargetRunable = true;
   private _toolchains: Toolchain[] = [];
   private _profiles: Profile[] = [];
   private _selected: SelectedItems;
   public profileInfoMap: Map<string, ProifleInfo>;
   public toolchainsEnv: Map<string, {env: NodeJS.ProcessEnv, script: string}>;
   private _context: vscode.ExtensionContext;
   private _platform: string = '';
   private _elevated: boolean = false;
   private _avaliableExtensions: ExtensionAvailability = {codeLldb: false, cppTools: false, clangd: false};
   private _terminalMrg: PsudoTerminalManager;
   private _taskMrg: TaskManager;
   private _breakpointMrg: BreakpointManager;
   private _launchConfigMrg: LaunchConfigurationManager | null = null;
   private _console: ConsoleOutput;

   constructor(context: vscode.ExtensionContext, projectFolder: vscode.WorkspaceFolder | null) {
      this._context = context;
      this._projectFolder = projectFolder;
      this._terminalMrg = new PsudoTerminalManager(context);
      this._taskMrg = new TaskManager(context);
      this._breakpointMrg = new BreakpointManager(context);
      this._console = new ConsoleOutput('CMakeToolchains');
      this._console.log('info', "CMakeToolchains Output");
      if(projectFolder) {
         this._launchConfigMrg = new LaunchConfigurationManager(projectFolder, context);
      }
      this.profileInfoMap = new Map<string, ProifleInfo>();
      this.toolchainsEnv = new Map<string, {env: NodeJS.ProcessEnv, script: string}>();
      this._selected = {
         type: null,
         profile: null,
         config: null,
         target: null,
      };
   }

   public get projectFolder(): vscode.WorkspaceFolder {
      return this._projectFolder!;
   }

   public get isProjecteValid(): boolean {
      return this._projectFolder !== null;
   }

   public get isCMakeProject() {
      return this.isProjecteValid && this._isCMakeProject;
   }

   public getTargets() : BuildTarget[] | null {
      const profileName = this.selected.profile;
      const configName = this.selected.config;
      if(!profileName) {
         return null;
      }
      this.loadProfiles();
      const profile = this.profiles.find(p => p.name === profileName);
      if(!profile) {
         return null;
      }

      const toolchainName = profile.toolchain;
      this.loadToolchains();
      const toolchain = this.toolchains.find(tc => tc.name === toolchainName);
      if (!toolchain) {
         return null;
      }

      let profileInfo: ProifleInfo | null = this.profileInfoMap.get(profileName) || null;

      if(!profileInfo) {
         return null;
      }

      let targets = configName ? profileInfo.profileConfigurations?.get(configName) : profileInfo.profileConfigurations?.values().next().value;
      
      if(!targets) {
         return null;
      }

      return targets;
   }

   private async isTargetRunable(): Promise<boolean | null> {
      let targetName: string | null = null;
      let launchConfig: RunDebugConfig | null = null;
      if(this.selected.type === TARGET_TYPE.launchConfig) {
         const launchConfigurations = queryLaunchConfigurations(this).filter(isRunDebugConfig);
         launchConfig = launchConfigurations.find(cfg => cfg.name === this.selected.target) ?? null;
         targetName = launchConfig?.target ?? null;
      } else {
         targetName = this.selected.target;
      }

      const profileName = this.selected.profile;
      const configName = this.selected.config;
      if(!profileName) {
         return null;
      }
      this.loadProfiles();
      const profile = this.profiles.find(p => p.name === profileName);
      if(!profile) {
         return null;
      }

      const toolchainName = profile.toolchain;
      this.loadToolchains();
      const toolchain = this.toolchains.find(tc => tc.name === toolchainName);
      if (!toolchain) {
         return null;
      }

      let profileInfo: ProifleInfo | null = this.profileInfoMap.get(profileName) || null;

      if(!profileInfo) {
         return null;
      }

      let targets = configName ? profileInfo.profileConfigurations?.get(configName) : profileInfo.profileConfigurations?.values().next().value;
      
      if(!targets) {
         return null;
      }
   
      const target = targets.find(target => target.name === targetName);
   
      if(!target) {
         return null;
      }

      if(!target.artifacts || target.artifacts.length === 0 || !target.type) {
         return null;
      }
   
      if (target.type.toLowerCase() === 'executable') {
         return true;
      } else {
         return false;
      }
   }

   async updateRunableTarget() {
      this.loadSelected();
      this._isTargetRunable = await this.isTargetRunable() ?? true;

      await this.updateCMakeContext();
   }

   async updateCMakeContext() {
      const isCMake = await isCMakeWorkspace(this._projectFolder!);
      this._isCMakeProject = isCMake;
      await vscode.commands.executeCommand('setContext', 'isCmakeProject', isCMake);
      await vscode.commands.executeCommand('setContext', 'isTargetRunable', isCMake && this._isTargetRunable);
   }

   public get toolchains(): Toolchain[] {
      return this._toolchains.filter((toolchain) => {
         const p = toolchain.platform?.toLowerCase();
         return !p || p === 'all' || p === this._platform.toLowerCase();
      });
   }
   public get allToolchains(): Toolchain[] {
      return this._toolchains;
   }
   public set toolchains(value: Toolchain[]) {
      this._toolchains = value;
   }
   public loadToolchains() {
      const config = vscode.workspace.getConfiguration('cmaketoolchains');
		this._toolchains = config.get<Toolchain[]>('cmakeToolchains', []);
   }
   public async saveToolchains() {
      const config = vscode.workspace.getConfiguration('cmaketoolchains');
      await config.update('cmakeToolchains', this._toolchains, vscode.ConfigurationTarget.Global);
   }
   
   public get profiles(): Profile[] {
      return this._profiles.filter((profile) => {
         const p = profile.platform?.toLowerCase();
         return !p || p === 'all' || p === this._platform.toLowerCase();
      });
   }
   public get allProfiles(): Profile[] {
      return this._profiles;
   }
   public set profiles(value: Profile[]) {
      this._profiles = value;
   }
   public loadProfiles() {
      const config = vscode.workspace.getConfiguration('cmaketoolchains', this._projectFolder!.uri);
		this._profiles = config.get<Profile[]>('cmakeProfiles', []);
   }
   public async saveProfiles() {
      const config = vscode.workspace.getConfiguration('cmaketoolchains', this._projectFolder!.uri);
      await config.update('cmakeProfiles', this._profiles, vscode.ConfigurationTarget.Workspace);
   }

   public get selected(): SelectedItems {
      return this._selected;
   }
   public set selected(value: SelectedItems) {
      this._selected = value;
   }

   public loadSelected() {
      const config = vscode.workspace.getConfiguration('cmaketoolchains',this._projectFolder!.uri);
      const selected = config.get<Partial<SelectedItems>>('cmakeSelected', {});

      this._selected = {
         type: selected.type ?? null,
         profile: selected.profile ?? null,
         config: selected.config ?? null,
         target: selected.target ?? null
      };
   }

   public async saveSelected() {
      const selected = Object.fromEntries(Object.entries(this._selected).filter(([_, value]) => value !== null));

      const config = vscode.workspace.getConfiguration('cmaketoolchains',this._projectFolder!.uri);
      await config.update('cmakeSelected', selected, vscode.ConfigurationTarget.Workspace);
   }

   public get context(): vscode.ExtensionContext {
      return this._context;
   }
   public set context(value: vscode.ExtensionContext) {
      this._context = value;
   }

   public get platform(): string {
      return this._platform;
   }
   public set platform(value: string) {
      this._platform = value;
   }

   public get elevated(): boolean {
      return this._elevated;
   }
   public set elevated(value: boolean) {
      this._elevated = value;
   }

   public get terminalMrg(): PsudoTerminalManager {
      return this._terminalMrg;
   }
   public set terminalMrg(value: PsudoTerminalManager) {
      this._terminalMrg = value;
   }

   public get taskMrg(): TaskManager {
      return this._taskMrg;
   }
   public set taskMrg(value: TaskManager) {
      this._taskMrg = value;
   }

   public get breakpointMrg(): BreakpointManager {
      return this._breakpointMrg;
   }
   public set breakpointMrg(value: BreakpointManager) {
      this._breakpointMrg = value;
   }

   public get launchConfigMrg(): LaunchConfigurationManager {
      return this._launchConfigMrg!;
   }
   public set launchConfigMrg(value: LaunchConfigurationManager) {
      this._launchConfigMrg = value;
   }

   public get console(): ConsoleOutput {
      return this._console;
   }
   public set console(value: ConsoleOutput) {
      this._console = value;
   }

   public get availableExtensions(): ExtensionAvailability {
      return this._avaliableExtensions;
   }
   
   public updateAvaliableExtensions() {
      this._avaliableExtensions = {
         codeLldb: Boolean(vscode.extensions.getExtension(EXTENSION_IDS.codeLldb)),
         cppTools: Boolean(vscode.extensions.getExtension(EXTENSION_IDS.cpptools)),
         clangd: Boolean(vscode.extensions.getExtension(EXTENSION_IDS.clangd))
      };
      console.log(`avaliable plugins: codeLldb: ${this._avaliableExtensions.codeLldb}, cpptools: ${this._avaliableExtensions.cppTools}, clangd: ${this._avaliableExtensions.clangd}`);
   }

   public cleanup() {
		this._terminalMrg.dispose();
	}
}