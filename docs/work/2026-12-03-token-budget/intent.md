# Intent: 0.7.5, correct cost on the board and cheaper sessions

Record: research.md in this folder (measurements, defects 1 to 11, options A to J).
Approval: the owner delegated every decision ("tự đề xuất phương án tốt nhất, ghi lại như phê duyệt"), 2026-12-03.
Lane: L (hook guard, Stop scan, board, start: several modules).

## Restatement

- Goal: the board reports what sessions really cost, and the plugin stops paying for Opus and skipped skills where it need not.
- Problem: the board shows last-turn context, not the weighted sum (about 3× low); the main session, 63 to 88% of the cost, is invisible; shell edits dodge the skill gate; untyped subagents run on Opus.
- Unconfirmed: price weights are list prices on 2026-12-03 (research section 1); the board's real figures after the fix are not measured in this session.
- Open questions: none left; the owner decided by delegation.

## The owner's words

From the request: "Chi phí đúng: cộng token có trọng số giá của MỌI lượt", "Ghi mọi loại subagent", "Sửa file bằng shell không
được lách skill gate", and two additions in the same message:

1. "riêng điểm 150k token cái này đéo ổn nhé, vì đa phần các chu trình t còn chạy automation loop nữa, ko thể nào bắt t ngồi
   clear hộ được". The `/clear` reminder (request item 9) is dropped. See spec decision D1.
2. "tied work skills, ví dụ 1 đống skills chuyên về việc fe & design rõ ràng đâu có được mention, mà lại toàn chỉ các bộ skill
   default". The board's work table must also name the on-demand skills that fit each kind of work. See spec R7.

## Outcome

- Batch A (board): weighted cost of every turn of every agent and of the main session; cost by agent type; defects 6 to 11;
  a text summary on stdout; a warning for `debt`/`artifacts` outside the repo; on-hand skills per kind of work.
- Batch B (hook): 0-line scoped round on Sonnet; default Sonnet for subagents with no model; the skill gate for shell edits;
  the gate message names on-hand skills; docs, manifests at 0.7.5.

## Constraints

- No new dependency. Hooks never throw and stay cheap. The trace holds repo names and numbers only, never code or prompts.
- Two batches; stop after A for the owner to commit.
- Board page under 100 KB, generated under 300 ms, no console error, usable at 375 px and in dark mode.
- No subagent except the reviewer. Not re-measuring cost in this session.
