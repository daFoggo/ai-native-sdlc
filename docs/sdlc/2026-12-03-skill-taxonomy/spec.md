# Spec: on hand theo tier

Duyệt: chủ repo giao quyết định ("cứ đề xuất và xử lí", 2026-12-03). P2 vẫn tính là đã gắn việc.

## Thiết kế
1. `libraryGroups()` đọc thêm tag: `- **name** [P1]: ...`. Vẫn trả Map skill -> section, kèm tập tên P1.
2. `mapHealth`: on hand của một dòng việc = `also` do repo ghi (giữ nguyên) + tối đa 3 skill P1 của section (theo thứ tự INDEX, bỏ skill đã bắt buộc). Phần còn lại của section chỉ hiện thành số "+N more".
3. Section có tag nhưng không có P1: 0 tên, chỉ số đếm. INDEX không có tag nào: như cũ (12 tên + "+N").
4. `board.html`: không đổi nếu `also` + `alsoMore` đủ diễn đạt.
5. Test trong `board.test.mjs`: INDEX có tag, section không P1, INDEX cũ.

## Cách đã cân nhắc
- Tag trong INDEX.md (chọn): một nguồn, hook và board đọc cùng một file.
- Đọc thẳng `skills-taxonomy.json`: plugin phụ thuộc thêm một file riêng của máy này.

## Areas of concern
- **Số "chưa gắn việc":** đề xuất P2 vẫn tính là đã gắn việc (chúng vẫn nằm trong số "+N" của dòng đó), nên chỉ phần hiển thị đổi, số untied không đổi vì bước này. Phương án kia: P2 tính là on demand, số untied tăng.
