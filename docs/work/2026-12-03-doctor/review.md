# Review

Base: `1caca20` (chưa commit). Ngân sách: R1 + 2 scoped; dùng R1.

## R1 (full): ship. must=0 should=0 minor=3
1. Repo đã bỏ sdlc.json vẫn báo "ok": sửa, test đỏ trước.
2. start ghi state.json mỗi phiên và ghi đè bằng bản đọc cũ: sửa (chỉ ghi khi có repo mới kiểm, đọc lại trước khi ghi). Không có test: là race giữa hai tiến trình.
3. Assert thừa trong test: xóa.

## Verify
- `npm test`: 165 pass, 0 fail. `claude plugin validate`: đạt.
- Chạy thật `sdlc.mjs doctor`: chỉ wattprint-fastapi có phát hiện (debt ngoài repo, 2 glob chết). Bỏ verifier.
