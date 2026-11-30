# Trader Connect funded wholesale: proposed operating flow

Status: design for local implementation, not a live payment flow. The current
supplier sheet asks for both shop and subscriber prices. The current order
action records a manual order; it does not debit a wallet or issue an invoice.

## Responsibilities and handoffs

1. The wholesaler signs in with its own login and submits its SKU, product,
   pack size, list price, available packs, lead time and delivery area.
   The wholesaler may propose a discount privately. Only an authorised Duranki
   pricing administrator approves the supplier cost and the trader selling
   price. A changed price creates a revision for review; it never changes a
   confirmed order. Existing published offers need an explicit cutover policy.
2. Every Trader Connect member can compare the shop and approved subscriber
   prices per pack. Only a member paid up for Wholesale Ordering in that
   community can check out. The subscription fee is separate from stock spend.
3. The grant administrator selects approved traders, enters a round reference
   and amount per trader, reviews the batch total and submits. Debit the funded
   Trader Connect grant wallet and credit each ordinary member wallet. These
   are general-purpose funds, not a stock allowance. Monthly subscriptions,
   funeral premiums and goods should debit this same balance on authorised
   checkout; a grant credit alone is not payment for any service.
4. At checkout show quantities, pack sizes, approved prices, delivery point,
   order cutoff, total and available balance after purchase. Recheck membership,
   subscription, price revision, inventory and balance on the server. In one
   MariaDB transaction reserve stock, remove the total from available funds,
   and write the order lines and corresponding ledger entries. A retry returns
   the same receipt. An insufficient balance, changed quote or missing stock
   places no order and moves no funds. Do not combine independent document
   writes and wallet calls to simulate an atomic checkout.
5. At cutoff, group confirmed lines by supplier, collection hub, delivery
   window, SKU, pack size and agreed supplier cost. Create one bulk purchase
   order per supplier/hub/window, retaining the underlying trader line IDs.
   Suppliers see aggregate quantities, not trader wallet balances or grant
   amounts. They acknowledge quantities and flag shortages before dispatch.
6. Duranki issues Trader Connect an invoice for the accepted batch, with a
   batch reference and a restricted trader-allocation annex. Track invoice
   issued, part-paid and settled separately from order or delivery status.
   Record settlement against a verified payment reference. Record what is
   payable to the wholesaler separately. Settlement must never debit a trader
   wallet again. The invoice basis, delivery charges, fees, tax treatment
   and who actually pays the wholesaler must be agreed before enabling this.
7. At the hub, a receiving clerk counts packs by purchase order and SKU and
   records damaged or missing goods. The platform produces a trader-specific
   pick list and collection reference. At handover the clerk records actual
   quantities against each line, verifies the trader or authorised collector,
   and issues a receipt. A collection code cannot collect the same goods twice.
8. Report undelivered quantities separately. Allow an explicit backorder with
   an agreed deadline or cancel the remainder, release unused allowance and
   issue any corresponding invoice credit. No silent substitution or price
   increase. Preserve original orders, receipts and ledger entries; make
   corrections through linked reversal entries.

## Example acceptance scenario

Trader A orders 3 cases and Trader B orders 2. Shop price is R120 per case;
Duranki approves R100 for subscribers. Checkout removes R300 and R200 from
their available allowances. The wholesaler sees one order for 5 cases; the
hub sees two pick lists for 3 and 2 cases. Assuming no other charges and an
invoice at the trader selling price, Trader Connect receives one R500 invoice.
Settlement changes its outstanding balance, not either trader's balance.
If one of B's cases is cancelled, restore R100 to B only and reduce the invoice
by R100 through a credit if already issued.

## Implementation and release gates

- First release: split supplier submission from Duranki price approval; update
  the spreadsheet and both dashboards, and test owner and pricing permissions.
- Second release: introduce grant rounds, restricted balances, transactional
  checkout and an order ledger in MariaDB. Exercise duplicated and concurrent
  checkouts, failed writes and crash recovery with synthetic money only.
- Third release: supplier batches and acknowledgements, invoicing, settlement
  reconciliation, hub receipt, individual collections and shortages.
- Index by community, trader, supplier, batch and status; paginate catalogues
  and pick lists. Load-test realistic checkout peaks and batch close with
  10,000 synthetic members. A membership-list test alone is not sufficient.
- Before live funding, reconcile every batch: ordered quantities equal
  delivered plus cancelled plus outstanding; wallet commitments match open
  lines; invoice less credits and matched payments equals balance outstanding.
  Pilot one supplier and one hub on dev before extending to more traders.
