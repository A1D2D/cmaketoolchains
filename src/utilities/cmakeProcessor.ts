export function extractBuildPath(options: string[] | undefined): string | null {
   if (!options) {
		return null;
	}

   for (let i = options.length - 1; i >= 0; --i) {
      const opt = options[i];

      if (opt === '-B' && options[i + 1]) {
         return options[i + 1];
      }

      const match = opt.match(/^[-/]B(.+)/);
      if (match) {
         return match[1];
      }
   }

   return null;
}

export function detectGeneratorFromBuildTool(buildToolPathOrName: string) {
	const name = buildToolPathOrName.toLowerCase();
	if (name.includes('ninja')) {
		return 'Ninja';
	}
	if (name.includes('mingw32-make') || name === 'make.exe' || name === 'make') {
		return 'MinGW Makefiles'; // 'Unix Makefiles'
	}
	if (name.includes('jom')) {
		return 'NMake Makefiles';
	}
	if (name.includes('msbuild')) {
		return 'Visual Studio 17 2022';
	}
	return null;
}

export function formatFlagList(flags?: string[]): string {
   if (!flags || flags.length === 0) {
		return '';
	}
   return flags.map(flag => `${flag}`).join(' ');
}