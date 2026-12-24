import * as vscode from "vscode";

export class PseudoTerminal {
   public terminal: vscode.Terminal;
   private emitter = new vscode.EventEmitter<string>();

   private opened = false;
   private pendingMessages: string[] = [];
   private taskCount: number = 0;

   constructor(name: string) {
      const pty: vscode.Pseudoterminal = {
         onDidWrite: this.emitter.event,

         open: () => {
            this.opened = true;

            this.clear();

            // Flush messages that arrived before open()
            for (const msg of this.pendingMessages) {
               this.emitter.fire(msg);
            }

            this.pendingMessages = [];
         },

         close: () => {}
      };

      this.terminal = vscode.window.createTerminal({
         name,
         pty
      });
   }

   private send(text: string) {
      if (this.opened) {
         this.emitter.fire(text);
      } else {
         this.pendingMessages.push(text);
      }
   }

   public use() {
      this.taskCount++;
   }

   public release(): void {
      if (this.taskCount <= 0) {
         throw new Error("PseudoTerminal usage count underflow");
      }

      this.taskCount--;

      if (this.taskCount === 0) {
         this.onUnused();
      }
   }

   private onUnused(): void {
   }

   public async waitForAllTasks(): Promise<void> {
      return new Promise((resolve) => {
         const check = () => {
            if (this.taskCount === 0) {
               resolve();
            } else {
               setTimeout(check, 50);
            }
         };
         
         check();
      });
   }

   public isReady(): boolean {
      return this.taskCount === 0;
   }

   public getTaskCount(): number {
      return this.taskCount;
   }

   public writeError(message: string) {
      this.write(`\x1b[1;31m[Error] ${message}\x1b[0m\r\n`);
   }

   public writeSuccess(message: string) {
      this.write(`\x1b[1;32m[Success] ${message}\x1b[0m\r\n`);
   }

   public writeInfo(message: string) {
      this.write(`\x1b[34m[Info] ${message}\x1b[0m\r\n`);
   }

   public writeWarrning(message: string) {
      this.write(`\x1b[1;33m[Warning] ${message}\x1b[0m\r\n`);
   }

   public write(text: string) {
      this.send(text.replace(/\n/g, "\r\n"));
   }

   public clear() {
      this.write("\x1b[2J\x1b[H");
   }

   public show(show: boolean) {
      this.terminal.show(show);
   }

   public dispose() {
      this.terminal.dispose();
      this.emitter.dispose();
      this.pendingMessages = [];
   }
}

export class TerminalLockGuard implements vscode.Disposable {
   private disposed = false;

   constructor(private readonly terminal: PseudoTerminal) {
      terminal.use();
   }

   public dispose(): void {
      if (this.disposed) {
         return;
      }

      this.disposed = true;
      this.terminal.release();
   }

   public [Symbol.dispose](): void {
      this.dispose();
   }
}

export interface TerminalKey {
   readonly id: string;
   readonly instance?: number;
};

export interface ManagedTerminal {
   readonly key: TerminalKey;
   readonly terminal: PseudoTerminal;
}

export class PsudoTerminalManager {
   private terminals: ManagedTerminal[] = [];

   constructor(context: vscode.ExtensionContext) {
      const onCloseEvent = vscode.window.onDidCloseTerminal((terminal) => {
         this.onTerminalClosed(terminal);
      });

      const onDisposeEvent = { dispose: () => this.dispose() };

      context.subscriptions.push(
         onCloseEvent,
         onDisposeEvent
      );
   }

   public createTerminal(name: string, id: string, instance?: number): ManagedTerminal {
      instance ??= this.getNextAvailableInstance(id);

      if (!Number.isInteger(instance) || instance < 0) {
         throw new Error(`Invalid terminal instance: ${instance}`);
      }

      const managedTerminal: ManagedTerminal = {
         key: {id, instance},
         terminal: new PseudoTerminal(name)
      };

      this.terminals.push(managedTerminal);

      return managedTerminal;
   }

   public getNextAvailableInstance(id: string): number {
      const usedInstances = new Set(
         this.terminals .filter(t => t.key.id === id).map(t => t.key.instance)
      );

      let instance = 0;

      while (usedInstances.has(instance)) {
         instance++;
      }

      return instance;
   }

   public getTerminal(id: string, instance: number = 0): ManagedTerminal | undefined {
      return this.terminals.find(t =>
         t.key.id === id && t.key.instance === instance
      );
   }

   public getTerminals(): readonly ManagedTerminal[] {
      return Array.from(this.terminals.values());
   }

   public disposeTerminal(id: string, instance: number = 0): void {
      const index = this.terminals.findIndex(t =>
         t.key.id === id && t.key.instance === instance
      );

      if (index === -1) {
         return;
      }

      const [managed] = this.terminals.splice(index, 1);
      managed.terminal.dispose();
   }

   private onTerminalClosed(terminal: vscode.Terminal): void {
      const index = this.terminals.findIndex(
         t => t.terminal.terminal === terminal
      );

      if (index !== -1) {
         this.terminals.splice(index, 1);
      }
   }

   public dispose(): void {
      const terminals = this.terminals;
      this.terminals = [];

      for (const managed of terminals) {
         managed.terminal.dispose();
      }
   }
}