# Directory data

[Submit a listing](https://s-ftf.github.io/ARRRmada/listing_tool.html) · [Review a listing](https://s-ftf.github.io/ARRRmada/listing_review.html) · [ARRRmada Maintenance](https://s-ftf.github.io/ARRRmada/maintenance.html)

| File | What it controls |
| --- | --- |
| [merchants/](merchants/) | One JSON file per merchant. The filename is the listing ID. The single ID in `tags` selects a subcategory and its parent category. |
| [categories.yml](categories.yml) | Category names, order and examples. |
| [tags.yml](tags.yml) | Subcategory names and stable numeric IDs. Each category has one `general: true` tag. Keep retired IDs in `legacy_ids` so existing links work. |
| [browse.yml](browse.yml) | Photos that can fill their frames. Other images fit without cropping. |
| [buttons.yml](buttons.yml) | Payment and donation designs, grouped by type with [SVG artwork](../button/README.md). |
| [Merchant images](../assets/img/merchants/) | WebP files referenced by merchant records. |

Jekyll publishes [merchants](https://s-ftf.github.io/ARRRmada/merchants.json), [categories](https://s-ftf.github.io/ARRRmada/categories.json) and [tags](https://s-ftf.github.io/ARRRmada/tags.json) as JSON. The maintenance form uses a [snapshot](https://s-ftf.github.io/ARRRmada/maintenance.json) tied to the published commit.
