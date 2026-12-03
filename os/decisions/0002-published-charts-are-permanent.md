# Published charts are permanent

Status: accepted
Date: 2026-11-28
Decider: founder

## Context
A chart that can be quietly edited cannot be trusted by artists, labels or buyers.

## Decision
Published charts are insert-only in the database (triggers block update and delete). Errors are corrected by publishing under a new methodology version with a public note.

## Consequences
We must preview carefully and have a second person look before publishing. History stays credible.

## Review on
2027-06-01
