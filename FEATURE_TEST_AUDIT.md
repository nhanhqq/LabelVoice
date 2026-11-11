# Kiểm tra chức năng toàn bộ — kết quả localhost

Ngày bắt đầu: 11/11/2026. Kiểm tra theo thao tác người lớn tuổi, cả thành công và đường hồi phục. Không coi điểm OCR là điểm chất lượng ảnh. Không dùng âm thanh mô phỏng để kết luận chất lượng giọng thật.

## Cập nhật sau khi tách Lambda và đơn giản hóa thao tác

- 72 kiểm thử backend đạt, bao gồm truyền đủ tài nguyên OCR qua định dạng API Gateway, dữ liệu nhị phân/gzip, giới hạn payload, cách ly handler và hạn mức giọng đọc.
- 3 bài kiểm tra template CDK đạt: 3 Lambda production, route đến đúng hàm, quyền riêng, giới hạn quyền ghi quota speech, cấu hình secret và 1 Lambda trial độc lập.
- CDK synth `--all --strict --quiet` đạt với cấu hình kiểm thử không triển khai tài nguyên; production có 3 Lambda, trial có 1 Lambda và đúng 18 tài nguyên trong allowlist.
- 12 luồng trình duyệt cũ được chạy lại thành công. Bài `simple_journey_review.js` mới đạt: chữ lớn/chậm mặc định, 320/390/768/1024/1440 px, vùng bấm chính tối thiểu 48 px, tự thử lại 202, nghe không cần xác nhận, thu gọn công cụ nâng cao và reduced motion.
- Smoke test local đạt cả việc dừng tiến trình riêng trên Windows; 9 kiểm thử công cụ ước tính chi phí đạt. Đã sửa script smoke dùng SIGINT không hỗ trợ trên Windows và header Allow của endpoint chỉ đọc.
- Sơ đồ Draw.io/SVG/PNG cập nhật cùng kiến trúc, 37 icon và 40 kết nối, 7 dịch vụ AWS cốt lõi + Secrets Manager tùy chọn.

Chưa triển khai AWS và chưa gọi Google có tính phí trong đợt nâng cấp này. Giới hạn kiểm thử camera/loa vật lý và người cao tuổi thực tế bên dưới vẫn áp dụng. Kết quả đạt không phải cam kết phần mềm không thể còn lỗi.

| Nhóm | Bằng chứng kiểm tra | Phạm vi/kết quả |
|---|---|---|
| Tra cứu/nhập mã/demo | full_features, async_recovery, state_export | Thành công, mã sai, 202/404/429/503/500, mất mạng, timeout, yêu cầu cũ, thử lại/chọn ảnh, demo: đạt |
| Camera | camera_lifecycle, camera_video | Mở/dừng, từ chối quyền/thử lại, hủy quyền đang chờ, nhận mã/dừng tracks, thiếu/lỗi detector native, rời tab: đạt. Dùng MediaStream từ canvas và bộ đọc ZXing thật; chưa dùng camera điện thoại vật lý |
| Ảnh/mã vạch | photo_barcode, ocr_controls, ảnh La Vie gốc | Ảnh thật đọc đúng 8935005801135 và tra cứu La Vie; ảnh mã sinh trong bộ nhớ, loại tệp sai/hỏng/quá lớn và phục hồi: đạt |
| OCR | ocr_clear_image, ocr_controls, async_recovery | Tesseract thật trên ảnh chữ rõ; chọn/reset vùng, đọc lại, mở/dùng bản chép tạm, hủy lúc khởi tạo/đang nhận dạng, bỏ chữ cũ, nhập tay sau lỗi: đạt. OCR không bảo đảm đúng từng chữ |
| Chữ lớn/tốc độ | elderly, speech_controls, reading_buttons | Reload, lưu bị chặn, 375/1280 px, bàn phím và không tràn ngang với phần mở rộng: đạt |
| Âm thanh | speech_controls, speech_failure, elderly, reading_buttons | Nghe tóm tắt/từng mục/giải thích nhóm phụ gia, pause/resume/repeat/stop/speed; native audio pause đồng bộ; không voice, 413, autoplay bị chặn, audio lỗi và timeout: đạt qua mô phỏng. Không xác nhận phát âm/loa vật lý bằng các test này |
| Nhập tay/thêm bản xem | full_features, ocr_controls | Thiếu mã có hướng dẫn/focus, xác nhận, cả 5 loại trường, bất đồng, đóng/xóa, nhập sau lỗi ảnh: đạt. Đoạn vượt giới hạn speech có hướng dẫn rút ngắn, không treo giao diện |
| Lịch sử | full_features, state_export, speech_controls | Bật, thêm, chọn lại, xóa, tắt không ghi thêm, reload, storage lỗi: đạt |
| Từ cần chú ý | full_features, state_export, speech_controls | Thêm, trùng, khớp/không khớp, lưu/reload/tắt, xóa từng từ/hết, 20 từ, từ quá ngắn, storage lỗi: đạt |
| So sánh | full_features, state_export | Mở/đóng, mã sai/trùng, hai mã hợp lệ, một nguồn thiếu/202/chậm, giữ nguồn còn lại, thao tác lại: đạt |
| Tải bản tóm tắt | full_features, state_export | Tải .txt, tên file, giá trị hiển thị, đơn vị canxi 110 mg, bỏ thẻ UNKNOWN, giữ cả hai giá trị bất đồng: đạt |
| Bàn phím/thu gọn/link | elderly, reading_buttons, ocr_controls | Skip, home, focus sau lỗi, summary đóng/mở, các nút chọn ảnh, link nguồn HTTPS và giấy phép local 200: đạt |

## Lỗi đã phát hiện và sửa trong đợt này

1. HTTP 202 bị đi vào nhánh `response.ok` và có thể trình bày như thành công. Đã sửa thứ tự xử lý và kiểm tra browser.
2. Trường OCR nhập khác dữ liệu gốc bị resolver trả CONFLICT/value null, rồi giao diện lọc bỏ vì tưởng không có nội dung. Đã giữ thẻ có alternatives và kiểm tra browser.
3. Cắt toàn bộ kết quả OCR ở ngưỡng 80 rồi quy lỗi cho ảnh gây bế tắc. Đã thử mô hình tessdata_best trên vùng chữ ảnh gốc (không cải thiện, không đưa mô hình mới vào sản phẩm). Luồng hiện thử PSM6 trên ảnh màu, sau đó PSM11/ảnh xám nếu cần; điểm >=70 đưa vào ô sửa, 35–69 cho bản chép tạm mở theo yêu cầu, thấp hơn không tự đọc thành tiếng. Điểm là độ tin cậy của OCR, không phải chất lượng ảnh hay bảo đảm đúng chữ.
4. Phản hồi yêu cầu cũ có thể ghi đè yêu cầu mới: thêm kiểm tra controller trước cập nhật và finally; browser kiểm tra với yêu cầu chồng nhau.
5. Nút đóng bị khóa trong khi OCR đang chạy: cho phép hủy, dùng mã tác vụ để bỏ kết quả cũ, giải phóng worker khởi tạo muộn; browser kiểm tra việc hủy và nhập tay sau lỗi.
6. Camera thiếu bộ đọc native không có phương án quét trực tiếp: dùng ZXing đã bundle. Thêm mã phiên camera để việc cấp quyền muộn không tự mở camera sau khi hủy.
7. Âm thanh lỗi chỉ báo thử lại, yêu cầu provider có thể chờ vô hạn: thêm fallback giọng thiết bị và timeout 12 giây; kiểm thử browser mô phỏng provider chậm, audio hỏng và autoplay bị chặn.
8. So sánh thiếu timeout và cũng nhận nhầm HTTP 202: thêm timeout riêng mỗi mã, giữ kết quả phần còn lại và thông báo thử lại.
9. File tải xuống dùng khóa dinh dưỡng thô và cả trường trống đã ẩn trên trang: xuất các thẻ đang hiển thị với đơn vị đã đổi, kèm giá trị gốc khi có bất đồng.
10. Khi tra cứu lỗi chỉ có đoạn thông báo: thêm nút Thử tra cứu lại và Đọc chữ trên bao bì, kiểm tra cả hai đường hồi phục.
11. Chọn vùng khi ảnh ngoài màn hình/cuộn mượt dễ lệch khung: đưa ảnh vào giữa màn hình ngay lập tức trước khi chọn; kiểm tra lại bằng ảnh gốc và OCR vùng chọn.
12. Nút pause chính không theo trạng thái pause từ thanh audio native: đồng bộ qua sự kiện pause/playing, đã kiểm tra.

## Kết quả chạy lại

- 60 kiểm thử Python đạt; cú pháp app.js/features.js/speech.js đạt.
- 12/12 file kiểm thử browser đạt trên phiên bản hiện tại; log từng file và tổng hợp ở `.playwright-cli/final-report.json` (artifact local, không commit).
- Sau lần chạy tổng, sửa cuộn vùng chọn từ auto sang instant và chạy lại ca liên quan `ocr_controls_review.js` cùng ảnh La Vie gốc.
- Ảnh La Vie gốc: mã đúng, tra cứu đúng hồ sơ; vùng chữ cho điểm 68, có bản chép tạm và hướng dẫn sửa/chọn lại; không còn thông báo quy lỗi chất lượng ảnh. Bản chép vẫn sai chữ, không được xem là thành phần đã xác minh.

## Chạy lại toàn bộ

Localhost cần bật OFF cho hai ca đọc thông tin Vinamilk thật. Chạy từ PowerShell:

```powershell
& ./backend/tests/browser/run_reviews.ps1
```

Runner ghim Playwright CLI 0.1.24; trường hợp PowerShell của máy chặn chạy script thì có thể chạy từng lệnh CLI như STAKEHOLDER_UX_REVIEW.md. Runner không gọi Cloud TTS tính phí; chỉ các ca dữ liệu thực dùng OFF qua bộ đệm local.

## Giới hạn của kết luận

Không còn ca phần mềm đang biết bị thất bại trong tập kiểm tra trên. Điều đó không bảo đảm không có lỗi trong mọi thiết bị hoặc mọi ảnh. Chưa đo giọng Việt thật trên loa/điện thoại, chưa cấp quyền bằng camera vật lý và chưa thực hiện nghiên cứu với người lớn tuổi thật. Các thử nghiệm mô phỏng chỉ xác minh điều khiển và phục hồi, không thay thế các kiểm tra thực địa đó.

`ocr_clear_image_review.js` chạy Tesseract thật trên ảnh chữ tiếng Việt sinh trong bộ nhớ: nhận được các câu chính, confidence 94; tiêu đề còn một dấu sai. Bằng chứng này xác nhận không chặn nhầm toàn bộ ảnh rõ, không chứng minh OCR luôn đúng.

## Chạy kiểm thử hiện có

`backend/tests/browser/full_features_review.js`: fixture browser, không tiêu tốn API bên ngoài, kiểm tra các nhóm tra cứu, lịch sử, watch list, so sánh, nhập tay, export và demo.

Các file browser chạy bằng Playwright CLI theo hướng dẫn trong STAKEHOLDER_UX_REVIEW.md. Artifact và ảnh cá nhân nằm ngoài Git.
