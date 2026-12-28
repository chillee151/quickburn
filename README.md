# Quickburn

A fast engraving app for the LaserPecker 2 that runs in Chrome on an Android phone, over Bluetooth. No install, no account.
Unofficial, and not made by LaserPecker.

**Status: tested against a simulated laser only. It has not yet run on a real LP2.** Do the first runs on scrap.

## Use it
Design with pictures, words, borders and a round maker's mark, crop and clean up photos, and see it on the piece before it burns.

Open **https://chillee151.github.io/quickburn/** in Chrome on the phone. Browsers only allow Bluetooth on
secure pages. On a computer, `python3 -m http.server -d docs` and `http://localhost:8000` works too. iPhones can't run it, because
Safari has no web Bluetooth.

## First run on a real laser
1. Connect, and check that Settings shows the firmware version.
2. Turn the outline on, and check that it follows the design. Check that Stop and the plug are both in reach.
3. In Settings, find the phone's fastest speed. This sends blank files and never fires.
4. Run the scrap test, and check that the square with the cut corner is top left.

## How it's built
- `docs/lp2.js`: the laser's protocol and the job engine, with no page code.
- `docs/app.js`: the design screen. `docs/edit.js` is the crop and clean-up editor, and `docs/art.js` turns pictures into dots.
- `docs/sw.js`: keeps the whole app on the phone. Run `npm run stamp` after any change in `docs/`, or phones keep the old version.
- `test/fake-lp2.js`: a strict simulated LP2 that drops data sent too fast.

`npm test` runs the engine tests. `PHOTO=a.jpg BOWL=logo.png node test/app.e2e.mjs` runs the app in Chromium (needs Playwright).

## Thanks
The lettering in `docs/fonts/` is open-licensed. Names and licenses are in `docs/fonts/LICENSES.txt`.

HEIC photos are opened with [libheif-js](https://github.com/catdad-experiments/libheif-js), unmodified, under the LGPL-3.0 (`docs/heic/LICENSE`).

What's known about the LP2's protocol comes from [PyroGraph](https://github.com/nerdocs/pyrograph),
[Light Runner](https://github.com/Mr5elfDe5truct/Light-Runner) and the
[LP2 LightBurn Bridge](https://github.com/george-novtekov/LaserPecker-LP2-LightBurn-Bridge). The code here was written for this project.
