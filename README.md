# ShopLedger · Legacy code workshop

**13 December 2026** · Node.js, Express, vanilla JavaScript and a JSON file

A shopkeeper sold two units of oil for ₹2,194.50. The customer opened the printable invoice and saw ₹2,378.88. Both screens used the same order. How did the bill grow by ₹184.38?

That question opened our investigation into ShopLedger, a retail and wholesale billing app. We followed three tickets from browser requests to saved records, wrote tests for the behaviour we found, and verified the fixes against a disposable copy of the shop data.

[Run locally](#run-locally) · [Architecture](#follow-a-sale) · [Workshop results](#workshop-results) · [Replay the bugs](#replay-the-bugs) · [Lessons](#what-we-learned)

## Workshop results

| Ticket | Before | Verified after the fix |
| --- | --- | --- |
| [Invoice and GST](#1-why-did-the-invoice-grow) | 7 of 8 sample invoices disagreed with the ledger | All 8 matched on tax and total |
| [Order history and Khata](#2-when-strings-look-like-dates-and-money) | A valid range returned no orders. A ₹500 payment produced a negative balance of ₹1,198,067.99 | 5 orders in range. Meera owed ₹732.01 |
| [Stock and cancellation](#3-who-owns-the-last-unit) | The last unit could not be sold. Cancelling a sale left stock depleted | Exact quantities accepted, overselling blocked and stock restored once |

The workshop finished with **21 passing tests** across three files. The original `data/db.json` retained its SHA-256 checksum. All checkout, cancellation and settlement experiments ran on copies.

## Run locally

Use Git, Node.js and npm. The workshop ran on Windows with Node.js 26.13.1. These commands work in PowerShell from a fresh checkout.

```powershell
git clone https://github.com/Arbaz-hai/shopledger-legacy-workshop.git
Set-Location shopledger-legacy-workshop
npm.cmd install --no-package-lock
npm.cmd test
npm.cmd start
```

Open [localhost:3000](http://localhost:3000). Stop the server with **Ctrl+C**. If the port is occupied, set `$env:PORT = '3100'` before starting and open [localhost:3100](http://localhost:3100). On macOS or Linux, use `cd` and `npm` in place of `Set-Location` and `npm.cmd`.

> **Use a disposable checkout for hands-on exercises.** The app writes orders, stock, settlements and audit records directly into `data/db.json`. Keep it local and use sample data. The automated tests use in-memory fixtures and require no running server.

The repository has no root lockfile. The install command preserves that state. Run **`npm test`** (or `node --test` directly) to execute the full regression suite.

## Follow a sale

The POS builds a cart. Checkout retrieves prices from the product catalog, checks available stock, applies a coupon and calculates Goods and Services Tax (GST). A Khata sale adds the bill to a customer's credit account. A settlement records money paid against that balance.

![ShopLedger architecture showing the browser, Express routers, numbered checkout calls, JSON store and separate invoice request](docs/architecture.svg)

[Open the architecture diagram at full size](docs/architecture.svg)

| Where to start | What to follow |
| --- | --- |
| [public/js/app.js](public/js/app.js) | `getSelectedCartItems()`, cart preview, order submission and settlement form values |
| [server.js](server.js) | Static UI, four routers mounted at `/api`, and the printable HTML invoice |
| [routes/](routes/) | Products and coupons, orders, customers, dashboard, pricing preview and reconciliation |
| [lib/](lib/) | Pricing, tax, coupons, stock, credit, order lifecycle, dates, invoices, reports and persistence |
| [config.js](config.js) | Shop details, GST mappings, coupon limits and default settings |
| [lib/store.js](lib/store.js) | Reads and rewrites the JSON file. Keeps the latest 100 audit events |

### One checkout request

1. The browser sends `POST /api/orders`. [routes/orders.js](routes/orders.js) calls `store.read()` and `inventory.find()` to rebuild each line with the catalog's ID, SKU, name, HSN code, price and requested quantity.
2. `inventory.check()` compares the combined quantity for each product with physical stock minus wholesale reservations.
3. `pricing.subtotal()` supplies the amount for coupon validation. `pricing.computeTotals()` returns the discount, per-line tax, split GST and final total.
4. For a Khata payment, `ledger.chargeOrderToKhata()` checks the account and credit limit before adding the bill.
5. `inventory.reserve()` deducts physical stock. `orders.add()` assigns an ID and date and stores the items, customer, payment mode, status, coupon and four summary amounts.
6. `store.appendAudit()` records the creation. `store.write()` saves the updated database and the route returns HTTP 201.
7. Later, `GET /orders/:id/invoice` loads the saved order. `invoice.render()` calls `computeInvoiceFigures()` and builds printable HTML.

## 1. Why did the invoice grow?

**Order #1004** provides a useful debugging example because both its GST slab and its coupon cap affect the result.

| Calculation | Original invoice | Checkout and corrected invoice |
| --- | ---: | ---: |
| 2 × ₹1,120 | ₹2,240.00 | ₹2,240.00 |
| SAVE10 discount | ₹264.32 | ₹150.00 |
| Amount used to calculate GST | ₹2,240.00 | ₹2,090.00 |
| GST rate | 18% | 5% |
| GST | ₹403.20 | ₹104.50 |
| **Amount due** | **₹2,378.88** | **₹2,194.50** |

The original invoice looked for `gstRate`. Checkout saved the product classification code (`hsn`) on each line and omitted that override. The invoice therefore used the default 18% rate. It also calculated 10% of ₹2,643.20, including GST, and skipped the ₹150 cap.

[Checkout pricing](lib/pricing.js) calculates the coupon against the subtotal. It distributes the discount proportionally across lines, rounds each taxable amount to paise and applies the rate from [tax.js](lib/tax.js). For HSN `1508`, the workshop configuration uses 5%. The resulting ₹104.50 splits into ₹52.25 CGST and ₹52.25 SGST.

[Invoice generation](lib/invoice.js) now calls the same `pricing.computeTotals()` function. It maps the returned lines into the existing printable rows. The [reconciliation report](lib/reports.js) checks both tax and total against saved amounts for each non-cancelled order.

**Try it.** Open [invoice #1004](http://localhost:3000/orders/1004/invoice) and compare it with the [GST reconciliation response](http://localhost:3000/api/reports/gst-reconciliation). Order #1008 is the control case. Its lines were already taxed at 18% without a coupon, so the old calculation happened to agree.

**Learning.** A passing example can hide a duplicated calculation. Choose fixtures that force the two implementations to disagree. [The invoice tests](test/invoice.test.js) include mixed slabs, a capped discount and a GST split with an odd paisa.

## 2. When strings look like dates and money

### Order history

Sorting `DD/MM/YYYY` text puts `30/01/2022` ahead of `15/03/2022` because the first two characters represent the day. The date picker supplies `YYYY-MM-DD`. Converting its values to display text made the range comparison fail in the same way.

[dates.normalizeDateKey()](lib/dates.js) now produces year-first keys for both inputs. [orders.list()](lib/orders.js) uses those keys for sorting and inclusive comparisons. Display dates remain in the original format.

**Try it.** Open the [January 30 through March 15 query](http://localhost:3000/api/orders?from=2022-01-30&to=2022-03-15). On the workshop data, the dates should appear in this order.

```text
15/03/2022   04/03/2022   18/02/2022   02/02/2022   30/01/2022
```

### Meera's Khata settlement

The browser reads a form input as text. The JSON payload can therefore carry `"500"` even when the cashier typed a number. JavaScript's addition operator concatenated it with the previous settlement total.

| Step | Original calculation | Corrected calculation |
| --- | --- | --- |
| Opening balance plus billed amount | ₹2,432.01 | ₹2,432.01 |
| Previous settlements | ₹1,200.00 | ₹1,200.00 |
| Add the payment | `1200 + "500" → "1200500"` | `1200 + 500 → 1700` |
| Remaining balance | −₹1,198,067.99 | **₹732.01** |

[ledger.recordSettlement()](lib/ledger.js) converts string input to a number and rejects non-finite, zero and negative amounts before changing the customer or creating a settlement. [The route](routes/customers.js) returns HTTP 400 on failure.

**Learning.** Test the value that crosses the HTTP boundary. A numeric-only unit test passed even when the form was broken. [The order and ledger tests](test/orders-ledger.test.js) check that rejected payments leave the entire fixture unchanged.

## 3. Who owns the last unit?

![Inventory example with eighteen physical units, two reserved units, a sale of sixteen and two attempts to cancel](docs/stock-flow.svg)

The shop had 18 units on the shelf. Two were held for wholesale quotes, leaving 16 available to sell. The original comparison rejected any request **equal to** the sellable amount. A second issue let separate lines for the same product pass individually even when their combined quantity exceeded stock.

[Inventory checks](lib/inventory.js) now add quantities per product before comparing them with availability. A cart containing 15 and 2 units of the same product fails when only 16 are available.

The name `reserve()` also made the cancellation bug easy to miss. The function actually deducts physical stock. The old `release()` looked for `productId` on lines that stored `id`, then attempted to reduce wholesale reservations. It now adds the quantity back to physical stock using the saved ID. The existing guard in [orders.cancel()](lib/orders.js) rejects a second cancellation.

**Learning.** Write down the state before, during and after an operation. [The inventory tests](test/inventory.test.js) check both stock and reserved counts, including the second cancellation. A successful HTTP response alone would have missed the missing stock.

## Replay the bugs

The [starting revision](https://github.com/Arbaz-hai/shopledger-legacy-workshop/tree/68c85a9) contains the original implementation. The [workshop changes](https://github.com/Arbaz-hai/shopledger-legacy-workshop/commit/2309c00) contain the fixes and regression tests.

From the current repository root, create a separate local clone and run the original three workshop test files against the old implementation. The commands use a new sibling folder named `shopledger-before`. Choose another name if that folder already exists.

```powershell
git clone --no-local . ../shopledger-before
if ($LASTEXITCODE -ne 0) { throw 'Clone failed. Check the destination folder.' }
git -C ../shopledger-before switch --detach 68c85a9
if ($LASTEXITCODE -ne 0) { throw 'Could not check out the historical revision.' }
New-Item -ItemType Directory -Path ../shopledger-before/test -Force | Out-Null
Copy-Item -Path ./test/invoice.test.js,./test/orders-ledger.test.js,./test/inventory.test.js -Destination ../shopledger-before/test/
Push-Location ../shopledger-before
node --test test/invoice.test.js test/orders-ledger.test.js test/inventory.test.js
Pop-Location
npm.cmd test
```

For the original workshop suite, the historical run produced **5 passes and 16 failures**, and the fixed run produced **21 passes and 0 failures**. The current full suite includes these and later regression tests. The original three files load application modules directly, so the historical clone needs no server or npm install for this exercise. The current full suite also includes HTTP-level tests and requires the dependencies installed above.

To investigate one ticket at a time, run any of these commands in the fixed checkout.

```powershell
node --test test/invoice.test.js
node --test test/orders-ledger.test.js
node --test test/inventory.test.js
```

## What we learned

1. **Characterize first.** Write a passing test that describes today's behaviour, even if the result looks wrong. Label it `CURRENT BEHAVIOUR:` so the next reader knows why it exists.
2. **Demonstrate the failure.** Add an expectation for the business rule and watch it fail against the original code. A test that already passes may be missing the triggering input.
3. **Make the smallest correction.** Reuse the checkout calculator, normalize comparison keys, validate payments before mutation and reverse the exact stock change made during checkout.
4. **Keep the controls.** Preserve the already-correct examples. Update only the characterization assertions that deliberately captured the old bugs.
5. **Verify the whole path.** Run the test suite, exercise the HTTP endpoints on copied data, read back the saved state and compare the original file checksum.

### Questions for the next workshop

- How should historical invoices retain their original GST rates and discounts if the shop changes its configuration?
- Should the order route reject zero and invalid quantities instead of converting them to one?
- How could a transaction protect stock, customer balances and order history if two cashiers write at the same time?

The current store rewrites one JSON file. The fixes prevent the demonstrated calculation errors. They do not repair existing corrupted balances or provide transactional storage.
