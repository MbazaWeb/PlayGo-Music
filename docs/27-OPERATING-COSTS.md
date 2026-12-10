# Operating costs and unit economics v1 draft
Do not assume free-tier infrastructure can support a commercial streaming service. All monetary figures below are illustrative USD assumptions, not vendor quotes; replace with verified pricing, taxes, region and contract terms before procurement.
## Capacity model
4-minute 128 kbps MP3=3.84 MB decimal; 16-bit stereo 44.1 kHz WAV=42.336 MB. One master + one rendition ~46.176 MB/track. 10k tracks ~462 GB, 100k ~4.62 TB; exclude artwork/versions/backups. 1m full plays ~3.84 TB delivered; partial plays scale with actual duration. Model storage GB-month, object reads/writes, CDN/Worker requests, queue/jobs, encoding CPU, PostgreSQL compute/disk/IO/backups, auth MAU, logs, email, monitoring and support. Include mobile store accounts, legal/accounting, fraud review, taxes, payment fees, distribution partner fees and reserves.
## Illustrative monthly scenarios
| Input | Pilot | Growth |
|---|---:|---:|
| Tracks | 10,000 | 100,000 |
| Full-equivalent plays | 100,000 | 1,000,000 |
| Audio delivery GB | 384 | 3840 |
| Eligible ad opportunities (assume 1 per 4 plays) | 25,000 | 250,000 |
| Fill (assume) | 40% | 60% |
| Valid filled impressions | 10,000 | 150,000 |
| Net CPM assumption | $2 | $3 |
| Illustrative ad receipts | $20 | $450 |
| Proposed creator share 55% | $11 | $247.50 |
| Platform share before operating expenses | $9 | $202.50 |
These examples deliberately expose weak early ad economics. Actual fill, CPM, valid traffic, geography, ad format, deductions and collection differ; sponsor contracts may add revenue. No creator payout guarantee.
## Formulas and decisions
Ad revenue = valid monetized impressions /1000 * net realized CPM + collected sponsorship/other eligible revenue. Platform contribution = retained eligible revenue - hosting, encoding, operations, payment and other costs not already deducted. Avoid double-counting deductions. Break-even impressions = 1000 * fixed costs / (retained net CPM - variable cost per thousand impressions), only if positive denominator. Track cost per active listener, cost per listening hour, revenue per thousand streams, fill, gross margin, runway and creator payout liability. Stress test low fill, low CPM, doubled storage, fraud, chargebacks and delayed receipts. Set budget alerts, upload quotas, lifecycle cleanup and monthly spending cap; never delete rights evidence solely to save cost. Validate R2/Supabase/Vercel/worker prices and partner contracts before implementation; no actual budget approved.