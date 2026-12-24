# Run ARRRmada locally

Use Ruby 3.4, Bundler and Node.js 22 or newer. The [automated checks](../.github/workflows/check.yml) use Node.js 24. Run these commands from the repository root.

## Preview the site

```sh
bundle install
bundle exec jekyll serve
```

Open [the local directory](http://127.0.0.1:4000/ARRRmada/). The local forms let you preview changes without opening pull requests. Edit the source files. Jekyll regenerates `_site/` on each build.

## Check a change

```sh
bundle exec ruby scripts/check-directory.rb
bundle exec jekyll build --safe
bundle exec ruby scripts/check-directory.rb --built
node scripts/check-badges.js
node scripts/check-submissions.mjs
node scripts/check-maintenance.mjs
```

The directory checks validate the source data and built pages. The button checks cover artwork, addresses and QR codes. Submission and maintenance tests simulate external services.

For code or design changes, open a pull request against `main`. Describe what changed and how you tested it. Include a screenshot for visual changes when useful.

[Directory data](../_data/README.md) · [Button designs](../button/README.md) · [Deployment and forks](../worker/README.md) · [Project overview](../README.md)
