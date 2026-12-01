# Market submission

The community list is a **one-file-per-plugin** catalog: `data/plugins/<owner>__<repo>.yml`
in [awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin).
`dshmarket` and the Discover page read the `plugins.json` that the site generates
from those files, so an entry is never submitted to `plugins.json` directly.

`awesome-dsh-plugin.yml` here is the exact file to copy into that pull request as
`data/plugins/Jaycebox__dsh-workflow-bar.yml`.

## Gates before opening the PR

| Check | Status |
|---|---|
| `package.json` declares `dsh.bundle` + a root `cordis.patch.yml` | yes |
| Real, working code in the repository | yes |
| Repository carries the `dsh-plugin` topic | yes |
| Repository is at least 1 day old | **not yet** — created 2026-12-02, submit after 2026-12-03 01:40 (+08:00) |
| One-line `description.en` ending with a period, no marketing | yes |

## Optional extras

- **Icon**: declared in `awesome-dsh-plugin.yml` as
  `assets/icon-256.png` — a GitHub-hosted 256×256 raster, which is the only kind
  the list accepts (SVG is refused). Regenerate it with
  `scripts/render-assets.py` if the mark changes.
- **Screenshots**: `screenshots.json` at the repository root declares
  `assets/panel-illustration.png`, which storefronts pick up on the next build
  with no pull request. That image is **rendered by `scripts/render-assets.py`,
  not captured from a live window**; replace it with a real capture when one is
  available and the declaration keeps working.
- **npm**: published as `dsh-workflow-bar@1.0.0` (npm account `he0zeng`). The
  listing needs no field for it — the market reads the mapping from the registry
  through the package's `repository` field, which points at the listed repo, and
  a hand-written `npm:` key in the entry is rejected by validation.
- **Tarball**: declared as the v1.0.0 GitHub Release asset
  (`releases/download/v1.0.0/…tgz`, a pinned tag with a versioned filename, which
  does not rot). Storefronts offer it instead of the build-from-source command,
  so users get a prebuilt install without an npm package. Re-cut it per release:
  `npm pack` → `gh release create vX.Y.Z <tgz>` → update the tag in
  `awesome-dsh-plugin.yml`.

## Requested change only

A submission PR adds that single file and touches no other entry; the generated
READMEs are rebuilt by maintainers after merge.

## Self-hosted DSH index (separate catalog)

The official DSH market reads format-1 indexes instead. `npm run index` writes
`index.json` beside this file, pinned to the current commit; host it publicly and
add the URL under Settings → plugin sources.
