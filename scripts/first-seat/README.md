# First Seat pictures

Makes the people and the rooms of the First Seat look. The app ships the finished pictures
(`src/assets/first-seat/`); nothing here runs in the browser of a player.

- `people.js`, `sdf.js`: the 24 people, modelled in code. Who looks like what is in `src/ui/cast.json`.
- `room.js`, `cities.js`: the nine rooms, one per city.
- `accum.js`: soft light, by averaging many renders. `render.cjs`: opens a page in Chromium and saves its canvases.

three.js is not a dependency of the app. Unpack the `three` package somewhere and pass its `build` folder:

    node scripts/first-seat/render.cjs <three>/build <out> person.html '<json>'

The `json` each page takes is read at the top of `person.html` and `room.html`. Convert the PNGs to WebP and put
them in `src/assets/first-seat/people` (`<id>.webp`, `<id>-side.webp`) and `rooms` (`<city id>.webp`).
