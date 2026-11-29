# Payment map

`make.mjs` draws `assets/payment-map-en.png` and `assets/payment-map-zh.png`, the picture of payment methods by region shown on the organization profile and in the [Payments Registry](https://github.com/paychacha/payments-registry) README.

```bash
node tools/payment-map/make.mjs --logos <folder of logos> --playwright <folder with node_modules/playwright>
```

- **Data**: the registry's published `registry.json` (the latest by default; `--registry <path or address>` for another).
- **Logos**: files named `<method id>.<svg|png|webp|jpg>`. They are not kept in this repository or in the registry; paychacha.com's own copy is used. A method without a file gets its initial.
- **Which methods**: chosen by rule, described at the top of the script. `drawn.json` lists what the current pictures show and the registry commit they were drawn from.

Draw the pictures again when the registry's data changes enough to change them.

Logos and brand names belong to their owners and are shown only to identify each payment method. They are not open data, and their use does not imply any affiliation or endorsement. To have a mark removed, write to hello@paychacha.com or open an issue.
