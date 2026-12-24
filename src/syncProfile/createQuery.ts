import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export async function createCodeModelV1Query(buildPath: string): Promise<void> {
   const queryDir = path.join(buildPath || '', '.cmake', 'api', 'v1', 'query');

   await fs.mkdir(queryDir, { recursive: true });

   await Promise.all([
      fs.writeFile(path.join(queryDir, 'toolchains-v1'), ''),
      fs.writeFile(path.join(queryDir, 'cmakeFiles-v1'), ''),
      fs.writeFile(path.join(queryDir, 'codemodel-v2'), ''),
      fs.writeFile(path.join(queryDir, 'cache-v2'), '')
   ]);
}