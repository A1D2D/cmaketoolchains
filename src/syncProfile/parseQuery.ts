import * as vscode from 'vscode';

import path from "node:path";
import * as fs from 'fs';
import { BuildTarget, BuildToolCompilerEnv } from '../utilities/extensionInterfaces';
import { ExtensionValueContext } from '../utilities/extensionContext';

async function findIndexFile(replyDir: string): Promise<string | null> {
   const files = await fs.promises.readdir(replyDir);
   const indexFile = files.find(f => f.startsWith('index-') && f.endsWith('.json'));
   return indexFile ? path.join(replyDir, indexFile) : null;
}

export function getCMakeCompilerInfo(extContext: ExtensionValueContext, buildDir: string) : BuildToolCompilerEnv | null {
   const cacheFilePath = path.join(buildDir || '', 'CMakeCache.txt');
   if (!fs.existsSync(cacheFilePath)) {
      vscode.window.showErrorMessage('CMake File API index file not found');
      extContext.console.log('error', 'CMake File API index file not found');
      return null;
   }
   const cache = fs.readFileSync(cacheFilePath, 'utf-8');
   const compilerId = cache.match(/^CMAKE_CXX_COMPILER_ID:INTERNAL=(.*)$/m)?.[1] || undefined;
   const compilerPath = cache.match(/^CMAKE_CXX_COMPILER:FILEPATH=(.*)$/m)?.[1] || undefined;
   return {
      compilerId: compilerId, 
	   compilerPath: compilerPath
   };
}

export async function parseCMakeFileApiReply(extContext: ExtensionValueContext, buildDir: string): Promise<Map<string, BuildTarget[]> | null> {
   const replyDir = path.join(buildDir || '', '.cmake', 'api', 'v1', 'reply');
   let file: string | null = await findIndexFile(replyDir);
   if (!file) {
      vscode.window.showErrorMessage('CMake File API index file not found');
      extContext.console.log('error', 'CMake File API index file not found');
      return null;
   }
   let raw = fs.readFileSync(file, 'utf8');
   let json: any = JSON.parse(raw);

   let fileName: string = json?.reply?.["codemodel-v2"]?.jsonFile;
   if (!fileName) {
      return null;
   }
   file = path.join(replyDir, fileName);
   raw = fs.readFileSync(file, 'utf8');

   json = JSON.parse(raw);

   const configurations = json?.configurations;
   if (!configurations) {
      return null;
   }
   
   const profileConfigurations = new Map<string, BuildTarget[]>();

   if (Array.isArray(configurations)) {
      for (const entry of configurations) {
         const targets = entry?.targets;
         const configName = entry?.name;
      
         let buildTargets: BuildTarget[] = [];
         for (const target of targets) {
            fileName = target?.jsonFile;
            const projectIndex = target?.projectIndex;

            if (!fileName) {
               return null;
            }
            file = path.join(replyDir, fileName);
            raw = fs.readFileSync(file, 'utf8');

            json = JSON.parse(raw);

            const artifactPaths: string[] = (json.artifacts?.map((a: any) => {
               let p = a.path;
               if (!path.isAbsolute(p)) {
                  p = path.join(buildDir, p);
               }
               return path.normalize(p);
            })) ?? [];

            const targeType: string = json.type;

            let buildTarget: BuildTarget = {
               name: target?.name ?? "",
               artifacts: artifactPaths,
               type: targeType,
               projectIndex: projectIndex
            };
            buildTargets.push(buildTarget);
         }
         profileConfigurations.set(configName, buildTargets);
      }
   }
   return profileConfigurations;
}