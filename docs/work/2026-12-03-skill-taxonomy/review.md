# Review

Base: `21958f6` (diff chưa commit). Ngân sách: R1 + 2 scoped; dùng R1. Package R1: `sdlc-review-21958f6-083829e.md`.

## R1 (full)
Verdict: ship. Counts: must=0 should=0 minor=0.

Reviewer để ngỏ: `also` đã là P1 thì chiếm một trong 3 chỗ (đúng yêu cầu "tối đa 3 tên"); P1 từ hai section xếp theo thứ tự dòng map.

## Verify
- `npm test`: 164 pass, 0 fail (~51 s).
- Bỏ verifier: đã kiểm live bằng `node hooks/sdlc.mjs board` trên máy thật và in từng dòng map (tối đa 3 tên + số đếm). Chưa mở trang HTML bằng trình duyệt.
- Board: trước bước này 119 skill / 82 chưa gắn việc; sau code 119 / 82; sau khi thêm 3 skill 122 / 85.

## ~/.agents: sync-skills.ps1 (lane M, repo foggo-skills, base c9a90f9)
- R1: must=1 (taxonomy JSON hỏng làm mất INDEX), should=1 (mô tả skill-router), minor=1 (pack rỗng im lặng). Đã sửa hết.
- R2 scoped: ship; minor=1 (file taxonomy rỗng), đã sửa sau vòng lặp, phép thử đỏ trước.
- Phép thử trên USERPROFILE tạm: JSON hỏng / file rỗng -> exit 1, INDEX cũ còn nguyên; pack chỉ có core -> báo "Nothing to link".
- Ruling: `-ErrorAction Stop` trên ConvertFrom-Json (gợi ý của R1) không chặn lỗi parse ở PowerShell 5.1; dùng try/catch.

## Release
0.7.5 (5 manifest + package.json). `npm test` 164 pass; `claude plugin validate` đạt.
