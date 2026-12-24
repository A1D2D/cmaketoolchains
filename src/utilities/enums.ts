export const EXTENSION_IDS = {
   codeLldb: 'vadimcn.vscode-lldb',
   cpptools: 'ms-vscode.cpptools',
   clangd: 'llvm-vs-code-extensions.vscode-clangd',
} as const;

export const TARGET_TYPE = {
   standardTarget: 0,
   standardConfig: 1,
   launchConfig: 2
} as const;

export const DEBUGGER_TYPE = {
   llbd: 'llbd',
   cpp_auto: 'cpp',
   cpp_vs: 'cppvsdbg',
   cpp_dbg: 'cppdbg'
} as const;

export const PLATFORM_TYPE = {
   windows: 'windows',
   linux: 'linux',
   macos: 'macos'
} as const;