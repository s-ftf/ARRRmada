# Example AI review report

This example was adapted from a report generated with the [AI review prompt](https://s-ftf.github.io/ARRRmada/listing_review.html#prompt). Its findings apply to the revision and review date below.

## ARRRmada · 24 December 2026 UTC

[PR #3](https://github.com/s-ftf/ARRRmada/pull/3) · [Files changed](https://github.com/s-ftf/ARRRmada/pull/3/files) · [Revision `ddb3378`](https://github.com/s-ftf/ARRRmada/commit/ddb3378ce7ea3945acd2a08ae1b186c110d949bc)

**Merchant** — ARRRmada, `arrrmada.com`

**Offer** — A community directory of Pirate Chain merchants and payment integration resources.

> **Provisional recommendation — Hold for evidence.** The site prominently mentions Pirate Chain. The review could not confirm who receives donations through the demonstration button. The homepage also raises a general-audience concern, and the proposed category needs correction.

## 1. Domain safety

**Recognized hostname.** Confidence was high in the association with Pirate Chain. Evidence about current security was limited.

- The exact hostname matched Pirate Network’s official media kit and Pirate Chain’s August 2025 update.
- The isolated browser stayed on the submitted HTTPS hostname. No visible deceptive redirect, impersonation, phishing prompt or security warning appeared during the visits.
- CuteStat reported no Google Safe Browsing issues on 27 July 2024. HypeStat reported a favorable reputation, but its displayed redirect evidence dated from January 2022. Both sources were stale.

The review found no specific evidence of a malicious destination. The complete redirect chain and current malware status remained unverified. The GitHub author’s identity does not establish ownership of the merchant site.

## 2. Website suitability

**Functional directory with a general-audience concern.** Confidence was high.

All five first-party pages loaded. The homepage offered merchant search, category navigation and links to external stores. Visitors transact with the listed businesses. The FAQ described free listings and Discord support. The footer included a contact link.

- **General audience.** The homepage promoted an adult-oriented bookseller with an adult-themed description. This appeared inconsistent with the [listing guidelines](https://s-ftf.github.io/ARRRmada/listing_guidelines.html). The reviewer did not open the external destination.
- **Directory reliability.** Numerous merchants carried warning or inactive labels. These were the directory’s own classifications and did not independently establish fraud.

The review found no substantiated evidence of fraud. It did not test external merchants, contact responsiveness or fulfillment.

## 3. Pirate Chain evidence

### Public mention — Found

**High confidence.** The following references appeared on the merchant’s own public pages.

| Page | Evidence |
| --- | --- |
| `https://arrrmada.com/` | The hero displayed “$ARRR accepted here” and the introduction explained ARRR. |
| `https://arrrmada.com/` | The repeated footer described merchants accepting “Pirate Chain ($ARRR)”. |
| `https://arrrmada.com/faq` | The About and merchant sections discussed Pirate Chain, payment acceptance and donations. |
| `https://arrrmada.com/payment_gateways` | The heading read “Accept ARRR Payments for Your Business”. |
| `https://arrrmada.com/donation_buttons` | A “DONATE PIRATE” demonstration appeared alongside acceptance badges and instructions for entering a Pirate Chain address. |
| `https://arrrmada.com/listing_tool` | The merchant onboarding page encouraged accepting ARRR. |

### ARRR payment — Unverified

**High confidence in the observed page content, low confidence in recipient attribution.**

The strongest evidence came from `https://arrrmada.com/donation_buttons`. The page described a demonstration button that reveals an address and QR code. The button contained a Pirate payment link. The surrounding instructions explained how visitors could create buttons with their own addresses.

The page did not identify ARRRmada as the beneficiary of the demonstration address. The FAQ allowed donation-supported sites and described free listings. The gateway page explained payment integration. Neither established how to pay ARRRmada directly.

The reviewer did not activate the payment link, connect a wallet or send funds.

## 4. Listing quality

**High confidence in the record comparison, moderate confidence in image presentation.** The revision matched the supplied JSON and contained the two expected file additions.

| Element | Assessment |
| --- | --- |
| Name and URL | Consistent with the website. |
| Description | Accurate, though it omitted payment integration resources. |
| Payment instructions | Included the typo “locate don” and an unverified donation claim. |
| Duplicate check | No match by name, hostname or ID among the 35 published records. |
| Category and tag | The submitted tag, Privacy & security (`39`), was valid but a poor fit. |
| Submission date | `2026-12-24` matched the UTC request date. |

**Recommended classification** — Tech & Privacy → Crypto tools & advice (`12`). The directory helps people discover cryptocurrency merchants and understand payment tools.

**Image review** — The proposed WebP measured 322 × 112 px (about 2.88:1) and 15.4 KB. Its compass matched a public ARRRmada badge. The logo should fit the gallery without cropping, though small lettering may lose clarity. The larger view may look soft. The white lettering appeared readable on a dark background.

The reviewer inspected the image and the two layouts separately. The exact rendering of the submitted image in both previews remained unverified.

## Suggested edits

- **Description** — “A community directory of merchants accepting Pirate Chain (ARRR), with tools for integrating payments.”
- **Tag** — Change `[39]` to `[12]`.
- **Payment** — Identify the exact public page and button once the donation recipient is confirmed.
- **Image** — Prefer a higher-resolution 2:1 image with adequate contrast and space below the logo. The form recommends 1200 × 600 px.

## Draft question for the merchant

> Could you please share the exact public URL confirming that ARRRmada itself accepts ARRR donations, or update the donation page to identify the recipient and explain how to donate?

## Remaining checks

- Confirm the donation beneficiary.
- Assess the homepage content against the general-audience guideline.
- Check the submitted image in both listing previews.
- Verify current domain reputation.

**Hold for evidence.** Donation attribution and the general-audience concern remain unresolved. The maintainer makes the final decision. The review made no changes to the PR and sent no comments, approvals or messages.
