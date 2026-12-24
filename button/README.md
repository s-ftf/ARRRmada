# Payment and donation buttons

[Open the payment button generator](https://s-ftf.github.io/ARRRmada/donation_buttons.html)

In [ARRRmada Maintenance](https://s-ftf.github.io/ARRRmada/maintenance.html), choose **Payment buttons → Add** or **Remove** and submit the proposal for review. Additions need a type, a design name and a standalone SVG up to 128 KB. The form offers a sample SVG and generates the filename and accessible label. Removing a design keeps its published SVG URL working.

## Contribute directly on GitHub

1. Put a self-contained SVG in this directory and add its filename and display name to [buttons.yml](../_data/buttons.yml). Start donation filenames with `donate-`.
2. Include a `viewBox`, an accessible label and unique IDs prefixed by design. Jekyll inserts each SVG into the page. Keep scripts, styles, external references and raster images out of the artwork.
3. Run `node scripts/check-badges.js` from the repository root and [preview the site locally](../scripts/README.md).

Keep [donate_arrr.js](donate_arrr.js) and existing PNGs at their original URLs for published embeds. The script includes [Kazuhiko Arase’s QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) under the MIT license.

[Payment gateway research](../GATEWAYS.md) · [Original gateway data](../_data/gateways.yml) · [Project overview](../README.md)
