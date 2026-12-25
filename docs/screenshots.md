# Screenshots

`docs/screenshots/` holds eight pictures of version 0.3.0 with sample data, and `docs/screenshots/framed/` the same eight in a phone frame. They were taken on an iPhone in October 2026, and Pulse has since changed and runs on Android only. Nothing uses them. Take new ones before a picture goes into the README or a release.

## Taking new ones

1. Install a build in the emulator and choose *Explore with sample data* ([testing.md](testing.md) has the emulator steps). A picture of a real person's data never goes into this public repository, and neither does one of another app.
2. Open the screen, wait until it has settled, and save it: `adb -s <emulator> exec-out screencap -p > 01-home.png`.
3. `python3 scripts/frame-screenshots.py <folder with the pictures> <output folder>` draws the frame. Its corner radii and buttons are measured for captures of 1206 × 2622 pixels, so another size needs those numbers changed in the script first.
