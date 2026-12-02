# Ki Lifestyle quote and invoice PDFs

Ki Lifestyle documents now use a dedicated A4 print layout with a purple/gold/green-and-white palette, the original Ki Lifestyle logo, saved business/contact details, client details, document reference, status, dates, an itemised service table, rand totals and notes/payment terms.

The business name and document content come from the saved quote or invoice. The requested logo was generated in gold, purple and green with chakra-colour accents. Service prices, contact information, bank details and tax registration are never invented. No additional tax is calculated. Issue dates use Africa/Johannesburg; saved validity/due dates remain calendar dates regardless of the device time zone.

Open a saved document in Quotes or Invoices and choose **Print / save PDF**, then use the print button in the document window. Choose the browser's PDF destination to save a copy. Sending still uses the existing email-draft flow; this change does not send a message or attach a PDF automatically.

The document editor pairs numbered business/client/pricing/terms sections with a live paper preview. On phones the preview expands on demand. Recent clients, saved business details/terms and service prices are reused from the signed-in member's latest 200 private documents; a service without a saved price remains unpriced. Prices, dates and terms are editable before saving. The list supports search and status filters, and distinguishes manually marked payment status from actual payment collection.

**Create invoice** copies a quote into a separate draft invoice, retaining the related quote reference and clearing its due date. It leaves the original quote unchanged. **Duplicate** creates a fresh draft and clears the prior date/reference link. **Save & open PDF** opens the printable saved record only after the server confirms its owner; a failed save keeps the editor and UUID for a safe retry, with no printable document presented as saved. Preview and printable documents use the same layout renderer.

The printable renderer is used for documents whose saved business name starts with Ki Lifestyle. Existing author-only document permission rules remain in place, including owner/admin exclusion from another member's private documents. The controller verifies the current author before printing. Print previews it opens are cleared and closed when the account or workspace eligibility changes. A saved/downloaded PDF is an independent copy.

No database migration or new API key is required for the document editor and PDF changes.

Checks:

- Existing local database tests: author-only RLS, exact cents, RPC writes, revision/retry handling and access revocation.
- Actual browser workflow with transport fixtures: quote and invoice PDFs, saved totals, script text escaping, date/time-zone formatting, invoice status/due date, mobile widths, fifty-row multi-page export and print-preview cleanup on account switch.
- Static build includes the versioned printable-renderer module.
- Efficiency browser check: recent client/service reuse, live safe-text preview and unpriced lines, confirmed-save PDF/retry, quote-to-invoice conversion, duplication, filters, account cleanup and 320/390px layouts.

`test-results/ki-lifestyle-quote-sample.pdf` and `test-results/ki-lifestyle-invoice-sample.pdf` are generated from the real renderer with clearly marked demonstration details and prices. They contain no live client records and do not establish live email delivery or real-device printing behavior.
