# Spec: <short name>
Status: draft | approved | lane M (only the reviewer reads it). Source: <conversation, ticket, incident, breached check>. Record: <ticket ID, or none>

## Intent
> <The request word for word, in its own language: each message or issue text that states or changes it. From a
> long issue, the parts that ask for or limit something, and a link. When nobody wrote a request, the alert or the failing output.>

<Source of the quote. A later one goes below it with what it replaces; earlier quotes stay. `[...]` for what is not about the request,
`[removed]` for secrets and personal data.>

<Then in your own words, two or three sentences: the problem, who it hurts, the outcome they would see. Constraints. Out of
scope, with everything the quotes ask for that this spec leaves out.>

## Requirements
<Numbered, each testable. Exact values (limits, formats, copy) written verbatim. End each with
`Proved by: <the check, at the highest public interface that reaches it>`.>

## Design
Looked at first: <the framework, the installed libraries, the skills, the official docs: what was taken, what was refused and why>

<How it fits the existing code: the files and patterns it reuses, the data flow. For a screen, what each state shows:
loading, empty, failed, no answer, changed by someone else, session ended, Back, pressed twice.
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
<Written after the fresh reader reports. Understood as: <one or two sentences>. Points: N. Changed in the spec: <list>. Different from what the user asked: <list>. Added: <list>.>

## Open questions carried forward
