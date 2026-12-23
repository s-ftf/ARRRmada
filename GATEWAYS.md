# ARRR payment gateway review

Reviewed December 22, 2026. **We do not recommend any of the five previously listed integrations for new deployments.** This review covers public code, documentation and service availability. We did not make payments or test live stores.

Pirate Chain has [two address formats](https://docs.piratechain.com/docs/configuration/advanced/), Sapling (`zs1`) and Ironwood (`pirate1`). Existing [Sapling addresses remain supported](https://piratechain.com/blog/pirate-chain-monthly-update-october-2026/), but a [current node](https://github.com/PirateNetwork/pirate/blob/v6.0.14-b14db80/src/wallet/rpcwallet.cpp#L3685-L3702) defaults to Ironwood when a gateway calls `z_getnewaddress()` without specifying a pool. The two address formats matter for both storage and payment detection.

## Pirate BTCPay Server — direct ARRR integration, Ironwood checkout unverified

Pirate Chain [announced direct ARRR checkout in November 2025](https://piratechain.com/blog/pirate-chain-monthly-update-november-2025/). Merchants need [Pirate Network’s self-hosted BTCPay setup](https://github.com/PirateNetwork/pirate-btcpay). The five integrations below came from the previous directory. Pirate BTCPay was reviewed separately.

- The [default Docker setup](https://github.com/PirateNetwork/pirate-btcpay/blob/b63a1c975b6158e56e75057176ec30fcf3a2e38b/docker/docker-compose.yml#L15-L40) pins the [wallet service to v0.1.1](https://hub.docker.com/r/kardingson/pirate_btcpay_walletd/tags). The main branch [generates Sapling addresses](https://github.com/PirateNetwork/pirate-btcpay/blob/b63a1c975b6158e56e75057176ec30fcf3a2e38b/walletd/src/db.rs#L201-L230) and [scans Sapling outputs](https://github.com/PirateNetwork/pirate-btcpay/blob/b63a1c975b6158e56e75057176ec30fcf3a2e38b/walletd/src/chain.rs#L85-L103).
- The separate [dev-ironwood branch](https://github.com/PirateNetwork/pirate-btcpay/blob/d8fc349445028827754490473d2e98ed124cf723/pirate-btcpay-walletd/src/routes.rs#L60-L123) includes both address types. Its [configuration](https://github.com/PirateNetwork/pirate-btcpay/blob/d8fc349445028827754490473d2e98ed124cf723/README.md#L124-L128) requires both viewing keys after activation. [Wallet testing](https://github.com/PirateNetwork/pirate-btcpay/commit/09f76c11b) covers address generation. We could not verify that a payment to a new Ironwood invoice reached confirmed status in a current store.

## Cryptocurrency Checkout — current support unverified

The provider [lists ARRR](https://cryptocurrencycheckout.com/coin/pirate). Its public [WooCommerce](https://github.com/CryptocurrencyCheckout/woocommerce-gateway/blob/27a36c8071b2ec03dc728a519a74f5871f3c1032/cryptocurrencycheckout-woocommerce-gateway/cryptocurrencycheckout-woocommerce-gateway.php#L1031-L1046) and [WHMCS](https://github.com/CryptocurrencyCheckout/WHMCS-Payment-Gateway/blob/f130f2a51f585db9a9e8013c6e86786f479eaef4/modules/gateways/cryptocurrencycheckout.php#L924-L938) connectors last changed in September 2024. They forward the ARRR address to a hosted validator. The public code does not establish whether that service accepts Ironwood addresses or detects payments to them.

## VerusPay — payment detection at risk

The [November 2021 plugin](https://github.com/monkins1010/VerusPay/blob/7096934b447b72393007813d20b30bf61b3db149/wc-veruspay-gateway.php#L301-L305) requests the default address even in Sapling mode. Its [ChainTools payment check](https://github.com/monkins1010/ChainTools/blob/ba57e353135ac5489e6f3aa28d76b3f803127f24/index.php#L389-L411) recognizes only the `zs` prefix for shielded receipts. A `pirate1` address takes the wrong branch.

## PiratePay — incompatible with the default address length

The [August 2021 controller](https://github.com/CryptocurrencyCheckout/PiratePay/blob/c41d1e0023a19f9c5e65240da29e594001300732/app/Http/Controllers/API/V1/PirateController.php#L230) requests the default address. Its [database column](https://github.com/CryptocurrencyCheckout/PiratePay/blob/c41d1e0023a19f9c5e65240da29e594001300732/database/migrations/2020_08_28_050722_create_transactions_table.php#L27) holds 80 characters. An Ironwood mainnet address needs **82**. The [`pirate1` prefix](https://github.com/PirateNetwork/pirate/blob/v6.0.14-b14db80/src/chainparams.cpp#L215) takes seven characters, the [43-byte address](https://github.com/PirateNetwork/pirate/blob/v6.0.14-b14db80/src/zcash/Zcash.h#L109) [encodes to 69](https://github.com/PirateNetwork/pirate/blob/v6.0.14-b14db80/src/key_io.cpp#L328), and the [checksum](https://github.com/PirateNetwork/pirate/blob/v6.0.14-b14db80/src/bech32.cpp#L127-L156) adds six.

## Shopify script — installation method retired

The [March 2019 guide](https://medium.com/piratechain/piratechain-raises-anchor-on-the-shopify-plugin-6c5819726f07) uses a Liquid snippet, a Sapling address and manual payment checks. [Shopify retired Additional Scripts](https://shopify.dev/docs/storefronts/themes/architecture/layouts/checkout-liquid) on the Thank you and Order status pages in August 2025. This finding applies to that snippet.

## OpenCart — unavailable dependencies

The 2019 controllers for [2.2](https://github.com/LordTricky/Pirate-Coin-Payment-Module-For-Opencart-2.2/blob/master/catalog/controller/payment/pirate.php#L38-L79) and [3.0.3.2](https://github.com/LordTricky/Pirate-Coin-Payment-Module-For-Opencart-3.0.3.2/blob/master/catalog/controller/extension/payment/pirate.php#L34-L83) record an address and require manual payment verification. During review, the optional Google Charts QR endpoint returned HTTP 404 and the Graviex host used by the [exchange rate script](https://github.com/LordTricky/Pirate-Coin-Payment-Module-For-Opencart-3.0.3.2/blob/master/cronjobs/updatearrrpricedinusd.php#L32) failed to resolve.

## How to propose an update

Open an issue or pull request with the maintained source or provider documentation, tested versions and a dated, reproducible testnet checkout. Show that the full receiving address survives storage and display, the amount is correct, and the merchant can match a confirmed payment to the right order. Identify any manual steps and which address formats were tested.
