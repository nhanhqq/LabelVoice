# LabelVoice — hai flow chuyển từ mẫu Downloads

## Current one-page icon architecture

`LabelVoice_Combined_Flows.drawio` is now an **icon-first, English-only, single-page architecture** with 37 embedded icons and 40 connections. It uses the official July 2026 AWS icon package. It shows browser processing, production resources, logical DynamoDB items, IAM/CloudWatch and the CDK/trial deployment plane. Region backgrounds are not filled.

See `AWS_SERVICE_INVENTORY.md` for the complete list of 7 core AWS services plus optional Secrets Manager and the distinction between runtime, trial and deployment. AWS CDK is tooling, not an additional service. The previous text-heavy architecture is backed up in Downloads as `LabelVoice_Architecture_Detailed_Text.drawio`; the earlier two-page version remains `LabelVoice_Combined_Flows_2pages.drawio`. The PNG is a white-page preview; the editable drawio/SVG does not fill region backgrounds.

Nguồn mẫu: `Flow1.drawio`, `Flow2.drawio` trong Downloads. Bản gốc giữ nguyên. Bản đã chỉnh được đặt cả trong thư mục này và Downloads với hậu tố LabelVoice.

- `Flow1_LabelVoice_AWS.drawio`: luồng tra cứu theo CDK production — API Gateway HTTP API, Lambda LabelVoiceProductionHandler, DynamoDB ProductionCache, CloudWatch Logs và IAM. Open Food Facts là nguồn ngoài AWS.
- `Flow2_LabelVoice_OCR.drawio`: ảnh/mã vạch/OCR của web local — ZXing, Canvas, Tesseract, bản chép chưa xác minh và giọng đọc trên thiết bị; chỉ gửi GTIN khi bấm Tra cứu, sau đó tham chiếu luồng AWS ở Flow 1.
- SVG/PNG cùng tên dùng để xem nhanh. `.drawio` là bản chỉnh sửa bằng diagrams.net. Icon Client/API Gateway/Lambda/DynamoDB được tái sử dụng từ mẫu người dùng.

## Đổi tên và nội dung so với mẫu

| Trong mẫu | Trong LabelVoice |
|---|---|
| Next.js tìm nhà hàng, GET /search | Website HTML/CSS/JS đọc nhãn, GET /v1/products/{gtin} |
| SearchAPI / ReviewAPI / QueryAPI | Lambda LabelVoiceProductionHandler; không có ba Lambda nghiệp vụ này trong stack |
| Restaurants / SearchCache / PhotoVerification / ReviewPosts | DynamoDB ProductionCache (tên construct CDK; tên bảng vật lý do triển khai tạo) |
| Titan embeddings / vector ranking | Tra cứu GTIN, cache, quota, per-GTIN lock và Open Food Facts |
| Upload ảnh S3, presigned URL | Ảnh chỉ nằm trong trình duyệt, chưa có API upload ảnh trong phạm vi hiện tại |
| ImageProcessor Lambda + Rekognition | Canvas + Tesseract/ZXing tại máy; không gắn nhãn các thư viện này thành dịch vụ AWS |
| Cognito JWT authorizer | API tra cứu công khai, authorizationType NONE trong CDK |
| CloudFront / Route 53 / WAF | Không nằm trong stack hiện tại; quota/throttling được ghi đúng ở API Gateway, Lambda và DynamoDB |

## Căn cứ

- `infra/cdk/lib/labelvoice-production-stack.js`: resource, route, IAM, giới hạn và retention.
- `infra/cdk/lib/labelvoice-trial-stack.js`: S3 chỉ tham chiếu gói triển khai Lambda trong trial.
- `backend/src/labelvoice/aws_web_handler.py`: website/API, cache, quota, lock và OFF.
- `backend/src/labelvoice/web/features.js`, `app.js`, `speech.js`, `server.py`: luồng ảnh/OCR/giọng của web local.

Sơ đồ mô tả **những gì code đang định nghĩa**. Không dùng sơ đồ để khẳng định tài nguyên AWS đang live; lượt chỉnh này không truy cập tài khoản AWS hay triển khai tài nguyên. Route/assets của bản web local và CDK production hiện chưa hoàn toàn đồng bộ; Flow 2 không khẳng định toàn bộ web local đã chạy trên AWS.
