# Bev's Map Builder for Windows: getting the installer built

Same route as Concorde. You do this once; after that, every new version builds itself.

## One-time setup

1. **Put the build file in place.** In File Explorer, open `X:\OneDrive\App Development\Map Builder`.
   Make a new folder called `.github`, and inside it a folder called `workflows`.
   Move `desktop\setup\build-windows.yml` into `.github\workflows`.
   (Quicker: copy the `.github` folder from the `concorde` folder, then swap its `build-windows.yml`
   for the one in `desktop\setup`.)
2. Open **GitHub Desktop** and sign in (the same account as Concorde).
3. **File → Add local repository…** and pick `X:\OneDrive\App Development\Map Builder`.
   It will say "this isn't a Git repository". Click **create a repository**, then **Create repository**.
4. Click **Commit to main** (bottom left), then **Publish repository**.
   - Name: `map-builder`
   - **Untick "Keep this code private"** so the app can find its own updates for free.
     Only the app's code goes up. Your maps never do (.bevmap files are left out on purpose).
5. On github.com open the new `map-builder` page → **Settings → Actions → General** → at the bottom,
   **Workflow permissions** → **Read and write permissions** → **Save**.
6. Open the **Actions** tab. "Build Windows app" should have started by itself; if not, click it → **Run workflow**.
   It takes about 5 to 8 minutes. A green tick means it worked.
7. On the repo's main page, under **Releases** on the right, open the newest one and download
   `MapBuilder-Setup-….exe`. Run it.

Windows shows a blue **"Windows protected your PC"** box the first time, because the installer isn't signed.
Click **More info → Run anyway**. It only happens on install.

## Updating later

1. Replace the changed files in the Map Builder folder with the new ones (the version number lives in `desktop/package.json`).
2. In GitHub Desktop, write a short note, **Commit to main**, then **Push origin**.
3. GitHub builds the new installer. The installed app downloads it quietly and installs it the next time
   you close the app, or straight away from **Help → Restart to update**.

## What the installed app adds

- A proper window with a File menu: New Map, Open, Open Recent, Save, Save As, Show in Folder, Export 4K and 8K.
- Save writes straight back to the map's own file. Save As (or the first save) asks where, starting in OneDrive.
- Saving writes a temporary copy first and then swaps it in, so OneDrive never syncs a half-saved map.
- Double-click any `.bevmap` file to open it.
- Asks before closing, or opening another map, when there are unsaved changes.
- Remembers its window size and the folders you last used.
- Updates itself.

## Trying it on this PC without GitHub (optional)

Needs Node.js. In the `desktop` folder run `npm install`, then `npm start`.
