# Plan: on hand theo tier

Spec: [spec.md](spec.md). Build: inline (một task). Base: `21958f6`. Review: R1 + tối đa 2 vòng scoped.

## Task 1
**Files:** `hooks/board.test.mjs`, `hooks/sdlc.mjs` (`libraryGroups`), `hooks/board.mjs` (`mapHealth`). `board.html` giữ nguyên.
**Standards:** không có rule card; theo CLAUDE.md của repo.

**Interface:** `libraryGroups(home)` vẫn trả `Map<skill, section>`; `section` (mảng tên) thêm `section.lead: string[] | null`: tên P1 theo thứ tự INDEX, `null` khi cả file không có tag.

**Row:** shown = `also` của repo + (INDEX có tag ? tối đa 3 P1 chưa bắt buộc : cả section, sắp tên, cắt 12). `alsoMore` = tổng on hand − số đang hiện. Inventory vẫn gắn mọi skill on hand.

**Test (viết trước, thấy fail):** INDEX có tag với 4 P1 + 2 P2, một skill bắt buộc, một `also`; section chỉ có P2 (0 tên, đếm đủ); test INDEX cũ sẵn có phải vẫn xanh.

**Verify:** `npm test`; `node hooks/sdlc.mjs board` rồi đếm skills / untied.

## Review Focus
- Cùng một skill vừa ở `also` vừa là P1: hiện một lần.
- Hai skill bắt buộc ở hai section: tổng P1 vẫn tối đa 3.
