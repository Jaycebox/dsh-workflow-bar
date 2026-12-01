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

- **Icon**: `icon:` must be a GitHub-hosted **raster** image (png/jpg/jpeg/webp,
  ~96px tile); SVG is refused. Without one the card shows the owner's avatar.
- **Screenshots**: add a `screenshots.json` next to `package.json` in this
  repository listing 1–8 image paths; the market picks it up on the next build,
  with no pull request here.
- **npm**: publishing links download counts automatically through the package's
  `repository` field; listing works the same without it.
- **Tarball**: only needed when the repository cannot be installed from source.
  This one can (`dsh plugin add github:Jaycebox/dsh-workflow-bar`), so no
  `tarball:` field.

## Requested change only

A submission PR adds that single file and touches no other entry; the generated
READMEs are rebuilt by maintainers after merge.

## Self-hosted DSH index (separate catalog)

The official DSH market reads format-1 indexes instead. `npm run index` writes
`index.json` beside this file, pinned to the current commit; host it publicly and
add the URL under Settings → plugin sources.
