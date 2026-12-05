# ICE B Hub — silent feature tour

## Deliverable

- **`ICE-B-Hub-Feature-Tour.mp4`** — full captioned tour, 1280 × 720, 30 fps, H.264.
- **`preview.jpg`** — a still from the Clubs scene.
- **`storyboard.md`** — scene list and timestamp guide.
- **`verification.json`** — final media metadata and verification results.

There is intentionally **no audio track**. The video uses captions and recordings of the actual website interface.

## Privacy and data

The recording starts an isolated local Next.js preview with both public Supabase environment variables set to empty strings. It **requires the demo-login notice** before proceeding. Attendance, assessment scores, and account names are intentionally fake browser-local demo data; passwords and setup are never recorded. Real student accounts and the live database are not used.

The public club directory and advisor information are taken from the hub’s existing dataset. No announcements or events are invented for the recording.

## Rebuild

Dependencies and downloaded tooling stay in this directory and are git-ignored:

```powershell
npm install
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\browsers"
npx playwright install chromium
npm run video
```

The runner starts its own preview at `http://127.0.0.1:3217`, records twelve scenes, encodes the final MP4, and stops that preview afterward. Start it from `media/site-tour` with the hub’s existing dependencies available in `../../node_modules`.

The pipeline uses `ffmpeg` and `ffprobe` (available on this computer). Raw captures and intermediate files are stored in `captures/` and `work/`; both folders are git-ignored.
