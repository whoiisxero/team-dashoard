# Owner Ki Lifestyle preview

The owner sidebar has **Business → Ki Lifestyle preview** (`kiLifestylePreview`). The route is visible to the current owner/admin account. It previews branding, the service catalogue, sample quotation/invoice PDFs, calendar layout and a local booking workflow. It is a layout/workflow preview, not a login as Carol or a live read of her account.

The component takes an owner-access predicate and no database client. Content is explicitly labelled sample data. PDF examples use the same Ki Lifestyle document renderer and logo as the prepared client changes. Booking forms update in-memory sample cards only. No real appointments are created, and no Gmail/Google connection is attempted. The preview clears local form state and closes sample document windows when account access changes.

No RLS, database grants, membership or private-record permissions change. Carol's saved documents, notes, appointments, Gmail data and credentials keep their existing protections.

For immediate local review, run `node scripts/build-ki-lifestyle-preview.mjs`. The resulting `test-results/Ki-Lifestyle-Owner-Preview.html` contains its scripts, styles and logo, and can be opened from a saved file. It uses a `connect-src 'none'` policy and works offline. This sample file contains no authenticated data; it does not need or grant a Quest login.

The in-app sidebar entry remains part of the local Carol update until publication is requested. The standalone preview gives the owner a reviewable result before that release.
