import { Profile } from "../utilities/extensionInterfaces";

import * as cp from 'child_process';
import { promisify } from 'util';

const exec = promisify(cp.exec);
const MARKER = '__ENV_JSON_START__';

export async function getEnvironment(command: string, options: { cwd?: string; env?: NodeJS.ProcessEnv } = {} ): Promise<NodeJS.ProcessEnv> {
   const dump = `"${process.execPath}" -p "'${MARKER}'+JSON.stringify(process.env)"`;

   let stdout: string;
   try {
      ({ stdout } = await exec(`${command} && ${dump}`, {
         cwd: options.cwd,
         env: {
            ...(options.env ?? process.env),
            ELECTRON_RUN_AS_NODE: '1'
         },
         maxBuffer: 10 * 1024 * 1024
      }));
   } catch (e: any) {
      throw new Error(
         `Environment command failed (exit ${e.code}): ${command}\n${e.stderr ?? e.message}`
      );
   }

   const index = stdout.lastIndexOf(MARKER);
   if (index < 0) {
      throw new Error(`Could not find environment output after running: ${command}`);
   }

   const env: NodeJS.ProcessEnv = JSON.parse(stdout.slice(index + MARKER.length));
   if (!options.env?.ELECTRON_RUN_AS_NODE) {
      delete env.ELECTRON_RUN_AS_NODE;
   }
   return env;
}

export function fixConfiguration(profile: Profile): Profile {

   return profile;
}