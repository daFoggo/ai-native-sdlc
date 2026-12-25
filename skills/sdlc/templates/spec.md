# Spec: <short name>
Status: draft | approved | lane M (only the reviewer reads it). Source: <conversation, ticket, incident, breached check>. Record: <ticket ID, or none>

## Intent
<The problem in the originator's words, who it hurts, the outcome they would see, constraints, out of scope.>

## Requirements
<Numbered, each testable. Exact values (limits, formats, copy) written verbatim. End each with
`Proved by: <the check, at the highest public interface that reaches it>`.>

## Design
<How it fits the existing code: the files and patterns it reuses, the data flow, the UI states.
Name the docs and .claude/rules files it follows.>

## Approaches considered
<Two or three, what each trades off, the one chosen and why.>

## Safe because
<The one fact that makes this safe, and the run that proved it, or `unproven` with the check that will settle it, or
`unproven, accepted` and why it cannot be tested here. Outside services: where the shape comes
from. Auth, money, user data: who could abuse it and what stops them.>

## Areas of concern
<Where policies conflict, where the spec is unsure, what needs a policy owner. Empty means checked, none found.>

## Fresh read
<Written after the fresh reader reports. Understood as: <one or two sentences>. Points: N, used: M; each unused point
with its reason. Different from what the user asked: <list>. Added: <list>.>

## Open questions carried forward
