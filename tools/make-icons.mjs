// 將程式定義的簡單筆記本標誌輸出 PNG；不需要圖像套件。
import { deflateSync } from 'node:zlib';
import { writeFile, mkdir } from 'node:fs/promises';
const target = new URL('../icons/', import.meta.url);
await mkdir(target, { recursive: true });
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type), length = Buffer.alloc(4), crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
for (const size of [192, 512]) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = x / size * 512, py = y / size * 512;
    let color = [33, 75, 59];
    if (px >= 137 && px < 377 && py >= 113 && py < 399) color = [245, 240, 216];
    if (px >= 173 && px < 185 && py >= 113 && py < 399) color = [203, 217, 184];
    if (px >= 223 && ((px < 323 && ((py >= 194 && py < 213) || (py >= 247 && py < 266))) || (px < 290 && py >= 300 && py < 319))) color = [33, 75, 59];
    const offset = y * (size * 4 + 1) + 1 + x * 4;
    raw.set([...color, 255], offset);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  await writeFile(new URL(`icon-${size}.png`, target), png);
}
