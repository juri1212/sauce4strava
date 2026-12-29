# Working on this repo

Fork (`origin`, juri1212) of the browser extension SauceLLC/sauce4strava (`upstream`).
Don't push, open PRs or send anything to `upstream` unless asked.

## Where changes go

1. Every change lands in `master` (our main branch), through a PR on `origin`.
2. A change to the friends feature also goes to the branch `friends-counts`, in the same task. That branch is our
   planned contribution to upstream, so it has to be ready for the maintainer's review at any time.

Rules for `friends-counts`:

- It is based on `upstream/master` and holds only what the feature needs. Never merge `master` into it: port the
  change with `git cherry-pick -n` and drop what doesn't belong.
- Leave out everything only our fork has: release files, `AGENTS.md`, `CLAUDE.md`, `test/e2e/`, changes to `Makefile`,
  `package.json` and `README.md`, the bicycle animation (it has a plain `<progress>` instead), and support for data
  saved by older versions of the fork.
- Only add English messages. The maintainer creates the other languages with `make translate`.
- Keep the diff small and in upstream's style. Fix real problems, leave out extras and rare cases. Read the whole
  `git diff upstream/master...friends-counts` before pushing, not only your change.
- Test the branch itself, not just `master`: it has no end-to-end tests, so copy it to a temporary folder, add
  `test/e2e/`, `Makefile` and `package.json` from `master`, and run `make test` and `make lint` there. The bicycle
  test doesn't apply.
- Push it to `origin` only. Ask before force-pushing.

If a friends change is not useful for upstream, leave it out of `friends-counts` and say so in the PR.

## Commands

| Command | What it does |
| --- | --- |
| `make` | Installs dependencies and builds. Run it first in a new checkout or worktree, and after changing `scss/` or a manifest. |
| `make lint` | ESLint on `src/`. Three `eqeqeq` errors in `src/site/sparkline.js` are upstream's; add no others. |
| `make test` | Unit tests and end-to-end tests, side by side, in under a minute. |
| `make shot ARGS="/sauce/friends"` | Screenshot of the real extension, saved to `builds/shot.png`. |
| `make browser` | Opens a visible browser with the extension on the real Strava, for the user to log in and test. The login stays in `~/.cache/sauce4strava-browser`: never read, copy or commit it. |

- `EACCES` in `~/.npm`: run `npm_config_cache=$(mktemp -d) make`.
- "No Chromium found": run `npx playwright-core install chromium`. Regular Chrome can't load the extension from
  the command line. `CHROMIUM=<path>` picks a specific one.

## Releasing the friends fork

1. Raise the version in `manifest_chromium_friends.json`: upstream's plus a fourth number (`8.11.0.2`). Update the
   first three after merging upstream.
2. Merge that to `master`, then tag the commit: `git tag friends-v<version> && git push origin friends-v<version>`.

`.github/workflows/friends-release.yml` then tests, builds and publishes the Chrome zip. It stops if the tag and the
manifest differ. The install steps in each release come from `.github/friends-release-notes.md`.
`make friends-package` builds the same zip locally, in `builds/`.

## Seeing a change

No Strava account is needed. `test/e2e/` runs the unpacked extension against a local mock of www.strava.com.
Screenshots use Strava's public stylesheets, the header is a rough copy, and all names are made up.

    make shot ARGS="'/sauce/friends?year=2026' --click .btn.scan --wait .results"
    make shot ARGS="/sauce/friends --options '{\"theme\": \"dark\"}' --size 390x844 --out builds/dark.png"

Run `node test/e2e/shot.mjs` for all options.
The page errors `Failed to fetch` and `Failed to get csrf token for Gear API` are expected: the mock doesn't
answer the requests behind them.

For a new feature, add the endpoints it reads to `routes` and its data to `fixtures` in
`test/e2e/mock-strava.mjs`, then add `test/e2e/<feature>.test.mjs`. Put pure logic in `src/common/lib.js` and
test it in `test/<feature>.js`, listed in `test/index.html`.

The mock only shows that the code works with the responses we expect. Say so when real Strava was not checked.

## Where things are

- `src/ext/boot.js`: decides which scripts and styles load on which Strava URL. Start here for a new page.
- `src/site/`: runs in the Strava page. `/sauce/*` pages replace Strava's 404 page.
- `src/bg/`: background worker. Strava requests go through `net.mjs`. `sauce.proxy.export()` makes a function
  callable from the page.
- `src/common/`: shared by both. `templates/`, `scss/`: one per page or view.
- `_locales/`: every text needs a message in all seven languages.
- `src/bg/friends.mjs`, `src/site/friends.js`: a small, complete example of a page with its own requests.
- Generated, don't edit: `css/`, `manifest.json`, `build.json`, `src/common/jscoop`, `src/common/jsfit`,
  `src/site/saucecharts`.
