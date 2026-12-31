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

// Drawing without a graphics card is most of a frame's cost here, and preparing
// shaders and pictures is a third of the time a page takes to open. So pages do
// neither, and still run the whole game: loop, collisions, HUD, and input. The game
// still counts the programs and shapes it asks for.
//   { draw: true }  draws everything, for a test that checks pixels.
//   { peek: true }  prepares everything, and draws only for a screenshot.
function skipGraphics(isPeeking) {
  window.__skipDrawing = true;
  const { prototype } = WebGL2RenderingContext;
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const draw = prototype[name];
    prototype[name] = function drawUnlessSkipped(...args) {
      if (!window.__skipDrawing) draw.apply(this, args);
    };
  }
  if (isPeeking) return;
  // A canvas that nobody touches does not have to be shown again either.
  for (const name of ['clear', 'compileShader', 'linkProgram', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap']) {
    prototype[name] = () => {};
  }
  // Nobody listens either, and mixing the sounds keeps a processor busy.
  window.AudioContext = class extends AudioContext {
    constructor() {
      super();
      super.suspend();
    }

    get state() { return 'suspended'; }

    resume() { return Promise.resolve(); }
  };
  // Every program worked, and has nothing in it.
  const { LINK_STATUS } = WebGL2RenderingContext;
  const isCompiled = 0x91b1; // KHR_parallel_shader_compile
  const ask = prototype.getProgramParameter;
  prototype.getProgramParameter = function getProgramParameter(program, name) {
    return name === LINK_STATUS || name === isCompiled || ask.call(this, program, name);
  };
}

// The tests of one file share a server and a browser, but no page. Both close when
// nobody has needed them for a moment.
const IDLE_MS = 200;
let shared = null;
let users = 0;

async function open() {
  const server = await createServer({
    logLevel: 'error',
    // Test files run in parallel, and servers rebuilding the shared dependency
    // cache at once can fail to rename it. three.js loads fine without it.
    optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  try {
    await server.listen();
    return { server, browser: await launchChromium() };
  } catch (error) {
    await server.close();
    throw error;
  }
}

function closeWhenIdle() {
  setTimeout(async () => {
    if (users > 0 || !shared) return;
    const { server, browser } = await shared.finally(() => { shared = null; });
    await browser.close();
    await server.close();
  }, IDLE_MS);
}

export async function withBrowserPage(run, { draw = false, peek = false } = {}) {
  users += 1;
  let page;
  try {
    shared ??= open();
    const { server, browser } = await shared;
    // Half as sharp is a quarter of the pixels to draw without a graphics card, and
    // changes neither the layout nor what is in view.
    page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: draw ? 0.5 : 1 });
    if (!draw) await page.addInitScript(skipGraphics, peek);
    // Loading takes long where a busy processor also draws the picture.
    else page.setDefaultTimeout(90_000);
    return await run({ page, origin: `http://127.0.0.1:${server.httpServer.address().port}` });
  } finally {
    await page?.close();
    users -= 1;
    if (users === 0) closeWhenIdle();
  }
}
