// Keep the large WebAssembly runtime out of Next's app bundles and serve from our own origin.
import { copyFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
await copyFile(require.resolve('@techstark/opencv-js'), 'public/opencv.js')
