# Questions to take to lawyers before any finance feature goes live

This is a question list, not legal advice. Laws differ by country and change often. Book separate time with
**(a) a fintech and securities lawyer** and **(b) a data protection lawyer**, in the countries you plan to start in.

## Securities and lending

1. Is an income-share advance to an artist treated as a **loan**, a **security**, or something else, in each country (for example Nigeria, Ghana, Kenya, South Africa, Senegal, Côte d'Ivoire)?
2. What **licence or registration** does making these advances require? Can a licensed partner make them while we only refer artists, and what are we allowed to say in marketing while we do?
3. Are there **interest rate, fee, or disclosure** rules (plain-language terms, cooling-off periods, a cap on total repayment)?
4. If outside investors fund the pool, does that make it a **collective investment scheme** or a fund that needs its own approval?
5. If the pool is ever offered to investors in the US or EU, what rules apply there?
6. Can we collect repayments from **royalty or show income**, and what happens to repayment when the artist's income is in local currency and the pool is in dollars?
7. What is the safest legal structure for a **pilot**: a referral fee, a partnership with a licensed lender, or a small ring-fenced vehicle?

## Artists' rights

8. Which agreements must be **written, signed and kept** (consent to use their data, consent to income verification, the financing terms)?
9. Do artists need **independent legal advice** before signing, and can we pay for it?
10. How do advances interact with their existing **label, publishing or management contracts** (which may already claim the same income)?
11. What are our duties if an artist **cannot repay** (forgiveness, restructuring, collections limits)?

## Data and chart

12. What do we need in place to use **streaming data** from artist exports, platform APIs and paid data providers (terms of use, redistribution rights)?
13. Which **data protection laws** apply to artists' income and personal data (for example the data protection laws of Nigeria, Kenya, South Africa and Ghana, and GDPR for people in Europe), and what are the rules on cross-border transfers?
14. If we publish a ranking, what is our exposure to **defamation or unfair-competition claims** if an artist disputes their place or is flagged "under review"?
15. How do we handle **takedown requests** and corrections, and should the process be in our terms?

## Corporate

16. Should media, data and finance be **separate legal entities**, and where should each be incorporated?
17. How should we structure the firewall so **conflicts of interest** are disclosed and managed (an editorial board, a published policy)?
18. What **insurance** do we need (professional indemnity, media liability)?

## Bring with you

- `docs/ARCHITECTURE.md` and `db/schema.sql` (they show exactly how consent and the firewall work)
- The simulator output with assumptions (`pnpm sim:advance`, `pnpm sim:fund:stress`)
- A plain description of the pilot you have in mind, including the maximum advance size and who provides the capital
