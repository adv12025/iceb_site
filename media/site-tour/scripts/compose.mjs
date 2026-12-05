import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const TOUR = resolve(HERE, "..");
const CAPTURES = join(TOUR, "captures");
const WORK = join(TOUR, "work");
const OUTPUT = join(TOUR, "ICE-B-Hub-Feature-Tour.mp4");

async function probe(path) {
  const { stdout } = await execute("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate", "-of", "json", path], { maxBuffer: 1024 * 1024 });
  return JSON.parse(stdout);
}

export async function composeTour() {
  const scenes = JSON.parse(await readFile(join(WORK, "scenes.json"), "utf8"));
  const pieces = join(WORK, "encoded");
  await mkdir(pieces, { recursive: true });
  const files = [];

  for (const [index, scene] of scenes.entries()) {
    const raw = join(CAPTURES, `${scene.id}.webm`);
    const out = join(pieces, `${scene.id}.mp4`);
    const metadata = await probe(raw);
    if (!metadata.streams.some(stream => stream.codec_type === "video")) throw new Error(`No video stream in ${raw}`);
    console.log(`Encoding ${index + 1}/${scenes.length}: ${scene.id}`);
    await execute("ffmpeg", [
      "-y", "-hide_banner", "-loglevel", "error", "-i", raw,
      "-vf", "scale=1280:720:flags=lanczos,setsar=1,fps=30,format=yuv420p",
      "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
      "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
      "-movflags", "+faststart", out,
    ], { maxBuffer: 1024 * 1024 });
    files.push({ path: out, ...scene });
  }

  const list = join(WORK, "concat.txt");
  await writeFile(list, files.map(file => `file '${file.path.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`).join("\n"));
  await execute("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
    "-i", list, "-an", "-c", "copy", "-movflags", "+faststart", OUTPUT,
  ], { maxBuffer: 1024 * 1024 });

  const metadata = await probe(OUTPUT);
  const videos = metadata.streams.filter(stream => stream.codec_type === "video");
  if (videos.length !== 1 || videos[0].codec_name !== "h264") throw new Error("The final file must contain one H.264 video stream.");
  if (videos[0].width !== 1280 || videos[0].height !== 720) throw new Error("The tour must be exactly 1280 × 720.");
  if (metadata.streams.some(stream => stream.codec_type === "audio")) throw new Error("The requested tour must have no audio stream.");
  if (Number(metadata.format.duration) < 75 || Number(metadata.format.duration) > 180) throw new Error(`Unexpected tour duration: ${metadata.format.duration}s`);

  await execute("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-ss", "5", "-i", join(CAPTURES, "07-clubs.webm"), "-frames:v", "1", "-q:v", "2", join(TOUR, "preview.jpg")], { maxBuffer: 1024 * 1024 });
  await execute("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error", "-i", OUTPUT,
    "-vf", "fps=1/20,scale=480:270,tile=3x2:padding=10:margin=10:color=0x101f31",
    "-frames:v", "1", "-q:v", "2", join(WORK, "contact-sheet.jpg"),
  ], { maxBuffer: 1024 * 1024 });

  const lengths = [];
  let elapsed = 0;
  for (const file of files) {
    const { format } = await probe(file.path);
    const duration = Number(format.duration);
    lengths.push({ ...file, start: elapsed, duration });
    elapsed += duration;
  }
  const stamp = seconds => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const storyboard = [
    "# ICE B Hub — silent feature tour",
    "",
    "1280 × 720 · 30 fps · H.264 MP4 · no audio stream.",
    "",
    "Private attendance/results screens use intentionally fake, browser-local demo accounts and sample marks. No real student account or live database was used.",
    "",
    "| Start | Feature | Caption |",
    "|---:|---|---|",
    ...lengths.map(file => `| ${stamp(file.start)} | ${file.title} | ${file.caption.replaceAll("|", "\\|")} |`),
    "",
    `Final runtime: ${stamp(Number(metadata.format.duration))}.`,
    "",
  ].join("\n");
  await writeFile(join(TOUR, "storyboard.md"), storyboard);
  console.log(JSON.stringify({ output: OUTPUT, duration: Number(metadata.format.duration), bytes: Number(metadata.format.size), streams: metadata.streams }, null, 2));
  return { output: OUTPUT, metadata };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await composeTour();
}
