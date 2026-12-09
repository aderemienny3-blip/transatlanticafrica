# Artist finance is simulation only until Gate G3

Status: accepted
Date: 2026-11-28
Decider: founder

## Context
Advances, revenue shares and investing in artists touch securities, lending and consumer-protection rules that vary by country.

## Decision
`finance.liveEnabled` stays false. `os:check` fails the build if it is turned on before Gate G3 (legal opinion, reviewed consent forms, independent firewall audit, regulator position) is attested.

## Consequences
We can model and plan, but not lend or take investment from the public, until counsel signs off.

## Review on
2027-03-01
