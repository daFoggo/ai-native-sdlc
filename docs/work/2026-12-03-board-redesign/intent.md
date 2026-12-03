# Intent: redesign giao diện sdlc board

Record: none. Source: owner request 2026-12-03, research in `research.md`.
Approval: owner said "xem nghiên cứu theo quy trình đi rồi triển khai" (delegated the calls); intent, spec and plan are recorded as approved on that basis, no gate stops.

## Problem
Board hiện là ~15 bảng và câu chữ dài, không biểu đồ, 6 tab ngang hàng. Người đọc phải đọc nhiều mới biết "ổn không, sửa gì".

## Outcome
Một board mà trong 5 giây trả lời được "ổn không, sửa gì", trong 30 giây thấy xu hướng 14 ngày; chi tiết nằm sau drill-down.

## Owner's rules
1. Ưu tiên visualize thể hiện ý nghĩa, ngắn gọn.
2. Luồng đọc hữu ích, theo mắt người (kết luận → bằng chứng → chi tiết).
3. Cái không visualize được thì dùng component gọn (chip, details, bảng top-N).
4. Vẫn nhẹ. Chart dùng uPlot. Thêm skill `frontend-design` làm lăng kính tư duy.

## Touches
`hooks/board.html`, `hooks/board.mjs`, `hooks/board.test.mjs`, `hooks/vendor/` (uPlot), spec ngân sách 0.7.0 (số JS đã lệch).

## Non-goals
Không thêm dependency khác, không request ngoài, không đổi cách hook ghi trace, không đổi `summaryText`.

## Open questions
Không còn; các lựa chọn đã chốt trong research.md mục 7–9.
