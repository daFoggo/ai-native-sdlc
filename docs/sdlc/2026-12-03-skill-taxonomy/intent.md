# Intent: "on hand" chỉ còn skill dẫn đầu

Record: none. Source: yêu cầu của chủ repo, 2026-12-03.

**Vấn đề:** board và `libraryGroups()` đổ cả section của INDEX.md vào "also on hand", nên agent và người đọc không biết đọc skill nào trước.
**Kết quả:** mỗi dòng việc hiện tối đa 3 skill P1 và số skill P2 còn lại.
**Đụng tới:** `hooks/sdlc.mjs`, `hooks/board.mjs`, `hooks/board.html`, `hooks/board.test.mjs`. Đầu vào là INDEX.md đã sinh từ `~/.agents/skills-taxonomy.json` (có `[P1]`/`[P2]`).
**Ràng buộc:** "on hand" là gợi ý, không phải gate. INDEX không có tag tier (máy khác) giữ hành vi cũ.
**Câu hỏi mở:** skill P2 chỉ được đếm có còn tính là "đã gắn việc" không (xem spec.md).
