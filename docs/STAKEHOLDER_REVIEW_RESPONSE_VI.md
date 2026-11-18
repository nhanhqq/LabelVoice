# Phản hồi review kiến trúc và sản phẩm

Tài liệu này ghi đúng trạng thái hiện tại của repository. Những điểm cần thiết bị
thật hoặc người dùng tham gia được giữ là **chưa kiểm chứng**.

| Ý kiến | Trạng thái hiện tại | Hướng xử lý |
|---|---|---|
| Vì sao dùng trial account để tạo tài nguyên ở main account? | Không có luồng cấp tài nguyên xuyên account. Script trial chỉ triển khai stack `LabelVoiceTrial` vào account của AWS profile đang chọn rồi dọn stack đó. Production là stack riêng, deploy thẳng vào account của profile production. CDK production hiện cũng yêu cầu account ID xác nhận khớp credentials. | Trial account chỉ là lựa chọn để cô lập smoke test. Nếu dự án có một account chính, chọn profile của account đó và deploy production trực tiếp; kiểm tra account ID bằng `aws sts get-caller-identity` rồi đặt `LABELVOICE_EXPECTED_AWS_ACCOUNT`. |
| Sản phẩm cho người lớn tuổi nên chạy trên điện thoại? | Giao diện hiện là website responsive, đã bổ sung PWA có thể thêm vào màn hình chính. Đây chưa phải ứng dụng native trên App Store/Play Store. | Dùng PWA để thử nghiệm luồng đọc nhãn trên điện thoại trước. Chỉ quyết định bọc native hoặc làm app riêng nếu quan sát thực tế cho thấy camera, OCR, giọng đọc hay thao tác nền của trình duyệt không đáp ứng. |
| Tesseract đã chạy ổn trên điện thoại chưa? | Chưa xác minh trên điện thoại. Thử ảnh chai La Vie 2560×1180 trên Edge desktop mất khoảng 8,1 giây với confidence 42%; crop vùng chữ rồi đọc lại mất khoảng 5,1 giây với confidence 54%. Cả hai dưới ngưỡng 70% và được giữ ở dạng nháp. Đây là một ảnh khó trên máy tính, không phải bằng chứng về tốc độ hay độ chính xác trên điện thoại. | Thử trên Android cấu hình thấp và iPhone: lần tải model đầu, lần OCR sau khi cache, ảnh rõ và ảnh khó, thời gian, lỗi nhận dạng, bộ nhớ/nhiệt/pin nếu đo được, cùng khả năng sửa hoặc từ chối chữ OCR sai. |
| Frontend được phục vụ thế nào? | Production CDK định tuyến request giao diện và `/v1/health` qua API Gateway đến `LabelVoiceSiteHandler` Lambda. Lambda đọc HTML/CSS/JavaScript, biểu tượng và tài nguyên OCR từ gói triển khai. `health` trả trạng thái/version/mode và cờ cho biết cloud speech có cấu hình không; không kiểm tra DynamoDB, Open Food Facts hay Google TTS có đang truy cập được không. S3 hiện chỉ được dùng làm staging artifact cho trial, không host website. | Nếu đưa PWA ra dùng công khai, chuyển phần tĩnh sang S3 riêng tư + CloudFront; API sản phẩm/giọng đọc giữ thành các route API. Cập nhật URL, cache, domain và quyền truy cập đồng bộ trong CDK. |
| Vì sao chưa có VPC, WAF và nhiều tầng mạng? | Stack hiện tại là API Gateway HTTP API công khai gọi các Lambda riêng. Có throttle API, giới hạn concurrency/quota, IAM theo quyền và security headers; chưa có VPC, WAF, CloudFront hay custom domain. Lambda không cần VPC chỉ để gọi Open Food Facts công khai và DynamoDB quản lý bởi AWS. | Với frontend tĩnh công khai, dùng S3 private + CloudFront OAC + WAF. WAF ở CloudFront bảo vệ request đi qua distribution nhưng không chặn gọi thẳng API Gateway HTTP API public; quota/throttle hiện tại vẫn cần giữ. Nếu cần WAF cho API, đánh giá đổi sang API Gateway REST API và gắn WAF Regional. Không thêm subnet/NAT khi chưa có tài nguyên riêng tư cần truy cập. |
| Web yếu hơn ứng dụng; vì sao khác ChatGPT? | PWA thêm được vào màn hình chính nhưng vẫn phụ thuộc trình duyệt. Thư viện quét mã ZXing (362.150 byte thô) và bộ nạp OCR Tesseract (62.961 byte thô) chỉ tải khi mở tính năng tương ứng, giảm khoảng 425 KB dữ liệu thô ở lần mở đầu (chưa tính nén). Lần quét/OCR đầu sẽ cần chờ tải thêm; sau đó tài nguyên có thể được lưu cache. Barcode/ảnh/giọng nói riêng lẻ không tạo khác biệt. Giá trị dự kiến là tra cứu lặp lại bằng mã vạch, tóm tắt ngắn tiếng Việt, hiển thị nguồn và mâu thuẫn, cùng lịch sử sản phẩm tùy chọn. | Đây là giả thuyết, chưa chứng minh có nhu cầu. Quan sát người lớn tuổi và người chăm sóc dùng sản phẩm quen thuộc; so với cách họ đang làm, kể cả ChatGPT nếu họ chọn. Đo khả năng hoàn thành, mức cần trợ giúp, độ tin cậy và việc quay lại dùng. |
| Cơ chế voice là gì; JSON có qua LLM không? | Không dùng LLM. Giao diện chuyển các trường JSON thành câu tiếng Việt theo mẫu cố định. Trang đọc `/v1/health` để biết cloud voice có bật không. Nếu tắt, chữ được đọc bằng giọng trên máy và không gửi lên API. Nếu bật, chữ được gửi tới `/v1/speech`; Speech Lambda dùng khóa trong Secrets Manager rồi gửi chữ tới Google Cloud Text-to-Speech. Nếu dịch vụ không khả dụng, trình duyệt chuyển về giọng trên máy. Ảnh gốc không gửi; văn bản OCR có thể được gửi nếu Google TTS bật. | Giữ câu đọc ngắn và trung thành với dữ liệu, nguồn, trạng thái thiếu/mâu thuẫn. Khi bật Google TTS, văn bản người dùng chọn (có thể gồm kết quả OCR) đi qua máy chủ LabelVoice tới Google và có thể phát sinh phí. Văn bản quá dài sẽ báo lỗi, không fallback. Chỉ thử LLM nếu có ca sử dụng cụ thể và đo được lỗi so với câu mẫu xác định. |

## Thứ tự đề xuất

1. Hoàn tất thử nghiệm với điện thoại thật và người dùng mục tiêu; đây là bằng chứng
   còn thiếu để quyết định PWA có đủ tốt hay cần native.
2. Nếu hướng đến truy cập công khai, tách frontend tĩnh khỏi Lambda bằng S3 private,
   CloudFront OAC và WAF. Giữ API thành lớp riêng với throttle/quota. Nếu yêu cầu
   WAF phải bảo vệ cả API, đánh giá API Gateway REST API + WAF Regional; WAF của
   CloudFront không tự đóng endpoint HTTP API public hiện tại.
3. Dựa vào nghiên cứu người dùng mới quyết định khác biệt sản phẩm, nhu cầu LLM và
   đầu tư thêm vào app native.

Các phương án trên làm phát sinh phí CloudFront, WAF, S3 và API Gateway tùy lượng truy cập;
cần ước tính theo lưu lượng đo được trước khi triển khai. Sơ đồ AWS hiện tại mô tả
tài nguyên mà CDK định nghĩa, không khẳng định chúng đang được triển khai hoặc đang
hoạt động trong AWS. Kế hoạch kiểm thử thiết bị và nhu cầu
được ghi tại [Phone and product validation plan](PHONE_AND_PRODUCT_VALIDATION_PLAN.md).
