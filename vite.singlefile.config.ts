// Single-file build target: everything inlined into one index.html that runs
// from the filesystem (file://), no server, no node. A sideload artifact for
// quick device checks and sharing, not the development default; see README.

import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: 'dist-single',
  },
});
