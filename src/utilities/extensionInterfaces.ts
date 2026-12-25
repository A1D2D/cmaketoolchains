import * as vscode from 'vscode';

export interface Profile {
   name: string; // Profile name (e.g., Debug)
   platform?: string; //Platform type: all, windows ect
   buildType: string; // CMAKE_BUILD_TYPE value
   toolchain: string; // Toolchain name to use
   generator: string; // CMake generator (e.g. Ninja, Unix Makefiles)
   cmakeOptions?: string[]; // Extra CMake command line options
   buildDirectory?: string; // Build output directory path
   buildOptions?: string[]; // Flags for the build step (e.g. -j 14)
   environment?: { [key: string]: string }; // Additional environment variables for the build
}

export interface Toolchain {
   name: string; // Name of the toolchain
   platform?: string; //Platform type: all, windows ect
   environmentScript?: string; //A executable that configures the environment for both run and configuration with args
   toolsetFolder: string; // Path to the toolset folder
   cmake: string; // Path to the CMake executable
   buildTool: string; // Path to the build tool executable
   ccompiler: string; // Path to the C compiler executable
   cppcompiler: string; // Path to the C++ compiler executable
   linker?: string;
   debugger?: string;
   cmakeOptions?: string[];
}

export interface BuildTarget {
   name: string;
   artifacts: string[] | null;
   type: string | null;
   projectIndex: number;
}

export interface ExtensionAvailability {
   codeLldb: boolean;
   cppTools: boolean;
   clangd: boolean;
}

export interface DebugBreakpoint {
   enabled?: boolean;
   type: "source" | "function";
}

export interface SourceDebugBreakpoint extends DebugBreakpoint {
   type: "source";
   file: string;
   line: number;
   condition?: string;
   hitCondition?: string;
   logMessage?: string;
}

export interface FunctionDebugBreakpoint extends DebugBreakpoint {
   type: "function";
   name: string;
   condition?: string;
   hitCondition?: string;
}

export type DebugBreakpointConfig =
   | SourceDebugBreakpoint
   | FunctionDebugBreakpoint;


export interface DebugOptions {
   prettyPrinting?: boolean;
   disableASLR?: boolean;
   stopAtEntry?: boolean;
   logEngine?: boolean;
   logTrace?: boolean;
   logTraceResponse?: boolean;
   sourceMappings?: Record<string, string>;
   breakpoints?: DebugBreakpointConfig[];
}

export interface RunDebugConfig extends vscode.DebugConfiguration {
   platform?: string;
   target: string;
   executable?: string;
   programArgs?: string[];
   cwd?: string;
   environment?: { [key: string]: string };
   runExternal?: boolean;
   debugger?: string;
   debugOptions?: DebugOptions;
}

export function isRunDebugConfig(config: vscode.DebugConfiguration): config is RunDebugConfig {
   return config.type === "cmake-toolchains"
      && typeof config.target === "string";
}

export interface QuickPickWithHiden extends vscode.QuickPickItem {
   navigation?: string | null;
   value?: string | null;
   type?: number | null;
}

export interface RunInstance {
   id: number;
   running: boolean;
   execution?: vscode.TaskExecution;
}

export interface SelectedItems {
   type: number | null;
   profile: string | null;
   config: string | null;
   target: string | null;
}

export interface BuildToolCompilerEnv {
   compilerId?: string;
   compilerPath?: string;
}

export interface ProifleInfo {
   compilerEnv?: BuildToolCompilerEnv;
   profileConfigurations?: Map<string, BuildTarget[]>;
   buildPath?: string;
}