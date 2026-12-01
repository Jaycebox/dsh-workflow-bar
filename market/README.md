# Market submission files

Two different catalogs can list this plugin; both files here are inputs, not
runtime code.

## Community market (awesome-dsh-plugin)

`dshmarket` and the Discover page read `https://awesome-dsh-plugin.com/plugins.json`.
That file is generated from
[awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin),
so listing the plugin means one pull request there.

Open `awesome-dsh-plugin.entry.json`, replace the `owner`/`url`/`install`/`icon`
placeholders if your GitHub account differs from `youcanyouup`, and add it to
the registry's plugin list in the pull request. Commands the maintainers run
(`install`, `version`, `npm`, star/download counts, capability scan) fill the
remaining fields on their side.

## Official DSH market index (self-hosted)

`../scripts/make-index.mjs` generates `index.json` in this directory as a
format-1 index pinned to the current commit:

```bash
npm run index
git add market/index.json && git commit -m "market: index v1.0.0"
```

Serve it from any public URL — a repository raw link is enough — and add that
URL under Settings → plugin sources. Re-run the script for every release,
because the pinned `commit` and `version` come from the checkout.
