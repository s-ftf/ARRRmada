# ARRRmada

A community directory of merchants who accept Pirate Chain (ARRR). Browse or search by name, products, services and tags. No account is needed to browse or submit a listing. Searches and image resizing run in the browser.

The repository contains every published record and image. Jekyll generates static HTML and three portable exports, [merchants.json](https://s-ftf.github.io/ARRRmada/merchants.json), [categories.json](https://s-ftf.github.io/ARRRmada/categories.json) and [tags.json](https://s-ftf.github.io/ARRRmada/tags.json). Anyone can fork the directory, mirror the output, propose a change or review the history. Browsing works without a database or live API. The submission form uses a Cloudflare Worker and GitHub.

The directory opens in grid view. Choose a section to browse its merchants A–Z, then choose a tag to narrow the results. Selecting a different tag replaces the first. Select the current section again to clear it and keep the search. The six sections stay in place as counts update. Each merchant counts once per matching section. Switch to list view for compact rows. Share the page URL to keep your filters and layout.

## Submit a listing

1. Search the [directory](https://s-ftf.github.io/ARRRmada/) first. For an existing listing, open the three-dot menu and choose **Suggest an edit**. Use **Report an issue** for problems that need investigation, such as a closed business.
2. Open [List a merchant](https://s-ftf.github.io/ARRRmada/listing_tool.html) for a new business. Explain what you offer and how to pay with ARRR. Add a public image or keep the current one on an edit. Choose a primary section and subsection, then up to five additional subsections.
3. Check the preview, complete the verification and submit. Save the link to the public pull request. No GitHub account is required for submissions.

Your details and image become public on GitHub when you submit, even if the proposal is declined. Do not include private information. A maintainer reviews every change before it appears on the site.

## Maintaining the directory

Open [pull requests](https://github.com/s-ftf/ARRRmada/pulls) and follow the [merchant review guide](https://s-ftf.github.io/ARRRmada/listing_review.html). The guide link in a form PR loads the proposed listing into an optional AI prompt with the current sections and tags. You can also enter a public PR number, PR link or pasted merchant JSON. The PR is attributed to the owner of the Worker’s GitHub token. Anyone can propose an edit, including a new destination for an existing merchant.

1. Confirm the business, website, redirects and ARRR payment method. Independently verify any destination change with the business. A working URL alone does not establish payment acceptance.
2. Inspect the diff. Each submission should change one record at `_data/merchants/<id>.json` and optionally one WebP in `assets/img/merchants/`. Review the image, wording and tag order. Keep the merchant ID and historical `legacy_tags`.
3. After verifying payment, you can add or update `"confirmed_on": "YYYY-MM-DD"` in the PR branch using GitHub’s file editor. The form never certifies a new merchant. A change to the website or payment instructions clears any previous confirmation.
4. Check CI, merge approved changes and delete the proposal branch. Close unwanted proposals without merging. Pages publishes the merged directory.

### Add a tag

A tag is a subsection in the form. With repository write access, open [Actions → Add tag](https://github.com/s-ftf/ARRRmada/actions/workflows/add-tag.yml), select **Run workflow** on `main`, choose a section, enter a name and optionally add comma-separated search terms. The run summary links to a PR. Merge or close that proposal before requesting another tag so the next ID is available.

The workflow chooses an ID above active and retired IDs, inserts the tag before General and validates the rebuilt directory. The new option appears in the form after publication. The directory filter appears once a merchant uses it. To run the same edit locally, use `SECTION=shopping TAG_NAME="Stationery" ALIASES="paper, pens" bundle exec ruby scripts/add-tag.rb`, check the diff and propose the change through Git.

- [Categories](_data/categories.yml) define the sections, their order and examples. Keep the section choices in the [tag workflow](.github/workflows/add-tag.yml) in sync.
- [Tags](_data/tags.yml) use stable numeric IDs. Each section has one `general: true` tag. Keep retired IDs in `legacy_ids` on the closest tag or section so old links still work.
- The first ID in a merchant’s `tags` array determines its primary subsection and section. Additional tags let the same listing appear elsewhere. Historical `legacy_tags` do not affect browsing.
- [Browse settings](_data/browse.yml) select which photos can fill their frames. Other images fit without cropping. Remove references here when retiring a listing.
- [Gateway research](GATEWAYS.md) covers Pirate BTCPay Server and the five previous integrations. Their [original data](_data/gateways.yml) is retained for reference.

## Enable submissions

See the [Worker setup and deployment guide](worker/README.md) for GitHub Pages, Cloudflare, Turnstile, runtime secrets, testing and the production domain. The Worker opens PRs. It never merges them. Tag proposals use a separate maintainer-only GitHub workflow.

## Payment and donation buttons

Choose a [button](https://s-ftf.github.io/ARRRmada/donation_buttons.html), paste your public Pirate Chain receiving address and try the preview. Copy the HTML into your site's HTML editor or download a standalone page. The generator checks the address format and checksum locally. It cannot verify ownership. Scan the published QR and compare the entire address with your wallet. The address is public and payments require manual confirmation.

The embed includes the original PNG, the QR code and a `pirate:` wallet link. It makes no requests to ARRRmada. The optional script opens a dialog with a copy button. Without the script, native HTML expands the address and QR below the button. The editor must preserve `details` and allow embedded data images.

To add a design, put its PNG in [button/](button/) and append its filename to [the list](_data/buttons.yml). Start donation filenames with `donate-`. Keep [donate_arrr.js](button/donate_arrr.js) and existing PNGs at their original URLs for older embeds. The self-contained script includes [Kazuhiko Arase's QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) under the MIT license.

## Local preview and checks

Use Ruby 3.4, Bundler and Node.js 22 or newer. From this directory, run

```sh
bundle install
bundle exec jekyll serve
```

Open [the local directory](http://127.0.0.1:4000/ARRRmada/). To check the published files, run

```sh
bundle exec jekyll build --safe
bundle exec ruby scripts/check-directory.rb --built
bundle exec ruby scripts/check-tags.rb
node scripts/check-badges.js
node scripts/check-submissions.mjs
```

The [check workflow](.github/workflows/check.yml) runs on pushes and pull requests. To host elsewhere, change the site URL, base path and repository in [the configuration](_config.yml), configure your own submission endpoint and Turnstile key, and publish the contents of `_site/`. Leave the two submission settings empty to disable submissions on a mirror. Use an empty base path for a root domain. Never edit generated files directly.

## Credits

The directory includes listings from [ARRRmada/ARRRmada.com](https://github.com/ARRRmada/ARRRmada.com/blob/e13939e1edab7d9a6a3199426e76c10efaf9ffd5/_data/merchants.yml), copyright (c) 2023-2025 ARRRmada, under the [MIT license](LICENSE).

[Project license](LICENSE). The ARRRmada compass, header GitHub icon, typography and base styles come from [s-ftf/pirate.black](https://github.com/s-ftf/pirate.black) under its [0BSD license](https://github.com/s-ftf/pirate.black/blob/main/LICENSE). The footer uses the official [GitHub logo](https://brand.github.com/foundations/logo). Font licenses accompany the files in `assets/fonts/`. The decorative map uses [Natural Earth public-domain coastlines](https://www.naturalearthdata.com/about/terms-of-use/). Merchant marks and images belong to their respective owners.
