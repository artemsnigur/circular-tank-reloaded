/**
 * The desktop shell — Electron's main process.
 *
 * ── Why Electron and not Tauri ────────────────────────────────────────────
 * Tauri renders in the machine's *own* WebView2, so what the player sees
 * depends on a component this project does not ship or version. That is the
 * exact shape of failure `docs/PORTING.md` collects under "a desktop-only visual
 * pass proves nothing about mobile" — a renderer difference that is invisible
 * where you test and total where you ship. Electron carries its own Chromium,
 * so the desktop build draws with the engine every visual decision in this
 * port was checked against.
 *
 * The other half is the toolchain: Tauri needs Rust and the MSVC build tools,
 * several GB of new dependency for a repo that is otherwise pure Node. The
 * cost of choosing Electron is size — a ~200 MB install against Tauri's ~10 —
 * which is the right trade for a game that already ships a Phaser bundle and
 * 123 MP3s.
 *
 * ── `file://` works because `base` was already relative ───────────────────
 * The classic packaging failure is a Vite build with the default `base: '/'`,
 * whose absolute asset URLs resolve against the filesystem root under
 * `file://` and 404 every chunk. `vite.config.ts:8` already sets `base: './'`
 * for Capacitor, so this needed no build change — but do not "tidy" that line
 * away: two shipping targets depend on it and neither fails at build time.
 *
 * ── The window is not a browser window ────────────────────────────────────
 * `nodeIntegration` is off and `contextIsolation` is on, which is Electron's
 * default and is kept explicit here because it is load-bearing rather than
 * incidental: the game is ordinary web code that has never had Node access,
 * so there is nothing to grant and every reason not to. There is deliberately
 * no preload script — adding one would create the bridge this comment is
 * explaining the absence of.
 */
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');

/** Vite's output, which `npm run build` puts beside this folder. */
const INDEX = path.join(__dirname, '..', 'dist', 'index.html');

/**
 * Set by `npm run desktop:dev`, which points the shell at the Vite dev server
 * instead of the built files so the desktop window gets hot reload.
 */
const DEV_SERVER = process.env.VITE_DEV_SERVER_URL;

function createWindow() {
  const win = new BrowserWindow({
    // The game is 640 design units wide and scales to whatever it is given
    // (`docs/SCALING.md`), so this is a comfortable starting frame rather than
    // a required size. 16:10 keeps the logical height near the middle of the
    // 400-1440 range the viewport maths clamps to, rather than at either
    // extreme where the two known camera-size defects lived.
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    backgroundColor: '#0b0d12',
    // No flash of white before the first frame: the window is created hidden
    // and shown once the renderer has something to draw.
    show: false,
    title: 'Circular Tank',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  /* The window keeps the title set above, whatever the page's `<title>` says. */
  win.on('page-title-updated', (event) => event.preventDefault());

  /*
   * -- Silence the game when the window is not in front --------------
   *
   * Phaser already has `pauseOnBlur`, it defaults to true, and every sound in
   * this game goes through `game.sound` -- so in a browser this is handled.
   * **In the packaged app it never fired.** Measured on the real build:
   * blurring *and* minimising the window left the renderer with no `blur`
   * event, no `visibilitychange`, `document.hasFocus()` still true and
   * `visibilityState` still "visible". Phaser cannot pause on a signal it is
   * never sent.
   *
   * (That measurement was taken under automation, which can hold a page
   * focused, so it may overstate how bad the DOM side is. It does not
   * matter: the fix below does not depend on the renderer being told
   * anything, which is the point of doing it here.)
   *
   * `setAudioMuted` is Chromium-level and covers every sound the page can
   * make, so it cannot miss a channel the way a per-manager pause can -- and
   * it needs no IPC, no preload and no bridge into the renderer. That last
   * part is deliberate: `contextIsolation` is on and there is no preload
   * script precisely so there is no surface to widen, and muting from here
   * keeps it that way.
   *
   * **Muted, not paused.** The game keeps running, so coming back does not
   * cost a resync, and the music stays in step with itself rather than
   * restarting mid-phrase. `hide`/`show` are covered as well as
   * `minimize`/`restore`, because a hidden window is no more audible than a
   * minimised one.
   */
  /*
   * **Derived from the window, not tracked from the events.**
   *
   * The first version set `true` on blur/minimize/hide and `false` on
   * focus/restore/show. It was wrong, and the probe caught it: after
   * `hide()` then `show()` the app stayed **muted**. These events race --
   * `show` unmutes and a following `blur` mutes again -- so any handler that
   * remembers what it last did can be left holding the opposite of the
   * truth.
   *
   * Recomputing the answer from the window makes every handler idempotent
   * and order-independent: it does not matter which events arrive, how many
   * times, or in what sequence. Ground truth over a parallel flag, which is
   * a rule this project has had to learn more than once.
   */
  const refreshMuted = () => {
    // The window can be closing while an event is still in flight.
    if (win.isDestroyed()) return;
    const audible = win.isVisible() && !win.isMinimized() && win.isFocused();
    win.webContents.setAudioMuted(!audible);
  };

  for (const event of ['blur', 'focus', 'minimize', 'restore', 'hide', 'show']) {
    win.on(event, refreshMuted);
  }

  // An external link opens in the player's browser, not in a chromeless
  // Electron window with no address bar and no way back.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (DEV_SERVER) {
    void win.loadURL(DEV_SERVER);
  } else {
    void win.loadFile(INDEX);
  }

  return win;
}

/*
 * A second launch focuses the running game rather than starting another copy.
 * Two instances would both write the same save keys, and the loser's writes
 * would be silently overwritten — the desktop equivalent of the two-tab
 * problem, except a player has no reason to expect it here.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(() => {
    createWindow();

    // macOS keeps the app alive with no windows; re-create on dock click.
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  // Windows and Linux quit with the last window. macOS does not, by convention.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
