# Cải tiến trải nghiệm đọc nhãn — 11/11/2026

Đây là đánh giá theo tình huống và các persona trong mục 1.2 của kế hoạch dự án; chưa phải kết quả phỏng vấn hay thử nghiệm với người lớn tuổi thật. Phạm vi hiện tại là website trong WEB_SCOPE.md.

| Người sử dụng | Việc cần làm | Vấn đề quan sát trong code | Thay đổi |
|---|---|---|---|
| Người lớn tuổi khó đọc | Nghe nhãn và nghe lại con số | Chưa có tốc độ, tạm dừng, nghe lại | Tốc độ Chậm/Vừa/Nhanh, Tạm dừng/Đọc tiếp, Nghe lại |
| Người mắt kém | Phóng chữ trước khi nhập mã | Nút chữ lớn nằm trong kết quả ẩn | Đặt trên đầu trang; nhớ lựa chọn trên trình duyệt |
| Người đang mua hàng | Tìm thông tin nhanh | Kết quả nằm sau bốn công cụ dài | Kết quả ngay dưới tra cứu; thu gọn công cụ phụ |
| Người không tìm được mã hàng | Nghe chữ trực tiếp trên hộp | Cần gắn OCR vào mã trước khi nghe | Nghe chữ từ ảnh/nhập tay ngay, không bắt nhập mã |
| Người thân hỗ trợ | Thiết lập chữ và tốc độ một lần | Mỗi lần mở lại phải chỉnh | Lưu riêng lựa chọn chữ lớn và tốc độ; không lưu nội dung nhãn |
| Người dùng trình đọc màn hình | Chọn và nghe từng phần | Một số nút nghe chỉ hiện khi bật chữ lớn | Hiện nút nghe cho từng mục có dữ liệu |
| Người vận hành dữ liệu | Giữ đúng nguồn và bất đồng | Tóm tắt dễ bị hiểu là dữ liệu nguồn đã thống nhất | Giữ cảnh báo bất đồng, không đổi dữ liệu API để làm đẹp giao diện |

## Điều cần giữ

- Không tạo tên hoặc thành phần cho sản phẩm không có dữ liệu.
- Phân biệt văn bản từ ảnh chưa xác minh với dữ liệu hãng.
- Dừng đọc phải hủy cả yêu cầu âm thanh đang tải và giọng đang chờ khởi tạo.
- Không bắt bật lưu lịch sử, tạo tài khoản hoặc thiết lập sức khỏe để đọc nhãn.
- Giữ thông tin có sữa khi danh sách thành phần ghi sữa; thiếu trường dị ứng không có nghĩa là không chứa.

## Bằng chứng kiểm tra

- Backend: 60 kiểm thử đạt; kiểm tra cú pháp ba file JavaScript đạt.
- Playwright `backend/tests/browser/elderly_review.js`: chữ lớn/tốc độ được nhớ, nghe chữ không mã, tạm dừng/đọc tiếp/nghe lại, tỷ lệ sữa 99,7%, ẩn thẻ trống, thứ tự kết quả, công cụ thu gọn. Không có lỗi JavaScript trên trang; phản hồi 503 trong console là nhánh fallback được chủ động mô phỏng.
- Playwright `backend/tests/browser/speech_controls_review.js`: dừng trong lúc chờ khởi tạo voice, điều khiển âm thanh Cloud mô phỏng và đổi tốc độ đang phát. Không gọi dịch vụ tổng hợp giọng tính phí.
- Ảnh kiểm tra màn hình hẹp lưu tại `.playwright-cli/elderly-mobile.png` (artifact local, không commit).

Chạy khi localhost có OFF bật và mã Vinamilk đã tra cứu được:

```powershell
npx.cmd --yes @playwright/cli -s=labelvoice-review open http://127.0.0.1:8080/
npx.cmd --yes @playwright/cli -s=labelvoice-review run-code --filename=backend/tests/browser/elderly_review.js
npx.cmd --yes @playwright/cli -s=labelvoice-review run-code --filename=backend/tests/browser/speech_controls_review.js
```

## Giới hạn bằng chứng

Ảnh chai La Vie được người dùng cung cấp ngày 11/11 đã được chạy qua trình duyệt:
đọc vạch ra `8935005801135`, tra cứu OFF trả về “Nước Khoáng Thiên Nhiên Lavie”.
Vùng chữ cong/mờ trên cùng ảnh vẫn cho kết quả OCR sai; sau ngưỡng tin cậy 80,
ứng dụng không đưa đoạn đó vào ô nghe và hướng dẫn chụp lại. Không lưu ảnh người
dùng trong repo. Kiểm thử tái lập không cần ảnh cá nhân nằm trong
`backend/tests/browser/photo_barcode_review.js` (ảnh EAN-13 sinh trong bộ nhớ,
đọc mã, chuyển chế độ và chặn OCR có độ tin cậy thấp).

- Đã kiểm tra bố cục 375 px/1280 px, bàn phím và việc chặn localStorage. Mã kiểm tra browser được giữ trong repo để chạy lại.
- Giọng và trình phát được mô phỏng trong kiểm thử tương tác: chưa đo chất lượng phát âm/âm lượng trên điện thoại thật hoặc gọi Cloud TTS thật.
- Nghe chữ nhập tay không có mã đã được xác minh. Chất lượng nhận dạng ảnh vẫn phụ thuộc ảnh và mô hình OCR hiện có.
- Nên mời người lớn tuổi thực hiện tình huống thực tế để kiểm tra mức dễ hiểu; không xem đóng vai là thay thế nghiên cứu người dùng.
