# ARRRmada

**[Open the live demo on GitHub Pages](https://s-ftf.github.io/ARRRmada/)**

A community directory of merchants who accept Pirate Chain (ARRR). Browse or search by name, products, services and tags. No account is needed to browse or submit a listing. Searches and image resizing run in the browser.

The repository contains every published record and image. Jekyll generates static HTML and three portable exports, [merchants.json](https://s-ftf.github.io/ARRRmada/merchants.json), [categories.json](https://s-ftf.github.io/ARRRmada/categories.json) and [tags.json](https://s-ftf.github.io/ARRRmada/tags.json). The maintenance form uses a [directory snapshot](https://s-ftf.github.io/ARRRmada/maintenance.json) tied to the published commit. Anyone can fork the directory, mirror the output, propose a change or review the history. Browsing works without a database or live API.

The directory opens in grid view. Choose a category to browse its merchants A–Z, then choose a subcategory to narrow the results. Select the current category in the filter bar again to clear it and keep the search. Switch to list view for compact rows. Share the page URL to keep your filters and layout.

## Submit a listing

1. Search the [directory](https://s-ftf.github.io/ARRRmada/) first. For an existing listing, open the merchant card and choose **Suggest an edit**. Use **Report an issue** for problems that need investigation, such as a closed business.
2. Open [List your business](https://s-ftf.github.io/ARRRmada/listing_tool.html) for a new business. Explain what you offer and how to pay with ARRR. Use a 1200 × 600 px image if possible. You can keep the current image on an edit. Choose one category and the matching subcategory.
3. Optionally share a business email for questions. Anyone can see it in the public pull request. It stays out of directory records and exports.
4. Check both the gallery card and listing details, complete the verification and submit. Save the pull request link and check its Conversation tab for questions. No GitHub account is needed to submit or read a response. For help or if you haven’t heard back in 48 hours, share the link on [Pirate Chain Discord](https://piratechain.com/discord).

Read the [listing guidelines](https://s-ftf.github.io/ARRRmada/listing_guidelines.html) before submitting. Your website must mention Pirate Chain publicly and you must accept ARRR. Your details and image become public on GitHub when you submit, even if the proposal is declined. Do not include private information. A maintainer reviews every change before it appears on the site.

## Maintaining the directory

### Review a public listing

Open [pull requests](https://github.com/s-ftf/ARRRmada/pulls) and follow the [merchant review guide](https://s-ftf.github.io/ARRRmada/listing_review.html). The guide link in a form PR fills in the AI review prompt with the proposed listing and current categories. You can also enter a public PR number, PR link or pasted merchant JSON. Run the prompt and verify the report’s findings during your manual review.

GitHub attributes the PR to the owner of the Worker’s token. The automated commit uses the name `ARRRmada submissions`. The public form does not verify the submitter’s identity, email or connection to the business. Anyone can propose an edit, including a new destination for an existing merchant.

1. Check the domain and redirects for impersonation, phishing and malware. Independently confirm changes of destination with the business.
2. Check website suitability and find the public reference to Pirate Chain. Confirm how customers pay with ARRR, including any invoice process.
3. Compare the proposed description, image, payment instructions and categories with the business. In **Files changed**, expect only the merchant’s JSON record, WebP image or both.
4. If the listing meets the guidelines and the directory checks pass, merge the PR. GitHub Pages publishes merged changes. To request changes or decline, use the guide’s comment templates. Leave the PR open for changes or close it if declined. Send questions to the optional email in the PR or use the merchant’s official website.

The Worker records the original submission date in UTC as `submitted_on` for new merchants. Edits preserve that date. Imported listings with no known date stay undated. ARRRmada does not endorse listed businesses or guarantee that payment options are current.

### Propose maintenance

Use [Directory maintenance](https://s-ftf.github.io/ARRRmada/maintenance.html) to prepare one pull request with multiple actions. The editor is public. Submitting requires a GitHub account with write access to this repository.

1. Choose an action. Add, edit or remove a category or tag, or edit or remove a merchant. For a new listing use [List your business](https://s-ftf.github.io/ARRRmada/listing_tool.html).
2. Complete the fields, add an optional pull request note and choose **Add to proposal**. Later actions see earlier changes. For example, create a category, add a tag to it, then assign that tag to a merchant.
3. Check the list. Edit or discard actions as needed. Remove dependent actions first. Complete Turnstile, choose **Create pull request** and sign in with GitHub in the same tab.
4. Review the proposed actions and their effect on the directory. Check for other pending proposals that allocate the same new tag IDs. Verify payment details and destinations independently. Action notes, review decisions and follow-up comments stay in the GitHub pull request.

The form creates a General tag for each new category. Removing a category moves its tags and merges General into the chosen destination. Removing a tag requires a replacement. Image replacements use new filenames. Removing a merchant clears its cropping preference and keeps image files intact.

- [Categories](_data/categories.yml) define the sections, their order and examples.
- [Tags](_data/tags.yml) use stable numeric IDs. Each section has one `general: true` tag. Keep retired IDs in `legacy_ids` on the closest tag or section so old links still work.
- Each merchant’s `tags` array contains one subcategory ID. Its parent in `_data/tags.yml` determines the category. Historical `legacy_tags` do not affect browsing.
- [Browse settings](_data/browse.yml) select which photos can fill their frames. Other images fit without cropping. Remove references here when retiring a listing.
- [Gateway research](GATEWAYS.md) covers Pirate BTCPay Server and the five previous integrations. Their [original data](_data/gateways.yml) is retained for reference.

## How the demo is deployed

For a new fork or a change of owner, follow [Transfer ARRRmada](https://s-ftf.github.io/ARRRmada/transfer.html). Enter your destination repository and public URLs to personalize the setup prompt, configuration examples and verification commands.

GitHub Pages publishes the Jekyll site from `main`. Both submission forms use Cloudflare Turnstile. The maintenance form also requires GitHub sign-in and repository write access. Both forms send proposals to the same Cloudflare Worker, which opens pull requests for review. Merging a PR publishes the directory changes.

The [GitHub Actions workflow](.github/workflows/deploy-worker.yml) tests and deploys `arrrmada-submit` when the Worker code, its configuration, the shared maintenance logic or the workflow changes on `main`. Its deployment token is limited to that Worker. Routine directory edits only require the Pages build.

See the [Worker setup guide](worker/README.md) for credentials, sign-in settings, testing and the production domain.

## Payment and donation buttons

Choose a [button](https://s-ftf.github.io/ARRRmada/donation_buttons.html), paste your public Pirate Chain receiving address and try the preview. Copy the HTML into your site's HTML editor or download a standalone page. The generator checks the address format and checksum locally. It cannot verify ownership. Scan the published QR and compare the entire address with your wallet. The address is public and payments require manual confirmation.

The copied HTML contains the button artwork and QR code as inline SVGs, plus a `pirate:` wallet link. It needs no external files. The optional script opens a dialog with a copy button. Without it, the browser expands the address and QR below the button. The editor must preserve `details`, `summary` and inline SVG. **Download SVG** saves just the artwork without the address.

To add a design, put a self-contained SVG in [button/](button/) and add its filename and display name to [the design list](_data/buttons.yml). Start donation filenames with `donate-`. Use a `viewBox`, an accessible label and unique IDs prefixed by design. Jekyll inlines these files directly, so review them as HTML and keep them free of scripts, styles, external references and raster images.

Keep [donate_arrr.js](button/donate_arrr.js) and existing PNGs at their original URLs for older embeds. The self-contained script includes [Kazuhiko Arase's QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) under the MIT license.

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
node scripts/check-badges.js
node scripts/check-submissions.mjs
node scripts/check-maintenance.mjs
```

The [check workflow](.github/workflows/check.yml) runs on pushes and pull requests. To host elsewhere, change the site URL, base path and repository in [the configuration](_config.yml), configure your own submission endpoint and Turnstile key, and publish the contents of `_site/`. Leave the two submission settings empty to disable submissions on a mirror. Use an empty base path for a root domain. Never edit generated files directly.

## Credits

The directory includes listings from [ARRRmada/ARRRmada.com](https://github.com/ARRRmada/ARRRmada.com/blob/e13939e1edab7d9a6a3199426e76c10efaf9ffd5/_data/merchants.yml), copyright (c) 2023-2025 ARRRmada, under the [MIT license](LICENSE).

[Project license](LICENSE). The ARRRmada compass, header GitHub icon, typography and base styles come from [s-ftf/pirate.black](https://github.com/s-ftf/pirate.black) under its [0BSD license](https://github.com/s-ftf/pirate.black/blob/main/LICENSE). The footer uses the official [GitHub logo](https://brand.github.com/foundations/logo). Font licenses accompany the files in `assets/fonts/`. The decorative map uses [Natural Earth public-domain coastlines](https://www.naturalearthdata.com/about/terms-of-use/). Merchant marks and images belong to their respective owners.
