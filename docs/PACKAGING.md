# The Windows desktop build

```bash
npm run desktop:dev      # the game in the Electron shell, with hot reload
npm run desktop:pack     # build and package to a folder, no installer
npm run desktop:build    # NSIS installer and a portable .exe
npm run desktop:smoke    # launch the packaged app and check that it starts
npm run desktop:icon     # redraw electron/icon.ico
```

Output goes to `release/`.

## Why Electron and not Tauri

Electron ships its own Chromium, so the desktop build draws with the same engine
the browser version was checked in. Tauri would use whatever WebView2 the
player's machine has, and needs Rust and the MSVC tools to build. The price is
size: about 122 MB per installer.

## Things that break quietly

- **`base: './'` in `vite.config.ts`.** With the default `/`, every asset URL
  fails under `file://`: the build is green and the window is blank.
- **`release/` must not be watched by Vite.** On Windows a watcher holds a
  handle to each folder, and electron-builder's rename then fails with `EPERM`.
  `server.watch.ignored` covers it.

## Saves

Electron keeps `localStorage` in a LevelDB database under
`%APPDATA%\circular-tank`. Players move a save between computers with **Options ->
Save transfer**. For testing late levels, `npm run save:complete` prints a
100 % save as a line to paste into the developer console.

## Limits

- The files are not code-signed, so Windows SmartScreen warns on first start.
- Windows x64 only, no auto-update.
