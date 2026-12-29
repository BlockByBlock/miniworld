import { chromium } from 'playwright';
import { createServer } from 'vite';

// WebGL needs the software GPU here; compositing the page on it as well costs
// more than twice the CPU.
const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'];

export async function launchChromium() {
  // Cloud sessions preinstall a browser and point CHROME_PATH at it.
  const executablePath = process.env.CHROMIUM_PATH || process.env.CHROME_PATH || undefined;
  try {
    return await chromium.launch({ executablePath, args: CHROMIUM_ARGS });
  } catch (error) {
    if (executablePath) throw error;
    try {
      return await chromium.launch({ channel: 'chrome', args: CHROMIUM_ARGS });
    } catch {
      throw error;
    }
  }
}

// Software rasterization is most of a frame's cost here, so pages skip it and
// still run the whole game: loop, collisions, HUD, and input. A test that
// checks pixels passes { draw: true }, and screenshots draw their own frame.
function skipDrawCalls() {
  window.__skipDrawing = true;
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const draw = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function drawUnlessSkipped(...args) {
      if (!window.__skipDrawing) draw.apply(this, args);
    };
  }
}

export async function withBrowserPage(run, { draw = false } = {}) {
  const server = await createServer({
    logLevel: 'error',
    // Test files run in parallel, and servers rebuilding the shared dependency
    // cache at once can fail to rename it. three.js loads fine without it.
    optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  let browser;
  try {
    await server.listen();
    const { port } = server.httpServer.address();
    browser = await launchChromium();
    // Half as sharp is a quarter of the pixels to draw without a graphics card, and
    // changes neither the layout nor what is in view.
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: draw ? 0.5 : 1 });
    if (!draw) await page.addInitScript(skipDrawCalls);
    // Loading takes long where a busy processor also draws the picture.
    else page.setDefaultTimeout(90_000);
    return await run({ page, origin: `http://127.0.0.1:${port}` });
  } finally {
    await browser?.close();
    await server.close();
  }
}
