import * as vscode from 'vscode';

export class ConsoleOutput {
   private channel: vscode.OutputChannel;

   constructor(name: string) {
      this.channel = vscode.window.createOutputChannel(name);
   }

   log(level: 'debug' | 'info' | 'warn' | 'error', message: string) {
      switch (level) {
         case 'debug':
            this.channel.appendLine(`[DEBUG] ${message}`);
            break;
         case 'info':
            this.channel.appendLine(`[INFO]  ${message}`);
            break;
         case 'warn':
            this.channel.appendLine(`[WARN]  ${message}`);
            break;
         case 'error':
            this.channel.appendLine(`[ERROR] ${message}`);
            break;
      }
   }

   info(message: string) {
      this.log('info', message);
   }

   debug(message: string) {
      this.log('debug', message);
   }

   warn(message: string) {
      this.log('warn', message);
   }

   error(message: string) {
      this.log('error', message);
   }
}