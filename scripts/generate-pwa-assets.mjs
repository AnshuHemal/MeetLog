import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp"; // Comes with Next.js

/**
 * Draws every icon and launch screen the installed app needs into public/, and the logo of the emails.
 * Run `npm run pwa:assets` after changing the logo, then commit the results.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const splashScreens = JSON.parse(await fs.readFile(path.join(root, "src/config/apple-splash-screens.json"), "utf8"));

const SPLASH_COLOR = "#0b1120"; // Keep in step with PWA_COLORS.splash in src/config/pwa.ts
const CANVAS = 512;

const BRAND_GRADIENT = `
  <linearGradient id="brand" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#4F46E5" />
    <stop offset="50%" stop-color="#2563EB" />
    <stop offset="100%" stop-color="#06B6D4" />
  </linearGradient>`;

/** The soundwave and spark from public/logo.svg, in one color. */
function logoMark(color = "#FFFFFF") {
  return `
    <g fill="${color}">
      <rect x="120" y="210" width="40" height="110" rx="20" />
      <rect x="180" y="150" width="40" height="230" rx="20" />
      <rect x="240" y="100" width="40" height="330" rx="20" />
      <rect x="300" y="150" width="40" height="230" rx="20" />
      <rect x="360" y="210" width="40" height="110" rx="20" />
      <path d="M380 82Q380 120 418 120Q380 120 380 158Q380 120 342 120Q380 120 380 82Z" />
    </g>`;
}

const svg = (body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS} ${CANVAS}"><defs>${BRAND_GRADIENT}</defs>${body}</svg>`);

const scaled = (body, scale) => {
  const offset = (CANVAS * (1 - scale)) / 2;
  return `<g transform="translate(${offset} ${offset}) scale(${scale})">${body}</g>`;
};

/** Rounded tile on a transparent background, for desktops and browser tabs. */
const roundedIcon = svg(`<rect x="16" y="16" width="480" height="480" rx="116" fill="url(#brand)" />${logoMark()}`);

/** Edge to edge, with the mark inside the area that no phone's icon shape cuts off. */
const fullBleedIcon = (scale) => svg(`<rect width="512" height="512" fill="url(#brand)" />${scaled(logoMark(), scale)}`);

/** Android recolors this one to match the wallpaper. */
const monochromeIcon = svg(scaled(logoMark("#000000"), 0.76));

/** Small white shape in Android's status bar, next to a notification. */
const badgeIcon = svg(scaled(logoMark("#FFFFFF"), 1.2));

/** Lucide outlines, drawn at 24x24, on a brand tile. */
const SHORTCUT_GLYPHS = {
  record: `<path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width="6" height="13" rx="3" />`,
  upload: `<path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />`,
  meetings: `<path d="M2 10v3" /><path d="M6 6v11" /><path d="M10 3v18" /><path d="M14 8v7" /><path d="M18 5v13" /><path d="M22 10v3" />`,
  ask: `<path d="M22 17a2 2 0 0 1-2 2H6.8a2 2 0 0 0-1.4.6l-2.2 2.2A.7.7 0 0 1 2 21.3V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" /><path d="M8 11h.01M12 11h.01M16 11h.01" />`,
};

const shortcutIcon = (glyph) =>
  svg(`<rect width="512" height="512" rx="256" fill="url(#brand)" />
    <g transform="translate(136 136) scale(10)" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>`);

/** The logo next to our name, as in src/components/shared/logo.tsx. Most mail programs cannot show an SVG. */
const emailLogo = svg(`<rect width="512" height="512" rx="110" fill="#3B82F6" />
    <g transform="translate(109.7 109.7) scale(12.19)" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SHORTCUT_GLYPHS.meetings}</g>`);

async function save(file, image) {
  const target = path.join(publicDir, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const { size } = await image.png({ compressionLevel: 9 }).toFile(target);
  return `${file} (${Math.round(size / 1024)} KB)`;
}

const draw = (source, size) => sharp(source, { density: 288 }).resize(size, size);

async function launchScreen({ width, height, ratio }) {
  const [w, h] = [width * ratio, height * ratio];
  const iconSize = Math.round(Math.min(width, 520) * ratio * 0.28);
  const icon = await draw(roundedIcon, iconSize).png().toBuffer();
  const canvas = sharp({ create: { width: w, height: h, channels: 3, background: SPLASH_COLOR } });
  return save(`splash/apple-splash-${w}x${h}.png`, canvas.composite([{ input: icon, gravity: "centre" }]));
}

const written = await Promise.all([
  save("icons/icon-192.png", draw(roundedIcon, 192)),
  save("icons/icon-512.png", draw(roundedIcon, 512)),
  save("icons/maskable-192.png", draw(fullBleedIcon(0.76), 192)),
  save("icons/maskable-512.png", draw(fullBleedIcon(0.76), 512)),
  save("icons/monochrome-512.png", draw(monochromeIcon, 512)),
  save("icons/badge-96.png", draw(badgeIcon, 96)),
  save("icons/apple-touch-icon.png", draw(fullBleedIcon(0.88), 180)),
  save("icons/favicon-32.png", draw(roundedIcon, 32)),
  save("email/logo.png", draw(emailLogo, 84)), // Three times its size, for sharp screens
  ...Object.entries(SHORTCUT_GLYPHS).map(([name, glyph]) => save(`icons/shortcut-${name}.png`, draw(shortcutIcon(glyph), 192))),
  ...splashScreens.map(launchScreen),
]);

console.log(written.join("\n"));
