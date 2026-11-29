# LabelVoice Backend

Backend của LabelVoice phục vụ website/PWA và API tra cứu thông tin nhãn thực phẩm.
Khi chạy local, website và API dùng chung địa chỉ `http://127.0.0.1:8080`, không cần
chạy frontend riêng. Máy chủ sử dụng thư viện chuẩn Python; các dịch vụ lấy dữ liệu
sản phẩm, gợi ý món ăn và giọng đọc đám mây đều là tính năng tùy chọn.

Mặc định, backend chỉ trả về **một sản phẩm giả lập** có mã `000000000000`, không
gọi nhà cung cấp bên ngoài và không cần tài khoản AWS, Google hay cơ sở dữ liệu.
Dữ liệu giả lập không đại diện cho sản phẩm thật.

## Mục lục

- [Cấu trúc và trách nhiệm](#cấu-trúc-và-trách-nhiệm)
- [Chạy local](#chạy-local)
- [Biến môi trường local](#biến-môi-trường-local)
- [API local](#api-local)
- [Dữ liệu và trạng thái bằng chứng](#dữ-liệu-và-trạng-thái-bằng-chứng)
- [Tích hợp tùy chọn](#tích-hợp-tùy-chọn)
- [Backend trên AWS](#backend-trên-aws)
- [Kiểm tra và xác minh](#kiểm-tra-và-xác-minh)
- [Xử lý lỗi thường gặp](#xử-lý-lỗi-thường-gặp)
- [Tài liệu liên quan](#tài-liệu-liên-quan)

## Cấu trúc và trách nhiệm

```text
backend/
├── src/labelvoice/
│   ├── server.py              # HTTP server local, định tuyến API và tài nguyên web
│   ├── gtin.py                # Kiểm tra mã EAN/UPC và chữ số kiểm tra
│   ├── catalog.py             # Danh mục sản phẩm giả lập trong bộ nhớ
│   ├── evidence.py            # Tổng hợp bằng chứng theo từng trường dữ liệu
│   ├── off.py                 # Adapter Open Food Facts, chuẩn hóa, cache và hạn mức
│   ├── reviewed.py            # Dữ liệu có nguồn đã được rà soát theo mã sản phẩm
│   ├── meal_products.py       # Sản phẩm dùng kèm và liên kết nguồn
│   ├── recipes.py             # Gợi ý công thức qua Spoonacular
│   ├── google_tts.py          # Tổng hợp giọng tiếng Việt thành MP3
│   ├── web_assets.py          # Danh sách tài nguyên web được phép phục vụ
│   ├── aws_web_handler.py     # Handler trial và logic DynamoDB dùng chung
│   ├── aws_site_handler.py    # Lambda phục vụ website và health check
│   ├── aws_product_handler.py # Lambda chỉ nhận yêu cầu tra cứu sản phẩm
│   ├── aws_speech_handler.py  # Lambda giọng đọc với hạn mức riêng
│   └── web/                  # HTML/CSS/JS, PWA, ZXing, Tesseract và mô hình tiếng Việt
├── fixtures/off_responses/    # JSON mẫu để kiểm thử adapter OFF
├── tests/                    # Unit test và kiểm thử HTTP/handler
│   └── browser/              # Kịch bản kiểm tra giao diện trong Chromium
└── requirements-tts.txt       # Dependency tùy chọn cho Google ADC khi chạy local
```

Luồng tra cứu local: trình duyệt gửi mã → `server.py` kiểm tra GTIN → tìm trong
`catalog.py` → nếu chưa có và OFF được bật, gọi `off.py` → trả JSON kèm trạng thái
bằng chứng. Một số mã có dữ liệu rà soát trong `reviewed.py` được bổ sung hoặc dùng
làm phương án dự phòng theo điều kiện của route local; đây không phải danh mục
đầy đủ cho mọi sản phẩm.

Nhận dạng mã trong ảnh bằng ZXing và OCR tiếng Việt bằng Tesseract chạy **trong
trình duyệt**. Ảnh và khung hình camera không được tải lên backend. Khi tìm được mã
trong ảnh, giao diện tự bắt đầu tra cứu bằng mã đó. PWA có thể cài từ trình duyệt
tương thích và lưu bộ khung giao diện cùng tài nguyên OCR sau khi tải; API sản phẩm
và âm thanh đám mây không nằm trong cache offline. Giọng đọc của trình duyệt phụ
thuộc trình duyệt/hệ điều hành và không được đảm bảo luôn hoạt động offline.

## Chạy local

### Yêu cầu

- Python 3.12 là phiên bản đang được dùng trong CI. Các lệnh Windows bên dưới dùng
  trình khởi chạy `py -3`; trên macOS/Linux dùng `python3`.
- Trình duyệt hiện đại để sử dụng giao diện; camera yêu cầu quyền truy cập và ngữ
  cảnh an toàn như HTTPS hoặc localhost.
- Không cần `pip install`, Node.js hoặc database để chạy chế độ giả lập mặc định.
  Node.js chỉ cần khi chạy các công cụ kiểm tra trình duyệt hoặc hạ tầng CDK.

### Windows PowerShell

Chạy từ thư mục gốc repository:

```powershell
cd backend
py -3 --version
$env:PYTHONPATH = 'src'
py -3 -m labelvoice.server
```

### macOS/Linux hoặc Bash

Chạy từ thư mục gốc repository:

```bash
cd backend
PYTHONPATH=src python3 -m labelvoice.server
```

Mở [website local](http://127.0.0.1:8080/) hoặc
[health check](http://127.0.0.1:8080/v1/health). Nhập `000000000000` để thử sản phẩm
giả lập. Nhấn `Ctrl+C` trong terminal đang chạy để dừng server.

Nếu có GNU Make và Python được gọi bằng `python3`, có thể dùng `make run` từ thư
mục gốc thay cho các lệnh trên.

### Đổi cổng

Ví dụ trong PowerShell, khi đang ở `backend/`:

```powershell
$env:LABELVOICE_PORT = '8081'
py -3 -m labelvoice.server
```

Trong Bash:

```bash
LABELVOICE_PORT=8081 PYTHONPATH=src python3 -m labelvoice.server
```

Khi đổi cấu hình, dừng server rồi chạy lại. Các biến được đặt trong terminal chỉ
áp dụng cho terminal đó và các tiến trình được khởi chạy từ nó.

## Biến môi trường local

Backend **không tự đọc file `.env`**. Cần đặt biến trong shell trước khi chạy.
File [`.env.example`](../.env.example) ở thư mục gốc chủ yếu dành cho cấu hình AWS,
không phải danh sách toàn bộ cấu hình local.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PYTHONPATH` | Chưa đặt | Dùng `src` khi ở `backend/`, hoặc `backend/src` khi ở thư mục gốc. |
| `LABELVOICE_HOST` | `127.0.0.1` | Địa chỉ lắng nghe; mặc định chỉ truy cập trên máy đang chạy. |
| `LABELVOICE_PORT` | `8080` | Cổng HTTP local. |
| `PORT` | Chưa đặt | Nếu có, giá trị này được ưu tiên hơn `LABELVOICE_PORT`. |
| `LABELVOICE_PUBLIC_DEMO` | `false` | Bật chế độ demo công khai; xem giới hạn bên dưới. |
| `LABELVOICE_OFF_ENABLED` | `false` | Bật tra cứu Open Food Facts khi có giá trị `true`. |
| `LABELVOICE_OFF_CONTACT_EMAIL` | Trống | Email liên hệ của dự án, bắt buộc khi bật OFF. |
| `LABELVOICE_OFF_BASE_URL` | `https://world.openfoodfacts.net` | Host OFF staging; adapter cũng chấp nhận host production chính thức `.org`. |
| `LABELVOICE_GOOGLE_TTS_ENABLED` | `false` | Bật Google Cloud Text-to-Speech; local sử dụng ADC. |
| `SPOONACULAR_API_KEY` | Trống | Bật gợi ý công thức khi có API key. |

Các cờ local ở trên được bật bằng chuỗi `true` (không phân biệt hoa/thường).
Giới hạn OFF local nằm trong `OFFConfig` của `off.py`; các biến AWS `OFF_MAX_*`
không thay đổi hạn mức của server local.

**Demo công khai:** server chỉ cho phép bind ra ngoài loopback khi đồng thời đặt
`LABELVOICE_HOST=0.0.0.0` và `LABELVOICE_PUBLIC_DEMO=true`. Chế độ này từ chối khởi
động nếu OFF hoặc Google TTS được bật, đồng thời bỏ qua Spoonacular API key. Nó
chỉ phục vụ danh mục giả lập. Cấu hình mẫu có trong [`render.yaml`](../render.yaml);
hướng dẫn xem thử trên điện thoại nằm ở [README gốc](../README.md#temporary-phone-preview-on-render).
Không dùng HTTP server local này thay cho kiến trúc production được mô tả bên dưới.

## API local

Base URL mặc định: `http://127.0.0.1:8080`.

| Phương thức | Đường dẫn | Kết quả |
| --- | --- | --- |
| `GET` | `/`, `/index.html` | Giao diện web. |
| `GET` | Các đường dẫn trong `web_assets.ASSETS` | CSS, JS, manifest, icon và tài nguyên OCR. |
| `GET` | `/v1/health` | Trạng thái tiến trình và cờ cấu hình tính năng. |
| `GET` | `/v1/products/{gtin}` | Sản phẩm đã chuẩn hóa hoặc lỗi tra cứu. |
| `GET` | `/v1/recipes/{group}` | Gợi ý công thức, cần Spoonacular API key. |
| `POST` | `/v1/speech` | MP3 giọng tiếng Việt, cần bật và cấu hình Google TTS. |

API local không có đăng nhập hay endpoint tạo/sửa/xóa sản phẩm. JSON API dùng
`Content-Type: application/json; charset=utf-8` và `Cache-Control: no-store`.
Website gọi API cùng origin; server không cấu hình CORS cho frontend ở origin khác.
`HEAD` hỗ trợ tài nguyên web và health; `HEAD` cho sản phẩm/công thức trả `405`.
Các phương thức `PUT`, `PATCH`, `DELETE`, `OPTIONS` trả `405`.

### Health check

Ở terminal PowerShell thứ hai:

```powershell
Invoke-RestMethod 'http://127.0.0.1:8080/v1/health'
```

Hoặc dùng curl:

```bash
curl -i http://127.0.0.1:8080/v1/health
```

Phản hồi mặc định:

```json
{
  "status": "ok",
  "version": "0.1.0",
  "mode": "local-fixtures",
  "speech_cloud_enabled": false,
  "recipes_enabled": false
}
```

Khi bật OFF, `mode` là `local-fixtures+off`. Health check phản ánh cấu hình của
tiến trình; nó không gọi thử OFF, Google hoặc Spoonacular để xác minh kết nối hay
thông tin xác thực.

### Tra cứu sản phẩm

```powershell
Invoke-RestMethod 'http://127.0.0.1:8080/v1/products/000000000000' |
    ConvertTo-Json -Depth 10
```

```bash
curl -i http://127.0.0.1:8080/v1/products/000000000000
```

Quy tắc mã đầu vào:

- Chỉ nhận chữ số ASCII, giữ nguyên số `0` ở đầu, không chuyển GTIN thành số nguyên.
- Hỗ trợ EAN-8 (8 chữ số), UPC-A (12 chữ số), EAN-13 (13 chữ số) và kiểm tra checksum.
- Route HTTP không nhận metadata symbology: mã 8 chữ số được hiểu là EAN-8.
  Helper `parse_barcode(..., symbology='UPC_E')` hỗ trợ mở rộng UPC-E sang UPC-A,
  nhưng không được tự suy đoán UPC-E từ đường dẫn API.
- Không hỗ trợ GTIN-14 qua parser hiện tại. QR chứa URL không được coi là mã sản phẩm.

Hai mã dùng để kiểm tra lỗi trong chế độ mặc định:

| Mã | HTTP / `code` | Ý nghĩa |
| --- | --- | --- |
| `4006381333932` | `400 / INVALID_GTIN` | Sai chữ số kiểm tra. |
| `4006381333931` | `404 / LOCAL_DEMO_NOT_FOUND` | Mã hợp lệ nhưng không có trong danh mục giả lập. |

`LOCAL_DEMO_NOT_FOUND` chỉ nói rằng danh mục hiện tại không có bản ghi; không có
nghĩa là sản phẩm không tồn tại trên thị trường.

### Tổng hợp giọng đọc

Gửi JSON có trường `text` không rỗng. Giới hạn là **4.500 byte UTF-8**, không phải
4.500 ký tự; chữ tiếng Việt có thể chiếm nhiều byte.

```powershell
$body = [System.Text.Encoding]::UTF8.GetBytes('{"text":"Xin chào, đây là LabelVoice."}')
Invoke-WebRequest -Uri 'http://127.0.0.1:8080/v1/speech' -Method Post `
    -ContentType 'application/json; charset=utf-8' -Body $body -OutFile 'speech.mp3'
```

Khi đã cấu hình thành công, phản hồi là `audio/mpeg`. Nếu chưa bật provider, API
trả `503 / GOOGLE_TTS_NOT_READY` và không tạo được tệp MP3 hợp lệ. Giao diện web có
phương án dùng giọng tiếng Việt của trình duyệt khi giọng đám mây không khả dụng.
Luồng nghe chữ OCR từ ảnh hiện dùng giọng thiết bị.

### Gợi ý công thức

`group` nhận một trong bốn giá trị: `milk`, `canned_legumes`, `canned_fish`, `herring`.
Backend dùng danh sách nguyên liệu cố định theo nhóm, không nhận truy vấn nguyên
liệu tùy ý từ người dùng.

```bash
curl -i http://127.0.0.1:8080/v1/recipes/milk
```

Dạng phản hồi thành công: `{"source":"spoonacular","recipes":[...]}`. Mỗi công
thức có `title`, `url`; danh sách có tối đa hai kết quả và có thể rỗng. Khi không
có key, route trả `503 / RECIPES_NOT_CONFIGURED`. Route này hiện chỉ có ở server
local, chưa được triển khai trong các Lambda AWS.

### Mã lỗi

Phản hồi lỗi JSON có trường `code`; `message` và các trường bổ sung tùy từng lỗi.

| HTTP | `code` | Tình huống |
| --- | --- | --- |
| `400` | `INVALID_GTIN` | Mã sai định dạng, độ dài hoặc checksum. |
| `400` | `INVALID_SPEECH_REQUEST` | Body/JSON không hợp lệ, văn bản rỗng hoặc body vượt giới hạn nhận vào. |
| `404` | `LOCAL_DEMO_NOT_FOUND` | Không có sản phẩm trong chế độ giả lập. |
| `404` | `PRODUCT_NOT_FOUND` | OFF đã xác nhận không tìm thấy và route không có dữ liệu dự phòng phù hợp. |
| `404` | `UNKNOWN_RECIPE_GROUP` | Nhóm công thức không hỗ trợ. |
| `404` | `NOT_FOUND` | Đường dẫn không hỗ trợ. |
| `405` | `METHOD_NOT_ALLOWED` | Phương thức không được phép; phản hồi có header `Allow`. |
| `413` | `SPEECH_TEXT_TOO_LONG` | Văn bản vượt 4.500 byte UTF-8 trong body được chấp nhận. |
| `429` | `RATE_LIMITED` | Chạm hạn mức OFF local hoặc provider đang giới hạn. |
| `429` | `GOOGLE_TTS_RATE_LIMITED` | Google giới hạn yêu cầu giọng đọc. |
| `502` | `GOOGLE_TTS_UNAVAILABLE` | Lỗi gọi hoặc xử lý phản hồi Google TTS ở local. |
| `503` | `UPSTREAM_UNAVAILABLE` | OFF lỗi, timeout hoặc trả dữ liệu không hợp lệ. |
| `503` | `GOOGLE_TTS_NOT_READY` | Chưa bật TTS, thiếu dependency hoặc không lấy được ADC hợp lệ. |
| `503` | `RECIPES_NOT_CONFIGURED` | Chưa có Spoonacular API key. |
| `503` | `RECIPES_UNAVAILABLE` | Provider công thức lỗi hoặc trả dữ liệu không hợp lệ. |
| `503` | `WEB_ASSET_UNAVAILABLE` | Thiếu hoặc không đọc được tài nguyên web đã đăng ký. |

Đọc header `Retry-After` khi có trên lỗi hạn mức; không liên tục gửi lại yêu cầu.

## Dữ liệu và trạng thái bằng chứng

Sản phẩm trả về có các khóa chính:

| Khóa | Nội dung |
| --- | --- |
| `schema_version`, `revision`, `resolver_version` | Phiên bản schema, bản ghi và bộ xử lý dữ liệu. |
| `gtin` | Mã sản phẩm dạng chuỗi. |
| `data_mode` | `synthetic_fixture`, `open_food_facts` hoặc `reviewed_source` tùy nguồn. |
| `fields` | Giá trị và bằng chứng của từng trường. |
| `freshness` | Thời điểm lấy nguồn (`source_fetched_at`) và trạng thái `stale`. |
| `source_license` | Ghi chú giấy phép/nguồn. |
| `display_claims_are_not_safety_assurance` | Cờ nhắc rằng thông tin hiển thị không bảo đảm an toàn thực phẩm. |

Fixture mặc định có bốn trường `name`, `ingredients_text`, `allergens`, `nutrition`.
Nguồn OFF có thể bổ sung `may_contain_allergens`, `food_group`, `serving_suggestion`,
`brands`, `quantity`, `packaging`, `countries`. Kết quả local từ nguồn thật có thể
có `meal_product` khi tìm được sản phẩm dùng kèm. Client cần xử lý trường bị thiếu
và giá trị `null`, không giả định mọi nguồn trả về cùng tập trường.

Ví dụ trường dị ứng của fixture, trích từ phản hồi thực tế:

```json
{
  "value": null,
  "evidence_state": "UNKNOWN",
  "source_refs": [],
  "warnings": ["NO_ALLERGEN_EVIDENCE"]
}
```

Các trường qua bộ tổng hợp `evidence.py` còn có `observed_at` và `alternatives`.

| `evidence_state` | Cách hiểu |
| --- | --- |
| `PRESENT` | Có bằng chứng về giá trị được ghi nhận. |
| `MAY_CONTAIN` | Nguồn ghi khả năng có vết/chứa; không gộp với thành phần khai báo. |
| `EXPLICIT_ABSENCE_CLAIM` | Nguồn có tuyên bố không chứa; không tự suy ra từ dữ liệu trống. |
| `UNKNOWN` | Chưa đủ bằng chứng. |
| `CONFLICT` | Các nguồn mâu thuẫn hoặc khác biến thể bao bì; giữ thông tin trong `alternatives`. |

Thiếu thông tin dị ứng **không đồng nghĩa** với không có chất gây dị ứng. Bộ xử lý
không tự bỏ qua mâu thuẫn để chọn một giá trị. Thứ tự ưu tiên nguồn đã rà soát,
OFF, OCR chỉ được dùng khi bằng chứng đồng thuận; OCR không trở thành tuyên bố
được nhà sản xuất xác nhận.

## Tích hợp tùy chọn

### Open Food Facts (OFF)

Trong terminal PowerShell đang ở `backend/`, đặt cấu hình trước khi chạy server:

```powershell
$env:PYTHONPATH = 'src'
$env:LABELVOICE_OFF_ENABLED = 'true'
$env:LABELVOICE_OFF_CONTACT_EMAIL = Read-Host 'Email liên hệ thật của dự án'
$env:LABELVOICE_OFF_BASE_URL = 'https://world.openfoodfacts.net'
py -3 -m labelvoice.server
```

Trong Bash:

```bash
export LABELVOICE_OFF_ENABLED=true
read -r -p 'Email liên hệ thật của dự án: ' LABELVOICE_OFF_CONTACT_EMAIL
export LABELVOICE_OFF_CONTACT_EMAIL
export LABELVOICE_OFF_BASE_URL=https://world.openfoodfacts.net
PYTHONPATH=src python3 -m labelvoice.server
```

Adapter hiện dùng API v3, ưu tiên trường tiếng Việt và chỉ yêu cầu tập trường cần
thiết. Nó gửi `User-Agent` chứa email liên hệ và tự thêm Basic Auth cho host
staging `.net`. Khi OFF tắt, adapter không phát sinh request; khi bật nhưng email
thiếu/sai định dạng, server từ chối khởi động.

| Kiểm soát local | Giá trị mặc định trong mã |
| --- | --- |
| Timeout mỗi lần gọi OFF | 2,5 giây |
| Lượt chưa có cache | 10/phút; 500 cho mỗi khoảng 24 giờ theo đồng hồ của tiến trình |
| Cache tìm thấy | 7 ngày |
| Cache OFF xác nhận `404` | 6 giờ |
| Số mục cache tối đa | 500 |
| Kích thước body OFF tối đa | 1 MiB |
| Tự retry lỗi mạng | Không |

Cache và bộ đếm local nằm trong RAM, mất khi khởi động lại và không chia sẻ giữa
các tiến trình. Hạn mức ngày local dùng đồng hồ monotonic, không đặt lại theo
nửa đêm UTC. Lỗi mạng không được
lưu thành kết quả “không tìm thấy”. Giới hạn AWS bổ sung được mô tả ở phần sau.

Mặc định `.net` là môi trường staging, dữ liệu có thể khác production. Việc chuyển
sang `.org` cần có chủ đích, email do dự án quản lý và rà soát yêu cầu sử dụng,
ghi nguồn, giấy phép trước khi vận hành. Xem
[hướng dẫn API OFF](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/)
và [hướng dẫn giấy phép OFF](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/).
Backend hiện không tải hoặc phân phối lại ảnh sản phẩm từ OFF.
Dữ liệu OFF dùng giấy phép ODbL; nội dung riêng lẻ theo Database Contents License.

### Google Cloud Text-to-Speech local

Local dùng **Application Default Credentials (ADC)**. Dependency bổ sung là
`google-auth[requests]` trong `requirements-tts.txt`; không cần cài toàn bộ Google
Cloud SDK Python hay AWS SDK để chạy server local.

Chuẩn bị dự án Google Cloud có Cloud Text-to-Speech API và billing đã bật, cài
Google Cloud CLI, rồi chạy từ `backend/`:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-tts.txt
gcloud init
gcloud auth application-default login
$env:PYTHONPATH = 'src'
$env:LABELVOICE_GOOGLE_TTS_ENABLED = 'true'
.\.venv\Scripts\python.exe -m labelvoice.server
```

Trong Bash:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-tts.txt
gcloud init
gcloud auth application-default login
LABELVOICE_GOOGLE_TTS_ENABLED=true PYTHONPATH=src .venv/bin/python -m labelvoice.server
```

Dùng đúng Python của `.venv` khi khởi chạy để nhận dependency vừa cài. Giọng được
chọn trong mã là `vi-VN-Neural2-A`, ngôn ngữ `vi-VN`, đầu ra MP3. Văn bản được chọn
để đọc qua cloud được gửi đến Google khi bật tính năng; ảnh không được gửi đi.
Server local chưa có bộ đếm giọng đọc 5/phút, 100/ngày như Lambda. Không lưu token,
file credential hay API key vào repository.

### Spoonacular

Nhập API key trong cùng terminal PowerShell dùng để khởi động server:

```powershell
$env:SPOONACULAR_API_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Spoonacular API key' -AsSecureString)).Password
$env:PYTHONPATH = 'src'
py -3 -m labelvoice.server
```

Nếu cần Google TTS đồng thời, dùng Python trong `.venv` thay cho `py -3`.
Client gọi `findByIngredients`, timeout 3 giây, đọc tối đa 64 KiB, lấy tối đa ba
ứng viên và trả tối đa hai công thức có nguyên liệu phù hợp. Cache theo nhóm trong
RAM: 10 phút cho kết quả thành công, 60 giây cho lỗi. Không có key hoặc không có
công thức phù hợp thì giao diện dùng gợi ý phục vụ đã được rà soát khi có.

## Backend trên AWS

Chạy `labelvoice.server` không tạo tài nguyên AWS. Kiến trúc AWS được định nghĩa
riêng trong [`infra/cdk`](../infra/cdk), dùng API Gateway HTTP API định tuyến trực
tiếp tới từng Lambda; không có lời gọi Lambda sang Lambda.

| Chức năng | Entry point Python | Route | Timeout / concurrency production |
| --- | --- | --- | --- |
| Website và health | `labelvoice.aws_site_handler.handler` | `GET /`, `GET /{proxy+}`, `GET /v1/health` | 5 giây / 8 |
| Tra cứu | `labelvoice.aws_product_handler.handler` | `GET /v1/products/{gtin}` | 5 giây / 2 |
| Giọng đọc | `labelvoice.aws_speech_handler.handler` | `POST /v1/speech` | 10 giây / 1 |

`LabelVoiceTrial` là stack riêng dùng `labelvoice.aws_web_handler.handler`, chỉ
phục vụ dữ liệu giả lập và hard-disable OFF. Production dùng DynamoDB làm cache
và lưu hạn mức/khóa dùng chung giữa các instance. Lambda sản phẩm không dùng
`catalog.py` làm kho dữ liệu như local; không nên giả định dữ liệu dự phòng local
trong `reviewed.py` cũng được phục vụ theo cùng cách trên AWS.

Các biến runtime sau do cấu hình hạ tầng cấp, không cần đặt để chạy local:

| Biến Lambda | Mặc định/nguồn cấu hình | Mục đích |
| --- | --- | --- |
| `AWS_REGION` | Môi trường Lambda | Region dùng cho DynamoDB. |
| `DATA_TABLE` | Tên bảng từ CDK | Lưu cache, bộ đếm và khóa tra cứu. |
| `APP_MODE` | `aws-production` hoặc `aws-synthetic-trial` | Nhãn chế độ trong health. |
| `DAILY_LOOKUP_LIMIT` | `100` | Tổng lượt tra cứu GTIN hợp lệ mỗi ngày UTC, kể cả đọc cache. |
| `OFF_MAX_PER_MINUTE` | `10` | Hạn mức OFF dùng chung mỗi phút. |
| `OFF_MAX_PER_DAY` | `25` | Hạn mức OFF dùng chung mỗi ngày UTC. |
| `OFF_CACHE_TTL_SECONDS` | `604800` | Cache sản phẩm 7 ngày. |
| `OFF_NEGATIVE_TTL_SECONDS` | `21600` | Cache kết quả không tìm thấy 6 giờ. |
| `OFF_LOCK_LEASE_SECONDS` | `8` | Thời hạn khóa chống gọi trùng cùng GTIN. |
| `GOOGLE_TTS_SECRET_ARN` | CDK cấp khi cấu hình voice | ARN secret chứa API key Google TTS ở phía server. |

Khi synth CDK, `LABELVOICE_DAILY_LOOKUP_LIMIT` được ánh xạ thành
`DAILY_LOOKUP_LIMIT`; `LABELVOICE_GOOGLE_TTS_SECRET_ARN` được ánh xạ thành
`GOOGLE_TTS_SECRET_ARN` và bật cờ TTS cho site/speech. Local vẫn dùng ADC, không
tự đọc secret theo ARN này.

Khác biệt phản hồi AWS cần lưu ý:

- `202 / LOOKUP_PENDING`, `Retry-After: 2`: một request khác đang tra cứu cùng mã.
- `429 / DAILY_LIMIT_REACHED`: hết ngân sách tra cứu trong ngày UTC.
- `429 / RATE_LIMITED`: hết hạn mức OFF dùng chung hoặc provider giới hạn.
- `429 / GOOGLE_TTS_RATE_LIMITED`: speech chạm mức 5/phút, 100/ngày hoặc Google giới hạn.
- `503 / GOOGLE_TTS_UNAVAILABLE`: speech Lambda không gọi được Google/secret;
  local dùng HTTP `502` cho lỗi provider giọng đọc.
- `503 / WEB_ASSET_TOO_LARGE`: phản hồi tài nguyên vượt ngưỡng handler cho phép.

Speech Lambda nhận tối đa 4.500 byte văn bản mỗi yêu cầu, giới hạn âm thanh 4 MiB;
các lần gọi upstream thất bại vẫn tiêu thụ ngân sách speech. Cache sản phẩm và bộ
đếm tra cứu/giọng đọc được giữ qua restart bằng DynamoDB; văn bản và âm thanh
speech không được lưu trong bảng. Đây là kiểm soát mức sử dụng, không phải trần
hóa đơn AWS/Google.

Quy trình triển khai và các điều kiện OFF production nằm trong
[README gốc](../README.md#production-stack-deployed-directly-to-its-target-account).
Production synth/deploy yêu cầu bật OFF, email liên hệ thật, host `.org` và cờ
`LABELVOICE_OFF_PRODUCTION_APPROVED=true` xác nhận đã rà soát yêu cầu nhà cung cấp.
Các lệnh kiểm tra local bên dưới không triển khai stack hay tạo tài nguyên cloud.

## Kiểm tra và xác minh

Chạy các lệnh trong phần này từ **thư mục gốc repository**. Nếu đang ở `backend/`,
chạy `cd ..` trước. Dùng terminal không có `PORT` hay các cấu hình provider đã bật
từ phiên thử trước để kiểm tra đúng chế độ mặc định.

### Unit test và HTTP/handler test

PowerShell:

```powershell
$env:PYTHONPATH = 'backend/src'
py -3 -m unittest discover -s backend/tests -v
```

Bash:

```bash
PYTHONPATH=backend/src python3 -m unittest discover -s backend/tests -v
```

Bộ test kiểm tra GTIN, bằng chứng mâu thuẫn/thiếu dữ liệu, route HTTP, cache và
hạn mức OFF, recipes, TTS, DynamoDB giả lập, tách handler và tài nguyên web/PWA.
Các provider được mock; bộ test này không cần AWS credential, Google ADC hoặc
API key thật. Test HTTP tự mở server, trong đó có cổng cố định `18080`.

### Smoke test local

```powershell
py -3 scripts/smoke_local.py
```

```bash
python3 scripts/smoke_local.py
```

Script tự khởi động server, kiểm tra health, trang chủ, tài nguyên, fixture, GTIN
sai/không có dữ liệu và việc từ chối ghi, rồi dừng tiến trình. Nó không cần server
chạy sẵn. Để kiểm tra đúng mặc định, dùng terminal không có `PORT` hay cấu hình
provider đã bật từ phiên thử trước.

Với GNU Make, `make test` chạy thêm test mô hình chi phí trong `scripts/finops`,
còn `make smoke` gọi script smoke trên.

### Kiểm tra trình duyệt và hạ tầng

Các bước này là tùy chọn, cần môi trường công cụ riêng:

- `backend/tests/browser/run_reviews.ps1`: cần Node.js/npm, Chromium cho Playwright
  CLI và server ở `127.0.0.1:8080` với OFF bật. Script có thể tải package qua `npx`
  và các luồng sản phẩm có thể gọi OFF thật; không thuộc bộ unit test mock ở trên.
  Log/báo cáo được ghi trong `.playwright-cli/`.
- Chạy `npm ci` rồi `npm test` trong `infra/cdk/` để kiểm tra template, định tuyến
  và quyền Lambda. Node.js yêu cầu từ 22 theo `infra/cdk/package.json`; các test này
  không deploy AWS.

## Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| `No module named labelvoice` | Kiểm tra thư mục hiện tại và `PYTHONPATH`: `src` trong `backend/`, `backend/src` ở gốc. |
| `python3` không chạy trên Windows | Dùng `py -3`; không bắt buộc cài Make cho các lệnh PowerShell. |
| `Address already in use` hoặc `WinError 10048` | Dừng tiến trình dùng cổng hoặc đổi `LABELVOICE_PORT`; kiểm tra cả `PORT` vì có độ ưu tiên cao hơn. |
| Thay `.env` nhưng cấu hình không đổi | Server không tự nạp `.env`; đặt biến trong terminal và khởi động lại server. |
| Nhập mã thật nhưng luôn `LOCAL_DEMO_NOT_FOUND` | OFF đang tắt; mặc định chỉ có fixture `000000000000`. |
| OFF bật nhưng server dừng ngay | Kiểm tra email liên hệ và base URL HTTPS chính thức, không có path/query/credential trong URL. |
| `GOOGLE_TTS_NOT_READY` dù health báo bật | Health chỉ báo cờ bật; kiểm tra ADC, dependency và Python đang chạy có đúng `.venv` hay không. |
| Gửi nhiều chữ tiếng Việt bị từ chối | Kiểm tra số byte UTF-8, chia đoạn hoặc đọc riêng từng mục. |
| `RECIPES_NOT_CONFIGURED` | Đặt `SPOONACULAR_API_KEY` trong cùng terminal, rồi chạy lại server; public demo luôn tắt tính năng này. |
| Không truy cập được từ điện thoại trong LAN | Mặc định server chỉ bind loopback; dùng hướng dẫn demo HTTPS trong README gốc để kiểm tra PWA/camera. |
| Camera không mở | Kiểm tra quyền camera, HTTPS/localhost và khả năng hỗ trợ của trình duyệt; có thể nhập mã thủ công. |
| Giao diện vẫn dùng tài nguyên cũ | Tải lại; nếu cần, xóa service worker/cache của site trong DevTools rồi mở lại. |

## Tài liệu liên quan

- [README dự án: chạy thử, preview điện thoại, trial và production](../README.md).
- [Luồng đọc dễ tiếp cận, PWA và cấu hình speech production](../docs/ACCESSIBLE_UPGRADE.md).
- [Phạm vi chức năng web](../WEB_SCOPE.md).
- [Sơ đồ kiến trúc và luồng xử lý](../docs/diagrams/README.md).
- [Danh mục dịch vụ AWS](../docs/diagrams/AWS_SERVICE_INVENTORY.md).
- [Giấy phép thư viện nhận dạng mã và OCR](src/labelvoice/web/vendor/THIRD_PARTY_NOTICES.md).
