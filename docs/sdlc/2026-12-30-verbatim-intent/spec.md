# Spec: the spec opens with the request word for word (0.14.1)
Status: lane M (only the reviewer reads it). Source: conversation of 2026-12-30. Record: none. Base: 1c384a9

## Intent
> từ đợt changes nào của plugin, chúng ta ko còn intent, spec, plan nữa vậy, ví dụ giờ vào chỉ còn spec, và lí giải cho vấn đề này là gì

> nếu tách thì kể cả ở plugin gốc cũng như dự án khác, nó có ảnh hưởng tốc độ làm việc không?

> thế đề xuất của m bây giờ là gì cho plugin

> nghiên cứu kỹ xong cho 1 independent agent opus 5.6 high đánh giá lại ý tưởng, xong rồi hẵng implement

The agent then proposed one file for the plugin and a separate `intent.md` for an organization of agents. The owner answered:

> ơ nma trên thì m bảo nên tách cho agentic organization mà :3

> t muốn plugin dùng chung được all chứ ko phải tùy môi trường

The agent that writes a spec rewords the request, and what it drops nobody after it can see: the reader, the reviewer and the verifier read
the spec. The owner wants one way of working for a chat, a ticket and an order from another agent, and it must not slow the work.
Out of scope: a separate `intent.md` (see Approaches), a hook, a change to the agents' prompts.

## Requirements
1. `SKILL.md` section 2 and `templates/spec.md` say that `## Intent` opens with the request quoted word for word, with its source, before the
   agent's own summary; how later messages, long issues, secrets and text beside the point are treated; and that what the spec leaves out of
   the request is named as out of scope. Proved by: writer runs with the old and the new text.
2. Plain lane M saves the quotes too, in the `spec.md` it already writes for the reviewer. Proved by: reading section 4.
3. No new file, approval, agent, round, hook or setting. Proved by: the diff.
4. A correct spec whose first quote was replaced by a later one brings no false finding about the request. Proved by: three reader runs.
5. Version 0.14.1 in all five manifests, all tests pass. Proved by: `pnpm test`.

## Measured
Opus 5.6, medium, 2026-12-30, invented fixtures, three runs per row; the scripts were not kept in the repo.

| What | Before | After |
|---|---|---|
| Parts of a two-message request found word for word in the spec an agent wrote (of 5) | 4, 4, 0 | 5, 5, 5 |
| Spec reader finds two requests that the spec dropped or weakened | 0/3 (intent reworded) | 3/3 (quoted) |
| Reviewer finds the same two in the code | 0/3 (intent reworded) | 3/3 (quoted) |
| False findings about the request on a correct spec with a replaced quote | | 0 in 3 runs |

A password in the message was left out in all six writer runs. The reader rows show what the quotes are worth, not how often agents reworded them.

## Approaches considered
- **Always a separate `intent.md`**: the author's first pick. An independent judge (Opus 5.6, high) refused it: the reader finds the same faults with
  the quote inside the spec, the old `intent.md` files were summaries as well, and the last release trimmed the plugin. Look again when a later
  session loses a quote, or when an organization of agents must start work from the request before a spec exists.
- **Leave the rule as "the intent in the user's words"**: about 14 of 59 real specs quote anything (the judge's rough count).

## Areas of concern
- Agents can still skip a message or quote from memory after a compaction, and nobody after them can see that.
- Chat text goes into git, in public repos too; only prose asks for the redaction.
- This does not cure a misunderstanding, which is most of what the lessons call `owner-need-missed`.
