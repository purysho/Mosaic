import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const iconsDir = path.join(publicDir, 'icons');
const marketingDir = path.join(root, 'marketing');

const tile = (x, y, size, color, cx, cy) => `
  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.21}" fill="${color}"/>
  <g fill="#142D36">
    <circle cx="${cx}" cy="${cy}" r="${size * 0.15}"/>
    <path d="M${cx - size * 0.27} ${cy + size * 0.6}v-${size * 0.2}c0-${size * 0.16} ${size * 0.13}-${size * 0.25} ${size * 0.27}-${size * 0.25}s${size * 0.27} ${size * 0.09} ${size * 0.27} ${size * 0.25}v${size * 0.2}z"/>
  </g>`;

const appIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#142D36"/>
  ${tile(40, 40, 200, '#70C9BB', 140, 116)}
  ${tile(272, 40, 200, '#E5B875', 372, 116)}
  ${tile(40, 272, 200, '#A6B3DE', 140, 348)}
  ${tile(272, 272, 200, '#D88E91', 372, 348)}
</svg>`;

const maskableSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#142D36"/>
  <g transform="translate(76 76) scale(.703)">
    <svg width="512" height="512" viewBox="0 0 512 512">
      <rect x="40" y="40" width="200" height="200" rx="44" fill="#70C9BB"/>
      <rect x="272" y="40" width="200" height="200" rx="44" fill="#E5B875"/>
      <rect x="40" y="272" width="200" height="200" rx="44" fill="#A6B3DE"/>
      <rect x="272" y="272" width="200" height="200" rx="44" fill="#D88E91"/>
      <g fill="#142D36">
        <circle cx="140" cy="116" r="30"/><path d="M86 240v-46c0-30 24-48 54-48s54 18 54 48v46z"/>
        <circle cx="372" cy="116" r="30"/><path d="M318 240v-46c0-30 24-48 54-48s54 18 54 48v46z"/>
        <circle cx="140" cy="348" r="30"/><path d="M86 472v-46c0-30 24-48 54-48s54 18 54 48v46z"/>
        <circle cx="372" cy="348" r="30"/><path d="M318 472v-46c0-30 24-48 54-48s54 18 54 48v46z"/>
      </g>
    </svg>
  </g>
</svg>`;

const socialSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#102830"/><stop offset="1" stop-color="#1B414B"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1080" cy="70" r="260" fill="#70C9BB" opacity=".08"/>
  <circle cx="120" cy="600" r="220" fill="#E5B875" opacity=".07"/>
  <g transform="translate(84 104)">
    <rect width="118" height="118" rx="28" fill="#0B1F26"/>
    <rect x="13" y="13" width="44" height="44" rx="12" fill="#70C9BB"/>
    <rect x="61" y="13" width="44" height="44" rx="12" fill="#E5B875"/>
    <rect x="13" y="61" width="44" height="44" rx="12" fill="#A6B3DE"/>
    <rect x="61" y="61" width="44" height="44" rx="12" fill="#D88E91"/>
    <g fill="#142D36"><circle cx="35" cy="31" r="6.5"/><circle cx="83" cy="31" r="6.5"/><circle cx="35" cy="79" r="6.5"/><circle cx="83" cy="79" r="6.5"/></g>
    <text x="140" y="82" font-family="DejaVu Sans, Arial, sans-serif" font-size="72" font-weight="700" letter-spacing="-2" fill="#F7F8F5">Mosaic</text>
    <text x="144" y="112" font-family="DejaVu Sans, Arial, sans-serif" font-size="19" font-weight="700" letter-spacing="4" fill="#70C9BB">BY PURYSHO</text>
  </g>
  <text x="84" y="326" font-family="DejaVu Serif, Georgia, serif" font-size="65" font-weight="700" fill="#F7F8F5">Every student.</text>
  <text x="84" y="404" font-family="DejaVu Serif, Georgia, serif" font-size="65" font-weight="700" fill="#E5B875">A place to belong.</text>
  <text x="88" y="468" font-family="DejaVu Sans, Arial, sans-serif" font-size="25" fill="#C6D7D4">Fair, thoughtful classroom groups in seconds.</text>
  <text x="88" y="505" font-family="DejaVu Sans, Arial, sans-serif" font-size="25" fill="#C6D7D4">Free · Local-first · Yours to shape</text>
  <g transform="translate(804 258)">
    <rect width="300" height="300" rx="42" fill="#0B1F26" opacity=".75"/>
    <g transform="translate(36 36)">
      <rect width="108" height="108" rx="24" fill="#70C9BB"/><rect x="120" width="108" height="108" rx="24" fill="#E5B875"/>
      <rect y="120" width="108" height="108" rx="24" fill="#A6B3DE"/><rect x="120" y="120" width="108" height="108" rx="24" fill="#D88E91"/>
      <g font-family="DejaVu Serif, Georgia, serif" font-size="28" font-weight="700" fill="#142D36" text-anchor="middle">
        <text x="54" y="67">AO</text><text x="174" y="67">BL</text><text x="54" y="187">CM</text><text x="174" y="187">DA</text>
      </g>
    </g>
  </g>
  <text x="842" y="598" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#9EB8B5" letter-spacing="1">Pieces that fit. Groups that work.</text>
</svg>`;

async function main() {
  await mkdir(iconsDir, { recursive: true });
  await mkdir(marketingDir, { recursive: true });
  const iconBuffer = Buffer.from(appIconSvg);

  await sharp(iconBuffer).resize(192, 192).png().toFile(path.join(iconsDir, 'icon-192.png'));
  await sharp(iconBuffer).resize(512, 512).png().toFile(path.join(iconsDir, 'icon-512.png'));
  await sharp(Buffer.from(maskableSvg)).resize(512, 512).png().toFile(path.join(iconsDir, 'icon-maskable-512.png'));
  await sharp(iconBuffer).resize(180, 180).png().toFile(path.join(iconsDir, 'apple-touch-icon.png'));
  await sharp(Buffer.from(socialSvg)).resize(1200, 630).png().toFile(path.join(marketingDir, 'social-preview.png'));
  await sharp(Buffer.from(socialSvg)).resize(1200, 630).png().toFile(path.join(publicDir, 'social-preview.png'));
  console.log('Generated PWA icons and 1200×630 social preview artwork.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
