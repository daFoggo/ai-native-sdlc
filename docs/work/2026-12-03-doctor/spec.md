# Spec: sdlc doctor (lane M). Base: 1caca20

Mục tiêu: sau khi update plugin hoặc dời code, biết sdlc.json của repo nào đã lỗi thời. Chỉ báo, không tự sửa.

1. Drift của một repo: skill trong `skills` không cài (cả ở skill của repo); glob của `skills`, `check`, `protect`, `riskyPaths` không khớp file nào (file git thấy, kể cả chưa track; glob bị gitignore thì bỏ qua; repo không phải git thì bỏ qua glob). `tests` không xét.
2. Tự động: ở SessionStart, một lần cho mỗi repo mỗi phiên bản plugin (lưu trong state.json theo đường dẫn repo). Sạch thì im lặng. Không chạy lệnh nào của repo. Lỗi trong lúc kiểm không được làm hỏng start.
3. Gọi tay: `sdlc.mjs doctor` (lệnh `/sdlc:doctor`) cho mọi repo plugin đã biết và repo đang đứng: configProblems + drift + chương trình đầu tiên của `verify`, `verifyFast`, `check[].run` không tìm thấy (`command -v`, không chạy lệnh đó). sdlc.json hỏng thì báo, repo khác vẫn được kiểm.

## Areas of concern
- Glob chưa khớp vì thư mục chưa tạo là báo thừa: chấp nhận, vì chỉ báo một lần mỗi phiên bản.
- Code dời chỗ giữa hai release chỉ lộ khi gọi tay.
- `command -v` chỉ kiểm từ đầu tiên; `pnpm exec x` không kiểm `x`.
