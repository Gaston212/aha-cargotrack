# AHA CargoTrack product decisions

The workspace uses Supabase for authenticated shipment records. When Supabase is unconfigured, the demo keeps records in the browser. These decisions cover the current workspace and the remaining workflow details.

## Available in the demo

- Shipment names follow the AHA ShipTrack convention using the brand, model or cargo type, quantity and shipping mode. The internal reference remains searchable. Clicking a shipment name or **View Details** opens its details from the register and both alert lists.
- **Needs Attention** provides **Update ETA**, **Record Arrival**, **Remind Me Tomorrow**, and direct document actions. **Edit ETA** remains available from shipment details and the register.
- The editor covers the current shipment fields, milestones and clearance status. The Hamad Port inspection planner and the invoice-based fund estimate are available from the shipment workflow.

## Shipment entry, documents and search

- **New Shipment** supports manual entry alongside camera capture and PDF or image uploads. Use the same entry and review workflow for a Bill of Lading and a commercial invoice. Show proposed values and their source, let the user resolve conflicts and correct values, then apply selections explicitly. Allow edits and new documents after saving.
- Open the main shipment form directly from **New Shipment**. Saving a draft requires at least one meaningful shipment detail, with no dedicated draft-reference field. Assign a stable internal identifier and track both drafts and confirmed shipments by ETA.
- **Resume Shipment** restores form inputs, the last active section, document originals and previews, reviewed values and pending suggestions. Store originals privately while work is in progress and associate them with the shipment when saved. Keep saved shipment data intact until **Save Changes**. Provide deliberate discard.
- Use one B/L per shipment. Match duplicate shipments on **B/L number and cargo quantity**. When both match, notify the user and open the existing shipment to continue. When the B/L matches and the quantity differs, show the existing and extracted values for review. Booking references can help find a draft ahead of the B/L. The shipping line is supporting context.
- Default to one commercial invoice with an option to add more. Keep each invoice's number, date, currency, totals, item lines and original file. Show totals by currency. Confirm the legalisation rule for multiple invoices when building the individual invoice workflow.
- Display live partial-match search for internal and draft references, booking and B/L numbers, invoice and container numbers, supplier, vessel, ports and cargo descriptions.

## Cargo and containers

- A shipment carries either **Vehicles** or **Spare Parts**. For vehicles, capture the brand and model and group quantities by model. For spare parts, use the package count (PKG) as the shipment quantity. Preserve piece counts on invoice lines. Use these cargo quantity definitions for duplicate matching.
- Support an optional vehicle VIN list by PDF, Excel, camera capture or manual entry. Review extracted values and flag duplicates or incomplete coverage. Use explicit model associations when the source identifies them.
- Keep the declared container count independently of the optional identifier list. Capture numbers and the associated size (20 ft or 40 ft) manually, in bulk, or from the B/L. Show incomplete lists and discrepancies for review. Record one discharge date for the whole shipment.

## ETA, clearance and closure

- Save one route choice per shipment: **Hamad Port** or **Via Oman by Road to Warehouse**. The latter is an informational route option used mainly for TATA RORO and other applicable RORO shipments. Both routes end in Qatar.
- Apply the Hamad Port inspection planner and storage rule to shipments discharged at Hamad Port.
- Qatar is the final destination country for all shipments. Use **Qatar ETA** as the primary ETA and show **Qatar ETA pending** until it is entered. Keep the ETA and actual arrival of any intermediate port separate from the Qatar arrival.
- Display dates in English as `Thursday -26/11/2026`. Put ETA first in **Edit Shipment** and provide a direct ETA editor.
- Use **ETA Today** and **ETA Passed · Review Needed** when an applicable arrival remains unrecorded. Calculate tomorrow for reminders in the Qatar calendar. Show reminders inside the dashboard. Record actual intermediate arrival independently of final arrival.
- Operational movement follows **In Transit**, **Arrived at Port** (including waiting for berth), **Berthed**, and **Discharged at Port**. Record milestones when they occur. Passing an ETA triggers review.
- After discharge, expose **Pending Clearance**, **In Clearance**, and **Cleared**. A shipment can be **Cleared** before delivery. A **Delivered** shipment can still be open. **Closed** is a manual marker that the shipment is delivered and cleared and its expenses were sent outside the application. Editing remains available after closure. Stop active storage planning at delivery.
- Track **Original Documents** and **CAN** as received or not received. CAN can be recorded early and is marked received when clearance starts. Show missing original documents in orange within 14 days of destination ETA and in red within 7 days. Base these alerts on Qatar ETA. Review alert animation with the visual design.

## Hamad Port inspection and fund estimates

- Allow seven calendar days from actual discharge, counting the discharge date as the first day. **Inspection Planner** is temporary. Loading and inspection take place on the same day. Choose a start day and default daily capacity, optionally skip Friday inspections, and override the load or size mix for individual days. Replan with remaining quantities without changing the shipment count.
- For projected storage, bill all containers present at the beginning of each paid day, including the day they leave. A day begins at midnight Qatar time. In the first five paid days, the daily rates are QAR 75 for 20 ft and QAR 150 for 40 ft. Double these rates from the sixth paid day. A skipped inspection day can still accrue fees.
- Keep **Estimated Fund** visible after **Closed**. The existing estimate uses an entered USD invoice total, 3.64 QAR per USD, a 1.01 CIF factor, 5% customs duty and the legacy legalisation bands and shipping-mode charges. Charge traffic certificates at QAR 50 per vehicle for Vehicles shipments. Do not use these estimates as actual expense records.

## Inputs, tracking and cheques

- **Manage Inputs** and the shipment form can both add and manage names for brands, carriers and shipping lines. When an extracted name resembles an existing entry, show it for operator review.
- **Track Shipment** opens the recorded shipping line's tracking page and copies the B/L number. The user pastes the value on that site. Keep **Copy B/L** independently available. Offer container numbers for copying when known, and **Track Vessel** by IMO where available. ETA changes enter through the shipment editor.
- **Cheque Tracking** follows the legacy workflow as implemented in AHA ShipTrack, including cheque entry and scanning, shipping-line association, expiry status, editing, replacement and prior-cheque history. Preserve the legacy six-month expiry calculation and its less-than-30-day warning rule when porting this workflow.

## Analytics

- Use the VBA dashboard model on a cleaned analytics projection of shipment records. Detect date, measure and category roles, then generate KPI, trend, contribution, heat-map and ranking views.
- Select year, quarter or month according to available date coverage. Compare matching intervals with records in both periods. Date and measure selectors can override detection without editing shipments.
- Provide a unified executive summary and data-quality report with English and Arabic layouts, including filtered browser printing and PDF saving. Keep the shipment register in its own workspace page.
- Provide chart replay, chronological period playback and a guided presentation. Apply the selected Aurora accent throughout the workspace.

## Access and interface

- Start with personal use and invited accounts. Preserve the legacy permission split. The owner assigns the Admin role. A standard User can browse and search shipments, view shipment and cheque details, use Tracking Portals, view Analytics, and export the reports available to them.
- Sign in with a username and password. Supabase Auth uses `username@aha-app.com` as an internal address, as in the legacy app. Invitees choose an available username. Their invite code assigns User or Admin access at registration. The project owner shares each code manually and can change it independently in Supabase SQL Editor.
- Admins can create, edit, and delete shipments and cheques, replace cheques and maintain cheque history, import shipments from Excel, and manage brands, carriers, and shipping lines wherever editing is available. Enforce role checks in Supabase as well as in the interface.
- Authenticate with Supabase and enforce workspace membership when accessing records and private shipment documents. Maintain the same role split across shared inputs and cheque records.
- The application is in English and responsive across phone, tablet and desktop. Provide **Light**, **Dark** and **System** options during visual design.
- Reserve left navigation for **Dashboard**, **Shipments**, **Manage Inputs**, **Tracking Portals**, **Cheque Tracking** and **Analytics**. Review the design, logo and detailed Analytics workflow after settling the operational logic.
