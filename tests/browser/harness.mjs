import { chromium } from 'playwright';
import { createServer } from 'vite';

const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function launchChromium() {
  const executablePath = process.env.CHROMIUM_PATH || undefined;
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

export async function withBrowserPage(run) {
  const server = await createServer({
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  let browser;
  try {
    await server.listen();
    const { port } = server.httpServer.address();
    browser = await launchChromium();
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    return await run({ page, origin: `http://127.0.0.1:${port}` });
  } finally {
    await browser?.close();
    await server.close();
  }
}
