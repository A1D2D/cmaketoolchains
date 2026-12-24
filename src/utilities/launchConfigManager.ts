import * as vscode from "vscode";
import { createScanner, findNodeAtLocation, getNodeValue, Node, parseTree, ParseError, printParseErrorCode } from "jsonc-parser";
import { RunDebugConfig } from "./extensionInterfaces";

type Path = (string | number)[];

const EMPTY_FILE = `{\n    "version": "0.2.0",\n    "configurations": []\n}\n`;

export class LaunchConfigurationManager {
   private readonly uri: vscode.Uri;
   private readonly types: Set<string>;

   constructor(projectFolder: vscode.WorkspaceFolder, context: vscode.ExtensionContext) {
      this.uri = vscode.Uri.joinPath(projectFolder.uri, ".vscode", "launch.json");
      // "Your" configurations are those whose type is declared in contributes.debuggers
      const debuggers: { type: string }[] = context.extension.packageJSON.contributes?.debuggers ?? [];
      this.types = new Set(debuggers.map((d) => d.type));
   }

   async load(): Promise<RunDebugConfig[]> {
      const root = parse(await this.read());
      const node = findNodeAtLocation(root, ["configurations"]);
      const all: unknown[] = node ? getNodeValue(node) : [];
      return all.filter((c): c is RunDebugConfig => this.isMine(c));
   }

   /** `configs` is the complete list for this extension: any of yours that is missing gets deleted. */
   async save(configs: RunDebugConfig[]): Promise<void> {
      const foreign = configs.find((c) => !this.types.has(c.type));
      if (foreign) {
         throw new Error(`"${foreign.name}" has a type this extension does not own: ${foreign.type}`);
      }
      if (vscode.workspace.textDocuments.some((d) => d.uri.toString() === this.uri.toString() && d.isDirty)) {
         throw new Error("launch.json has unsaved changes. Save it and try again.");
      }

      const original = await this.read();
      let text = original;
      if (!findNodeAtLocation(parse(text), ["configurations"])) {
         text = insert(text, [], "configurations", []);
      }

      const pending = [...configs];
      const existing: unknown[] = getNodeValue(findNodeAtLocation(parse(text), ["configurations"])!);

      // Walk backwards so that removing an entry does not shift the ones still to visit
      const matches = existing.map((old) => {
         if (!this.isMine(old)) {
            return undefined;
         }
         const i = pending.findIndex((c) => c.name === old.name);
         return i < 0 ? null : pending.splice(i, 1)[0];
      });
      for (let i = matches.length - 1; i >= 0; i--) {
         const match = matches[i];
         if (match === null) {
            text = remove(text, ["configurations", i]);
         } else if (match) {
            text = sync(text, ["configurations", i], toJson(match));
         }
      }
      for (const config of pending) {
         text = insert(text, ["configurations"], undefined, toJson(config));
      }

      if (text !== original) {
         await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(this.uri, ".."));
         await vscode.workspace.fs.writeFile(this.uri, new TextEncoder().encode(text));
      }
   }

   private isMine(config: unknown): config is RunDebugConfig {
      return isObject(config) && this.types.has(config.type as string);
   }

   private async read(): Promise<string> {
      try {
         const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(this.uri));
         return text.trim() ? text : EMPTY_FILE;
      } catch (error) {
         if (error instanceof vscode.FileSystemError && error.code === "FileNotFound") {
            return EMPTY_FILE;
         }
         throw error;
      }
   }
}

/** Throws on a broken file, so that we never overwrite it. */
function parse(text: string): Node {
   const errors: ParseError[] = [];
   const root = parseTree(text, errors, { allowTrailingComma: true });
   if (!root || root.type !== "object" || errors.length) {
      const reason = errors.length ? printParseErrorCode(errors[0].error) : "not an object";
      throw new Error(`Cannot parse launch.json: ${reason}`);
   }
   return root;
}

/** Changes only the values that differ, so comments around unchanged ones survive. */
function sync(text: string, path: Path, value: unknown): string {
   const node = findNodeAtLocation(parse(text), path)!;
   const old = getNodeValue(node);

   if (isObject(old) && isObject(value)) {
      for (const key of Object.keys(old)) {
         if (!(key in value)) {
            text = remove(text, [...path, key]);
         }
      }
      for (const [key, child] of Object.entries(value)) {
         text = key in old ? sync(text, [...path, key], child) : insert(text, path, key, child);
      }
      return text;
   }
   if (Array.isArray(old) && Array.isArray(value)) {
      for (let i = old.length - 1; i >= value.length; i--) {
         text = remove(text, [...path, i]);
      }
      value.forEach((child, i) => {
         text = i < old.length ? sync(text, [...path, i], child) : insert(text, path, undefined, child);
      });
      return text;
   }
   if (old === value) {
      return text;
   }
   return splice(text, node.offset, node.offset + node.length, format(text, value, indentAt(text, node.offset)));
}

/** Adds a property (with key) or an array element (without) just before the closing bracket. */
function insert(text: string, path: Path, key: string | undefined, value: unknown): string {
   const parent = findNodeAtLocation(parse(text), path)!;
   const close = parent.offset + parent.length - 1;
   const eol = text.includes("\r\n") ? "\r\n" : "\n";
   const outer = indentAt(text, parent.offset);
   const inner = outer + indentUnit(text);
   const prefix = key === undefined ? "" : `${JSON.stringify(key)}: `;
   const entry = inner + prefix + format(text, value, inner);

   // Put the new entry after any trailing comment of the last one
   const before = text.slice(0, close).replace(/[ \t\r\n]+$/, "");
   text = splice(text, before.length, close, eol + entry + eol + outer);

   const last = parent.children?.at(-1);
   if (last) {
      const end = last.offset + last.length;
      if (commaAfter(text, end) === undefined) {
         text = splice(text, end, end, ",");
      }
   }
   return text;
}

/** Removes one property or element and its comma, leaving neighbouring comments alone. */
function remove(text: string, path: Path): string {
   let node = findNodeAtLocation(parse(text), path)!;
   if (node.parent!.type === "property") {
      node = node.parent!;
   }
   const siblings = node.parent!.children!;
   const previous = siblings[siblings.indexOf(node) - 1];
   const end = node.offset + node.length;
   const next = commaAfter(text, end);

   let start = node.offset;
   let stop = next === undefined ? end : next + 1;
   // If nothing else is on these lines, remove the whole lines
   const lineStart = text.lastIndexOf("\n", start - 1) + 1;
   const rest = /^[ \t]*\r?\n/.exec(text.slice(stop));
   if (rest && !text.slice(lineStart, start).trim()) {
      start = lineStart;
      stop += rest[0].length;
   }
   while (next === undefined && text[start - 1] === " " && text.slice(text.lastIndexOf("\n", start - 1) + 1, start).trim()) {
      start--;
   }
   text = splice(text, start, stop, "");

   // The last entry had no comma of its own, so drop the one before it
   if (next === undefined && previous) {
      const comma = commaAfter(text, previous.offset + previous.length);
      if (comma !== undefined) {
         text = splice(text, comma, comma + 1, "");
      }
   }
   return text;
}

/** Offset of the next comma, if it is the next token (comments are skipped). */
function commaAfter(text: string, offset: number): number | undefined {
   const scanner = createScanner(text, true);
   scanner.setPosition(offset);
   scanner.scan();
   return text[scanner.getTokenOffset()] === "," ? scanner.getTokenOffset() : undefined;
}

function format(text: string, value: unknown, indent: string): string {
   const eol = text.includes("\r\n") ? "\r\n" : "\n";
   return JSON.stringify(value, null, indentUnit(text)).replace(/\n/g, eol + indent);
}

function indentUnit(text: string): string {
   return /^([ \t]+)"/m.exec(text)?.[1] ?? "    ";
}

function indentAt(text: string, offset: number): string {
   const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
   return /^[ \t]*/.exec(text.slice(lineStart))![0];
}

function splice(text: string, start: number, end: number, insertion: string): string {
   return text.slice(0, start) + insertion + text.slice(end);
}

/** Drops undefined values, the same way writing to JSON would. */
function toJson(value: unknown): unknown {
   return JSON.parse(JSON.stringify(value));
}

function isObject(value: unknown): value is Record<string, unknown> {
   return typeof value === "object" && value !== null && !Array.isArray(value);
}