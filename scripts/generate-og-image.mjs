import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { ImageResponse } from "next/og.js";
import sharp from "sharp"; // Comes with Next.js

/**
 * Draws public/og.png, the picture that chats and social networks show next to a link to MeetLog.
 * Run `npm run og:image` after changing the logo or the tagline, then commit the result.
 */

const WIDTH = 1200;
const HEIGHT = 630;
const COLORS = {
  background: "#0b1120", // The same as on the launch screens
  text: "#ffffff",
  muted: "#a9b6cf",
  blue: "#3b82f6",
  ink: "#1e293b",
  inkMuted: "#64748b",
  line: "#e2e8f0",
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = await fs.readFile(path.join(root, "src/config/site.ts"), "utf8");
const tagline = site.match(/tagline: "([^"]+)"/)[1];
const [start, highlight] = tagline.split(/(?<= into )/); // The second half gets the color
const logo = `data:image/svg+xml;base64,${(await fs.readFile(path.join(root, "public/logo.svg"))).toString("base64")}`;

/** Google sends TrueType files to programs it does not know. The picture cannot use newer ones. */
async function loadFont(weight) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Inter:wght@${weight}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('truetype'\)/)[1];
  return { name: "Inter", weight, data: await (await fetch(url)).arrayBuffer() };
}

/** Like JSX, without a build step. */
const box = (style, ...children) => ({ type: "div", props: { style: { display: "flex", ...style }, children } });

const brand = box(
  { alignItems: "center", gap: 18 },
  { type: "img", props: { src: logo, width: 72, height: 72 } },
  box({ fontSize: 40, fontWeight: 800, letterSpacing: -1 }, "MEET", box({ color: COLORS.blue }, "LOG")),
);

const headline = box(
  { flexDirection: "column", fontSize: 66, fontWeight: 800, lineHeight: 1.1, letterSpacing: -2.5 },
  start.trim(),
  box({ backgroundImage: "linear-gradient(90deg, #60a5fa, #22d3ee)", backgroundClip: "text", color: "transparent" }, highlight),
);

const promise = box({ fontSize: 27, lineHeight: 1.45, color: COLORS.muted }, "Transcripts with speakers, summaries and tasks from your recordings.");

const WAVE = [14, 26, 40, 22, 52, 34, 60, 44, 24, 48, 64, 38, 20, 46, 58, 30, 42, 18, 36, 54, 28, 16, 32, 22];
const player = box(
  { alignItems: "center", justifyContent: "space-between", height: 64 },
  ...WAVE.map((height, index) => box({ width: 7, height, borderRadius: 4, background: index < 10 ? COLORS.blue : "#cbd5e1" })),
);

const line = (name, color, time, text) =>
  box(
    { gap: 14 },
    box({ width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", background: `${color}22`, color, fontSize: 19, fontWeight: 700 }, name[0]),
    box(
      { flexDirection: "column", gap: 3 },
      box({ alignItems: "center", gap: 10, fontSize: 18, fontWeight: 700, color: COLORS.ink }, name, box({ color: COLORS.blue, fontSize: 15 }, time)),
      box({ fontSize: 20, color: COLORS.inkMuted }, text),
    ),
  );

const task = (text, isDone) =>
  box(
    { alignItems: "center", gap: 12, fontSize: 20, color: COLORS.ink },
    box(
      { width: 22, height: 22, borderRadius: 7, alignItems: "center", justifyContent: "center", border: `2px solid ${COLORS.blue}`, background: isDone ? COLORS.blue : "#ffffff" },
      isDone
        ? { type: "svg", props: { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "#ffffff", strokeWidth: 4, children: { type: "path", props: { d: "M20 6 9 17l-5-5" } } } }
        : null,
    ),
    text,
  );

/** What a meeting looks like in MeetLog, with an example. */
const example = box(
  { flexDirection: "column", gap: 26, width: 452, padding: 32, borderRadius: 28, background: "#ffffff", boxShadow: "0 40px 90px rgba(2, 6, 23, 0.6)" },
  player,
  line("Asha", "#db2777", "00:12", "Let's send the offer on Monday."),
  line("Rohan", "#7c3aed", "00:19", "I'll check the numbers first."),
  box(
    { flexDirection: "column", gap: 14, padding: 22, borderRadius: 18, background: "#eff6ff" },
    box({ fontSize: 17, fontWeight: 700, color: COLORS.blue }, "Tasks"),
    task("Check the numbers", true),
    task("Send the offer on Monday", false),
  ),
);

const picture = box(
  {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 64px",
    fontFamily: "Inter",
    fontWeight: 500,
    color: COLORS.text,
    backgroundColor: COLORS.background,
    backgroundImage: "radial-gradient(circle at 88% 12%, rgba(6, 182, 212, 0.34), transparent 46%), radial-gradient(circle at 60% 110%, rgba(79, 70, 229, 0.5), transparent 52%)",
  },
  box({ flexDirection: "column", gap: 34, width: 570 }, brand, headline, promise),
  example,
);

const response = new ImageResponse(picture, { width: WIDTH, height: HEIGHT, fonts: await Promise.all([500, 700, 800].map(loadFont)) });
const target = path.join(root, "public/og.png");
const { size } = await sharp(Buffer.from(await response.arrayBuffer())).png({ compressionLevel: 9 }).toFile(target);
console.log(`og.png (${Math.round(size / 1024)} KB)`);
