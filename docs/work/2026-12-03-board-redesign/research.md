# Research: redesign giao diện sdlc board

Trạng thái: nghiên cứu, chưa sửa code. Bước tiếp theo là intent/spec (lane L) sau khi duyệt hướng ở mục 7.

## 1. Hiện trạng (đo thật, board 0.7.6, 7 session)

| Đo | Giá trị | Ngân sách spec 0.7.0 |
|---|---|---|
| HTML tổng | 88 KB | < 100 KB (ở 2 MB trace) |
| Trong đó JSON data | 63 KB (72%) | |
| JS inline (collapse khoảng trắng) | 16.5 KB | < 10 KB (đã vượt, build đầu 8.2 KB) |
| CSS | 4.6 KB | |
| Số tab / section | 6 tab, 12 section | |
| Dạng trình bày | ~15 bảng, 0 biểu đồ | "no chart" (v1) |

Hai phát hiện quan trọng:
1. **Dữ liệu, không phải code, ăn ngân sách.** Với chỉ 7 session đã 88 KB. `inventory` (92 skill) và `maps` được nhúng nguyên. Thêm chart mà không nén data sẽ vượt 100 KB.
2. **Giao diện = bảng + câu chữ.** Người dùng phải đọc "Which skills have no work?", chuỗi `a · b · c · d`, caption dài. Đúng thứ bạn muốn bỏ: dài dòng, không visual.

Luồng đọc hiện tại: Verdict (thẻ chữ) → Fix next (danh sách chữ) → KPI (8 ô số) → bảng cost. Tab sau đó là bảng. Không có xu hướng theo thời gian dù trace có timestamp.

## 2. "Nhẹ" là bao nhiêu thì chấp nhận?

Không có con số chuẩn; định nghĩa theo cái người dùng cảm nhận. Board mở từ `file://`, không mạng, nên các chuẩn web (14 KB gói đầu TCP, LCP) không áp dụng nguyên văn. Cái cần giữ là **không dependency, không request, mở tức thì, đọc được 360 px**.

Đề xuất ngân sách (nới có kiểm soát, đo bằng test):

| Hạng mục | Hiện tại | Ngân sách mới | Lý do |
|---|---|---|---|
| Phụ thuộc / request ngoài | 0 | **0 (cứng)** | đây mới là "nhẹ" thật |
| HTML tổng ở 2 MB trace, 60 session | < 100 KB (spec) | **≤ 150 KB, cứng 200 KB** | mở tức thì dưới 10 ms parse; vẫn nhẹ hơn 1 ảnh chụp màn hình |
| JS inline | 16.5 KB (spec ghi 10) | **≤ 28 KB** (trong đó thư viện SVG tự viết ≤ 4 KB) | thêm sparkline, bar, stacked, ring, tile |
| CSS | 4.6 KB | ≤ 9 KB | |
| JSON data | 63 KB | ≤ 60% tổng; inventory chuyển thành tóm tắt + chỉ nhúng cái cần | chặn tăng theo số skill |
| DOM node sau render | chưa đo | ≤ 3.000 | tránh chậm máy yếu |
| First paint từ file:// | < 400 ms (spec) | giữ < 400 ms | |
| Biểu đồ | 0 | SVG tay, không canvas, không thư viện | Chart.js/Plot... vài chục đến hàng trăm KB: loại |

Quy tắc ngón tay cái: **thêm 1 loại visual chỉ khi bớt được ≥ 2 bảng hoặc ≥ 10 dòng chữ.** Kiểu visual dùng chung 1 hàm (`spark`, `bar`, `stack`) nên chi phí là 1 lần.

Tiền đề cần sửa: spec ghi JS < 10 KB nhưng thực tế 16.5 KB — ngân sách đã lệch. Cập nhật spec và thêm test chặn (size test trong `board.test.mjs`).

## 3. Laws of UX áp vào board

| Law | Ý nghĩa | Áp dụng cho board |
|---|---|---|
| Hick | nhiều lựa chọn → quyết định chậm | 6 tab ngang hàng + 8 KPI cùng cỡ. Gom còn 4 tab, KPI chỉ 3 hero + phần còn lại ở dưới |
| Miller (7±2) / chunking | nhóm thông tin | Chia nhóm KPI thành 3 cụm (Chi phí / Chất lượng / Ma sát); mỗi cụm ≤ 4 mục |
| Jakob | người dùng quen mẫu cũ | Mẫu dashboard quen: hero strip trên cùng, trend, rồi chi tiết. Không sáng tạo layout |
| Fitts | đích bấm to, gần | tab/summary đã ≥ 44 px, giữ; nút lọc repo đặt cạnh tiêu đề |
| Von Restorff | cái khác biệt dễ nhớ | Chỉ **một thứ** nổi bật mỗi màn: verdict xấu. Màu chỉ cho trạng thái (đã đúng spec) |
| Aesthetic-usability | đẹp → thấy dễ dùng | khoảng trắng, căn lề đều, 1 accent; không trang trí |
| Pareto | 80% giá trị từ 20% | Trang đầu trả lời "ổn không? sửa gì?" trong 5 giây; còn lại là drill-down |
| Tesler | độ phức tạp không biến mất | giữ phức tạp ở dữ liệu (aggregate), giảm cho người đọc |
| Postel | lỏng khi nhận | thiếu dữ liệu → hiện "chưa đủ dữ liệu" gọn, không vỡ layout |
| Serial position | đầu/cuối nhớ nhất | cái quan trọng nhất ở đầu trang; hành động ("Fix next") sát cuối cụm đầu |
| Peak-end | nhớ đỉnh và kết | cuối trang Overview là danh sách việc cần làm, không phải bảng cost |
| Doherty | phản hồi < 400 ms | giữ render đồng bộ, không animation chờ |
| Proximity / Common region / Similarity (Gestalt) | nhóm gần = liên quan | đặt nhãn sát số; nhóm cùng thẻ; cùng loại cùng kiểu |
| Cognitive load | giảm nỗ lực xử lý | thay câu bằng glyph + số; caption dài chuyển vào tooltip/`details` |
| Zeigarnik / Goal-gradient | tiến độ | thanh "đã đọc 3/5 skill" dạng progress thay chữ |

Lưu ý: nhiều "law" ở lawsofux là heuristic, không phải định luật khoa học cứng. Dùng như checklist thiết kế, đừng coi là bằng chứng. Tôi trích từ kiến thức sẵn có, chưa tra lại site trong phiên này.

## 4. Phân cấp thông tin và luồng đọc

Mô hình: **kim tự tháp ngược** (kết luận → bằng chứng → chi tiết) + mắt đọc kiểu F/Z (trái-trên trước).

```
Tầng 1  (5 giây)   Trạng thái chung + 3 con số hero + việc cần sửa
Tầng 2  (30 giây)  Xu hướng 14 ngày, so tuần này/tuần trước, phân bổ chi phí
Tầng 3  (drill)    Bảng chi tiết, từng session, từng skill (mở khi bấm)
```

Layout Overview đề xuất (trên → dưới, trái → phải):

```
[Health strip]  ● Skill OK  ● Review OK  ▲ Plugin LOOK  ● Friction OK      <- 4 chip trạng thái, 1 dòng
[Hero x3]  Cost 9.7M ▲12% ~~spark~~ | Review 11 rounds, 9 issues | Refusals 0
[Fix next]  1-3 việc, mỗi việc 1 dòng + link tới tab liên quan
[Cost]  thanh xếp chồng theo agent (main / general / reviewer) + sparkline theo ngày
[Detail]  bảng thu gọn (details), mặc định đóng
```

Nguyên tắc luồng:
- Mỗi màn: câu hỏi ở tiêu đề, câu trả lời ở dòng đầu, bằng chứng ngay dưới.
- Verdict xấu nổi lên đầu (sắp theo mức nghiêm trọng, không theo thứ tự cố định).
- "So với tuần trước" luôn là delta ▲▼ nhỏ cạnh số, không phải cột riêng.
- Mọi bảng > 5 dòng: hiển thị top 5 + "xem thêm", sắp theo giá trị.

## 5. Bản đồ: loại thông tin → hình thức

Bám skill `dataviz` (chọn form theo "job" của dữ liệu).

| Thông tin hiện nay | Hình thức mới | Ghi chú |
|---|---|---|
| Verdict (thẻ chữ dài) | chip trạng thái ● + 1 dòng | màu + glyph, không chỉ màu (đúng spec) |
| KPI 8 ô số | hero tile + sparkline 14 ngày + delta ▲▼ | cần thêm bucket theo ngày vào aggregate (≈14 số/chỉ số, vài trăm byte) |
| Cost theo agent (bảng) | stacked bar ngang 1 thanh + chú giải trực tiếp | phần trăm đọc ngay |
| Skill gated/loaded/never | thanh tiến độ 3 đoạn (đọc / bỏ qua / chưa cần) | thay 3 cột số |
| Map "work → skill" | ma trận chấm: hàng = work, cột = trạng thái ● ◐ ○ | thay cột chữ "read it (3 of 4)" |
| 92 skill on-demand chia theo họ | treemap hoặc bar theo họ + ô tìm kiếm (đã có) | giữ chip, bỏ danh sách dài |
| Review rounds | chấm theo vòng, màu theo model; must/should/minor là 3 ô nhỏ | thay bảng 9 cột |
| Friction (refuse/verify) | 2 mini-bar tuần này vs trước; p50/p90 dạng thanh range | |
| Sessions (dòng dài nối ` · `) | hàng 1 dòng: thời gian, thanh cost, 3 glyph cờ; chi tiết mở ra | bỏ chuỗi 8 trường |
| Plugin used/idle | 2 cột: dùng (bar số lần) / idle (chip) | |
| Không thể visual hoá (tên, đường dẫn, id) | `details` + chip + bảng gọn 2–3 cột, căn số phải, chữ trái | mục 3 yêu cầu của bạn |

Component trình bày cho phần không visual hoá được: chip/tag, `details` (progressive disclosure), bảng top-N có "xem thêm", key-value list 2 cột, tooltip (`title`/popover) cho giải thích dài.

## 6. Skill / plugin có thể dùng

| Công cụ | Dùng được không | Cách dùng |
|---|---|---|
| **`dataviz`** (đã nạp ở phiên này) | **Có, chính** | Quy trình chọn form → màu theo vai trò → validator palette (`validate_palette.js`) → mark spec → hover → a11y. Lấy phương pháp, **không** lấy thư viện: vẽ SVG tay |
| **`modern-web-guidance`** | **Có**, và board đang báo "cài mà chưa bao giờ dùng" | Gọi trước khi viết CSS/HTML: dark mode, `details`/popover, container query, a11y, `hidden=until-found` (board đã dùng) |
| `diagram-design` | Một phần | Mẫu SVG (heatmap, bar, dumbbell, unit grid, treemap) để tham khảo hình học; phát hành ở dạng static HTML/SVG, không nhúng runtime |
| `artifact-design`, `artifact-diagramming` | Không | dành cho Artifact claude.ai, không phải file board offline |
| `hallmark`, `taste-skill` | Không | cho site mới/marketing; board là app nội bộ, không có design system riêng cần phô |
| `ponytail` (style) | Có | giữ diff nhỏ, không thêm option thừa |
| `superpowers:brainstorming` / `writing-plans` | Có, ở lane L | intent+spec → plan theo bảng providers của sdlc |
| Thư viện ngoài (Chart.js, uPlot, D3, Plot) | Không | phá ràng buộc 0 dependency, nặng gấp nhiều lần ngân sách |

Tôi chưa tra web để so sánh kích thước chính xác các thư viện chart; con số "vài chục đến hàng trăm KB" là ước lượng.

## 7. Đề xuất triển khai (cần bạn duyệt)

Lane L (nhiều module: `aggregate.mjs`, `board.mjs`, `board.html`, test, spec ngân sách). Chia 3 giai đoạn, mỗi giai đoạn có thể ship riêng:

- **A. Nền (không đổi nhìn nhiều):** sửa ngân sách trong spec, thêm test kích thước (HTML/JS/CSS/data), thu nhỏ `inventory`, thêm bucket theo ngày vào aggregate. Mở khoá chart mà không vỡ ngân sách.
- **B. Overview mới:** health strip, hero + sparkline, Fix next kèm link, stacked bar cost. Thư viện SVG tay ≤ 4 KB (`spark`, `bar`, `stack`). Kiểm tra palette bằng validator `dataviz`, dark mode, 360 px.
- **C. Các tab còn lại:** gộp 6 → 4 tab (Overview / Skills & Plugins / Review & Friction / Sessions), thay bảng bằng progress bar/ma trận chấm, `details` cho phần chi tiết.

Quyết định cần bạn chốt (ảnh hưởng hướng đi):
1. Chấp nhận ngân sách mới (HTML ≤ 150 KB, JS ≤ 28 KB)? Hay giữ chặt hơn?
2. Gộp 6 tab → 4 tab có ổn không?
3. Làm A+B trước rồi mới C, hay cả ba một lần?

## 8. Bổ sung: hallmark/taste, thư viện chart, skill tìm thêm

**Hallmark / taste-skill dùng cho tư duy, không triển khai?** Được, nhưng giá trị khác nhau.
- `hallmark`: dùng được như **lăng kính kiểm tra**. Phần "Floor" của nó trùng nhiều điểm với vấn đề của board: không chuỗi meta nối bằng dấu `·` (đúng dòng session hiện tại), ~80 từ mỗi màn hình, không card lồng card, màu/font qua token ở `:root`, `:focus-visible`, `prefers-reduced-motion`. Nó cũng có chế độ `audit <path>` chạy `sloplint` trên file có sẵn (chỉ đọc). Hạn chế: skill tự ghi "không dùng cho design có sẵn trừ khi gọi đích danh", và quy tắc "hero 1280x800" là của site marketing, bỏ qua.
- `taste-skill`: **giá trị thấp** cho board. Nó nhắm site công ty (ảnh thật, hero, shader, mỗi section một màn hình), ngược với dashboard dày thông tin offline. Chỉ nên lấy ý chung "một hệ thống, cạnh đều, không template".
- Đề xuất: lấy 5 quy tắc hallmark ở trên làm checklist trong spec; chạy `hallmark audit` trên board.html như bước đo trước/sau (cần bạn đồng ý, vì nó phải được gọi đích danh).

**Thư viện chart (nhẹ, hiệu năng cao).** Số liệu từ [TanStack Charts comparison](https://tanstack.com/charts/latest/docs/comparison) (trang của đối thủ, tính gzip) và [uPlot](https://github.com/leeoniya/uPlot):

| Thư viện | Cỡ ước lượng | Ghi chú cho board |
|---|---|---|
| SVG tay (đề xuất) | 2–4 KB JS | sparkline, bar, stacked, ring; không dependency, theo dark mode bằng CSS var |
| uPlot | ~22 KB gzip, ~45 KB min | nhanh nhất, chỉ line/area/bar time-series, canvas; đáng cân nhắc nếu sau này cần zoom/hover nhiều điểm |
| Frappe Charts | ~15 KB gzip (một nguồn của đối thủ, chưa kiểm) | SVG, tiện nhưng ít kiểm soát a11y |
| Chart.js | ~46–60 KB gzip | canvas, đủ dạng; nặng gấp ~15 lần SVG tay |
| ECharts | ~157–177 KB gzip | loại: vượt hẳn ngân sách |

Claude (artifact) thường dùng Recharts, d3, Plotly có sẵn hoặc Chart.js nạp từ CDN, theo các [hướng dẫn bên thứ ba](https://github.com/Microtechx-GmbH/claude-artifacts-guide); danh sách chính thức chưa xác nhận được, và nguồn không thống nhất về việc chỉ cdnjs được phép. Quan trọng hơn: cách đó **cần mạng**, còn board chạy `file://` offline, nên không áp dụng nguyên xi; muốn dùng phải nhúng thẳng mã vào HTML và tính vào ngân sách.

Khuyến nghị: dữ liệu board nhỏ (14 điểm/chỉ số, vài chục mark) nên SVG tay là đủ và rẻ nhất. Chỉ nhúng uPlot nếu sau này có chuỗi thời gian dài cần tương tác; khi đó đặt nó trong ngân sách JS ≤ 28 KB là không đủ (45 KB min), phải nâng ngân sách riêng. Chưa tự đo bằng bundlephobia.

**Skill tìm thêm (`npx skills find`, chỉ tìm, chưa cài).**

| Skill | Installs | Nhận xét |
|---|---|---|
| `anthropics/knowledge-work-plugins@data-visualization` | 16K | nguồn Anthropic, đáng đọc đối chiếu với `dataviz` |
| `anthropics/skills@frontend-design` | 1.2M | rất phổ biến, thiên về định hướng sáng tạo; tham khảo tư duy, có thể trùng hallmark |
| `owl-listener/designer-skills@data-visualization` | 3K | tác giả ít tên tuổi, cần xem trước |
| `nextlevelbuilder/ui-ux-pro-max-skill@design` | 62K | rộng, chưa kiểm chất lượng |
| `jhoel0521/ux-kit@ux-laws`, `lestradavaz/ux-laws@ux-laws` | 5 và 1 | quá ít installs, không khuyến nghị; bảng laws trong mục 3 đã đủ |
| `cathrynlavery/diagram-design` | 37.9K | đã cài sẵn |

Tôi chưa kiểm số sao GitHub hay đọc nội dung các skill này. Kết luận: bộ có sẵn (`dataviz` + `modern-web-guidance` + `diagram-design` + lăng kính hallmark) đã phủ nhu cầu; chỉ cân nhắc cài `data-visualization` của Anthropic nếu muốn đối chiếu.

## 9. Quyết định của owner và ngân sách chỉnh lại

Quyết định: chart dùng **uPlot** (nhúng inline, không CDN); chỉ cài thêm `anthropics/skills@frontend-design` (đã cài global, symlink cho Claude Code). Không cài skill nào khác.

**Các con số ở mục 2 đến từ đâu (nói thẳng):** không suy ra từ chuẩn hay phép đo. Gốc là hai số đã có trong spec 0.7.0 (HTML < 100 KB, JS < 10 KB), cộng hai số đo thật (88 KB và 16.5 KB, tức đã sát/vượt), rồi tôi tự nới theo cảm tính để chừa chỗ cho chart (150, 28). "28 KB" thực chất là 16.5 KB hiện có + khoảng 4 KB SVG tay + đệm; không có cơ sở kỹ thuật cho đúng con số đó. Cái có cơ sở chỉ là: 0 request ngoài, và data chiếm 72%.

Vì chọn uPlot, tách ngân sách thành mã mình viết và mã vendor, để con số có nghĩa:

| Hạng mục | Ngân sách | Cơ sở |
|---|---|---|
| Request/dependency ngoài | 0 | giữ nguyên |
| uPlot (JS + CSS, vendor, nhúng min) | ~47 KB | ~45 KB min theo [uPlot](https://github.com/leeoniya/uPlot) + CSS, cố định theo version |
| Mã board (JS tự viết, gồm SVG tay cho bar/stack/progress) | ≤ 24 KB | 16.5 KB hiện có + phần chart ≤ 7 KB, bớt nhờ bỏ code bảng |
| CSS board | ≤ 9 KB | hiện 4.6 KB |
| JSON data | ≤ 60 KB | hiện 63 KB; phải cắt `inventory` |
| **HTML tổng** | **≤ 150 KB, trần 200 KB** | 47 + 24 + 9 + 60 + khung HTML ≈ 142 KB, nên 150 là sát |

Hệ quả cần biết:
- Ngân sách này sát: đổi thành công khi data cắt về ≤ 60 KB. Cắt `inventory` là điều kiện tiên quyết (giai đoạn A).
- uPlot chỉ vẽ line/area/bar thời gian trên canvas. Stacked bar ngang, progress bar, ma trận chấm vẫn là SVG/CSS tay. Chart canvas cần bảng thay thế cho a11y và phải đọc màu từ CSS var để theo dark mode (uPlot không tự đổi màu).
- Sparkline nhỏ lặp nhiều lần: dùng SVG tay, không tạo hàng chục instance uPlot.
- Cần test size mới chặn từng hạng mục (vendor, own JS, CSS, data, tổng).

## 10. Tham chiếu: iamsajid.com/ui-cards

Bài về thiết kế card ([nguồn](https://iamsajid.com/ui-cards/#card)); đọc qua trang, chưa xem video gốc. Những điểm áp được cho board:

| Ý của bài | Áp vào board |
|---|---|
| Sửa layout trước, đừng dùng khung để che (R1) | Hiện mọi `section` đều có viền như nhau. Bỏ viền cho phần phụ, chỉ khung thứ thật sự là đơn vị (1 verdict, 1 hero KPI) |
| Card mạnh nhất cho thứ tương tác nhiều nhất (R2) | Một mức nhấn duy nhất mỗi màn: hero KPI hoặc verdict xấu có nền nhạt hơn/bóng nhẹ, phần còn lại phẳng |
| Nhấn một con số, thêm ngữ cảnh quanh nó, phần còn lại chia cột, thêm đường tiến độ (R6) | Đúng mẫu hero tile: số lớn + delta ▲▼ + sparkline, rồi 2–3 số phụ chia cột |
| Mỗi trường hỏi "bỏ đi người ta còn bấm không" (R5) | Mỗi dòng/ô trong board hỏi "bỏ đi người đọc còn quyết được không"; cắt `session` từ 8 trường xuống ~4 |
| Gap giữa hàng gấp đôi gap giữa cột (Double the Gap) | Quy ước: `row-gap` = 2 × `column-gap` cho lưới tile |
| Radius ngoài − padding = radius trong; radius đi cùng padding | Chọn 1 radius (6 px như Vercel, hợp giọng công cụ nội bộ), card lồng nhau dùng `max(…)`; đã khớp quy tắc "không card lồng card" của hallmark |
| `text-box: trim` cho padding nhìn đều | Chrome/Edge có, trình duyệt khác bỏ qua an toàn: dùng được, 1 dòng CSS |
| Trả lời nỗi lo ngay cạnh nút (R4) | Cạnh mỗi cảnh báo đỏ ghi 1 dòng "việc cần làm/ý nghĩa" thay vì bắt người đọc mở tab khác |
| Card hay hàng (R7): so sánh thì dùng hàng/cột | Dữ liệu cần so sánh (sessions, review rounds) giữ dạng hàng; card chỉ cho tóm tắt tầng 1 |
| Nội dung thật làm vỡ card (không ảnh, không review) | Test trạng thái rỗng/thiếu dữ liệu cho từng tile ("không đủ dữ liệu" gọn, giữ chiều cao) |
| Card cả vùng bấm được: link `::after` phủ, nút nổi lên trên | Tile hero bấm được để nhảy sang tab liên quan, không cần JS |

Lưu ý: nhiều ví dụ của bài là card sản phẩm (ảnh, giá), chỉ các nguyên tắc về nhóm, phân cấp, khoảng cách và bo góc là chuyển được. Radius 6 px là gợi ý của tôi, chưa phải quyết định.

## 11. Đơn vị trên board và quy token ra tiền

Nguồn giá: [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing) (đọc ngày 2026-12-03, giá USD / triệu token).

**Công thức của Anthropic cho một lượt (một lần gọi API):**
`$ = giá_input_cơ_bản × (input + 0,1×cache_read* + 1,25×cache_write_5p + 2×cache_write_1h + 5×output) / 1.000.000`
- Output luôn gấp 5 lần input ở mọi model hiện có (Fable 5.2: 8 → 40; Opus 5.5: 4 → 20; Sonnet 5.5: 2 → 10; Haiku 5.5: 0,10 → 0,50).
- Cache write cố định 1,25× (5 phút) và 2× (1 giờ).
- **\*Cache read không cố định 0,1×**: Fable 5.2 và 5.1 là 0,025×; Opus 5.5 và Sonnet 5.5 là 0,05×; còn lại 0,1×.
- Haiku 5.5 có hai bậc giá theo độ dài prompt (≤ 100k: $0,10 / $0,50; > 100k: $0,50 / $2,50).
- Nhân thêm khi áp dụng: Batch ×0,5; suy luận chỉ-US ×1,1; fast mode giá riêng (không dùng Batch).

| Model | Input | Cache read | Output |
|---|---|---|---|
| Fable 5.2 | $8 | $0,20 | $40 |
| Opus 5.5 | $4 | $0,20 | $20 |
| Sonnet 5.5 | $2 | $0,10 | $10 |
| Haiku 5.5 (≤ 100k) | $0,10 | $0,01 | $0,50 |

**"eq" hiện tại đúng và sai chỗ nào.** `usageCost` trong `hooks/sdlc.mjs` cộng mọi turn thành một số tương đối với input thường, dùng cache read 0,1× cho mọi model. Hậu quả:
1. Sai với Opus 5.5, Sonnet 5.5, Fable 5.2: cache read bị tính gấp 2–4 lần thực tế, nên "eq" của các phiên nhiều cache bị phóng đại.
2. "eq" không có đơn vị tiền: 1 eq của Haiku ($0,10/M) rẻ hơn 1 eq của Opus ($4/M) 40 lần, nhưng board cộng chung. Tổng "cost (eq)" của main (Opus) + subagent (Sonnet/Haiku) không phản ánh tiền.

**Quy ra tiền được không: được, và dữ liệu có sẵn.** Mỗi dòng transcript có `message.model` và đủ bốn loại token, nên `usageCost` tính được `usd` theo từng turn bằng bảng giá theo model. Cần:
- một bảng giá `hooks/prices.json` (input, tỉ lệ cache read, có ngày cập nhật), model lạ thì `usd = null` (không bao giờ hiện 0, đúng nguyên tắc "unknown must not read as free");
- ghi `usd` cạnh `cost` ở các event `main`, `agent`, `reviewed`; board hiện tiền khi có, event cũ (trước thay đổi) chỉ có eq;
- ghi rõ giả định: giá list API, không tính Batch/US-only/fast mode, không phải hoá đơn. Nếu bạn dùng gói thuê bao (Pro/Max), số này là giá trị tương đương API chứ không phải tiền phải trả.
Giới hạn: Haiku 5.5 đổi bậc theo từng request, transcript cho đủ để biết (tổng token vào), nhưng đây là chi tiết cần xử lý riêng.

**"Các agent khác".** Hai cách hiểu, đều có câu trả lời:
- Subagent khác (general-purpose, claude-code-guide, reviewer): đã có model trong từng dòng, nên cùng công thức trên áp được, mỗi agent theo giá model của nó.
- Host khác (Codex, Gemini, Antigravity): board chỉ đọc transcript của Claude Code, và công thức khác. Ví dụ GPT-5-Codex: input $1,25, cached $0,125 (0,1×), output $10 (gấp 8, không phải 5), theo [trang model OpenAI](https://developers.openai.com/api/docs/models/gpt-5-codex). Giá Gemini chỉ thấy ở trang tổng hợp bên thứ ba, chưa xác nhận. Nên chưa làm; cần transcript và bảng giá riêng cho từng host.

**Đơn vị chưa rõ trên board, và cách ghi:**

| Số trên board | Thật ra là | Đề xuất ghi |
|---|---|---|
| cost (eq) | token quy đổi theo giá input thường | `$` khi có, kèm "(~$, giá list API)"; eq chỉ ở chú thích |
| turns | số lần gọi API (số câu trả lời của agent) | "API calls" |
| lines (review) | số dòng code đổi trong gói review | "changed lines" |
| must / should / minor | số phát hiện theo mức độ | "findings: must / should / minor" |
| p50 / p90 | trung vị / phân vị 90 của thời gian, giây | "median / slowest 10% (s)" |
| gated / loaded / never read | lần hook buộc đọc skill / agent đã đọc / chưa đọc | "told to read / read / not read (times)" |
| rounds | số lượt reviewer | "review rounds" |
| loads | số lần agent mở một skill | "skill opens" |
Thêm `details` "Glossary" cuối trang cho phần còn lại, và đặt đơn vị ngay tiêu đề cột/nhãn thay vì chú thích dài.

Chưa kiểm tra / rủi ro: chưa chụp ảnh board thật (pane chỉ xem tĩnh file ngoài project), nên đánh giá hiện trạng dựa trên đọc code và số đo; chưa đo DOM node và thời gian render thật.
