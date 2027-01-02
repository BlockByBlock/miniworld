// Draws public/assets/vfx/asura.webp, the brushed characters and the ring of the ultimate
// Asura Strike: `node tools/draw-asura.mjs <a brush font, such as Yuji Boku>`.
// Red is the ink, green the glow around it, and src/effects/asura-stage.js colors both.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const font = await readFile(process.argv[2]);
const target = new URL('../public/assets/vfx/asura.webp', import.meta.url);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();
const picture = await page.evaluate(async (bytes) => {
  const face = new FontFace('Brush', Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0)));
  document.fonts.add(await face.load());
  const [WIDE, HIGH] = [1536, 512];
  const layer = () => Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH }).getContext('2d');
  // Asura, blood, slash, and, twice as big, kill.
  const draw = (brush) => {
    Object.assign(brush, { fillStyle: '#fff', strokeStyle: '#fff', textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineCap: 'round' });
    const write = (letter, x, y, size) => {
      brush.font = `${size}px Brush`;
      brush.lineWidth = size * 0.035;
      // In the middle of its square, wherever the font would put it.
      const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down, actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = brush.measureText(letter);
      const spot = [letter, x + (left - right) / 2, y + (up - down) / 2];
      brush.fillText(...spot);
      brush.strokeText(...spot);
    };
    [...'修羅血斬'].forEach((letter, index) => write(letter, 128 + (index % 2) * 256, 128 + Math.floor(index / 2) * 256, 190));
    write('殺', 768, 256, 390);
    const [x, y, reach] = [1280, 256, 200];
    brush.lineWidth = 11;
    brush.beginPath();
    brush.arc(x, y, reach, 0, Math.PI * 2);
    brush.stroke();
    brush.lineWidth = 4;
    brush.setLineDash([17, 12]);
    brush.beginPath();
    brush.arc(x, y, reach - 20, 0, Math.PI * 2);
    brush.stroke();
    brush.setLineDash([]);
    // Four seals on it: an eye, a hook, and two dots.
    for (let quarter = 0; quarter < 4; quarter += 1) {
      brush.save();
      brush.translate(x, y);
      brush.rotate((quarter * Math.PI) / 2);
      brush.translate(0, -reach);
      brush.lineWidth = 7;
      brush.beginPath();
      brush.arc(0, -8, 11, 0, Math.PI * 2);
      brush.moveTo(0, 3);
      brush.lineTo(0, 22);
      brush.moveTo(-25, 8);
      brush.quadraticCurveTo(-20, 32, 0, 22);
      brush.quadraticCurveTo(20, 32, 25, 8);
      brush.stroke();
      for (const side of [-1, 1]) {
        brush.beginPath();
        brush.arc(side * 27, -12, 4.5, 0, Math.PI * 2);
        brush.fill();
      }
      brush.restore();
    }
  };
  const ink = layer();
  draw(ink);
  const glow = layer();
  for (const [blur, times] of [[20, 2], [8, 2]]) {
    glow.filter = `blur(${blur}px)`;
    for (let time = 0; time < times; time += 1) glow.drawImage(ink.canvas, 0, 0);
  }
  const [solid, soft] = [ink, glow].map((brush) => brush.getImageData(0, 0, WIDE, HIGH));
  for (let index = 0; index < solid.data.length; index += 4) {
    [solid.data[index], solid.data[index + 1], solid.data[index + 2], solid.data[index + 3]] = [solid.data[index + 3], soft.data[index + 3], 0, 255];
  }
  ink.putImageData(solid, 0, 0);
  return ink.canvas.toDataURL('image/webp', 0.86).split(',')[1];
}, font.toString('base64'));
await browser.close();
await writeFile(target, Buffer.from(picture, 'base64'));
