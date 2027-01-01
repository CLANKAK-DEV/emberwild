# Put Emberwild online

Online since 2026-12-27: https://emberwild-game.pages.dev (Cloudflare Pages project `emberwild-game`).

The folder to upload to the host is `dist`, never the whole project. Run every command below from the project folder.

To host your own copy, use your own project name in place of `emberwild-game`.

## Get the tools once

They are not in the repository, because they are large. This downloads esbuild for Windows and checks its hash:

```powershell
npm run get-esbuild
```

This installs Wrangler, Cloudflare's upload tool, without running any install scripts:

```powershell
npm ci --prefix tools/wrangler --ignore-scripts
```

## Make or refresh the online version

```powershell
npm run build
```

This replaces `dist` with a packed copy of the current game. To try it on this computer first:

```powershell
npm run preview
```

Then open http://localhost:5178. Press Ctrl+C to stop.

## Upload a new version with Wrangler

Build first.

Sign in, if needed. It asks only to read the account and to manage Pages:

```powershell
node tools\wrangler\node_modules\wrangler\bin\wrangler.js login --device --scopes account:read user:read pages:write
```

Upload. The new version is public at once:

```powershell
node tools\wrangler\node_modules\wrangler\bin\wrangler.js pages deploy dist --project-name=emberwild-game --branch=main
```

Sign out. This removes the sign-in key from this computer:

```powershell
node tools\wrangler\node_modules\wrangler\bin\wrangler.js logout
```

## Upload by hand instead (drag and drop)

Steps from Cloudflare's documentation, read on 2026-12-27. Button names may change.

1. Create an account at https://dash.cloudflare.com with a strong password, and turn on two-factor sign-in.
2. Open **Workers & Pages**, then **Create application**, **Get started**, **Drag and drop your files**.
3. Enter a project name. The address becomes `https://<name>.pages.dev`.
4. Drag in the `dist` folder and choose **Deploy site**.
5. Open the address and check that the game starts.

To update later: build again, open the project, choose **Create a new deployment** and drag in the new `dist`.

Cloudflare now recommends "Workers Static Assets" for new sites, and may offer that instead. Pages still works this way.

## Count visits

Cloudflare Web Analytics is free and uses no cookies. The build already allows its two addresses and nothing else.

1. In the Cloudflare dashboard, open **Workers & Pages**, then the project, then **Metrics**.
2. Choose **Enable** under Web Analytics.
3. Publish again. Cloudflare adds its script only to new deployments.
4. Read the numbers under **Web Analytics** in the dashboard.

Some browsers and ad blockers stop the counter, so the real number of visits is higher. To stop counting, turn it off in
the same place and publish again.

## Check the security online

`_headers` in `dist` holds the security rules. After uploading, run this:

```powershell
curl.exe -sI https://emberwild-game.pages.dev/
```

The answer must contain `content-security-policy: default-src 'none'`. If it does not, `_headers` was not uploaded.

## What is and is not protected

- The code is packed: short names inside functions, no comments, no source maps. The names of methods, and the game's
  text and pictures, are still readable. Anyone determined can study or copy it; no website can prevent that.
- The page runs only its own files, sets no cookies and cannot be shown inside another site. It contacts no other site,
  except Cloudflare's visit counter when that is turned on.
- Saves stay in each player's browser. A player can edit their own save; nobody else is affected.
- The art, music and sounds are public domain (CC0), so others may use them too.
- The account is the weak point: whoever has its password can replace the game.
