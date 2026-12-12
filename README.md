# Cozy City Café

Một game 3D đời sống ven biển với phố Cozy, đồi Hoa Sim và vịnh Mây. Bản phố 3D trước đây vẫn mở tại `/street-preview.html`.

## Vào chơi

Cư dân mới xuất hiện ở trung tâm với **120 xu**. Bạn có thể bỏ qua lời chào, chọn một gợi ý để đánh dấu bản đồ hoặc tự đi bất kỳ đâu. Nút **Túi** hiển thị đồ đã mua và sản vật.

- **Phố** — gặp chị Lam xin làm pha chế, nhận đơn từ anh Phúc, làm ở tiệm sửa xe hoặc mở quầy trà sữa sau khi tích đủ 200 xu. Bếp phố bán đồ ăn và nước. Bãi xe có xe máy dùng miễn phí.
- **Đồi** — nhận tin báo mất đồ từ đội trưởng An rồi đi xử lý ở quảng trường, trực ca ở trạm y tế hoặc giao đơn tới nhà trên đồi.
- **Vịnh** — bác Hải bán cần, mồi và rổ. Câu xong mang cá trở lại bán. Chị San cho thuê thuyền và bán kính lặn. Dùng thuyền để ra bãi ngọc hoặc vùng đánh bắt.
- **Thể lực** — chạy và di chuyển làm đói nhanh hơn. Khi đói, sức giảm dần và nhân vật đi chậm. Bỏ đói quá lâu làm mất máu. Bếp và trạm y tế hỗ trợ hồi phục.
- **Điều khiển** — WASD hoặc phím mũi tên, kéo chuột xoay góc nhìn, Shift chạy, E nói chuyện. Điều khiển cảm ứng dùng joystick và nút tương tác.

Solo lưu xu, nghề đã đăng ký, quyền mở quầy và túi đồ trên thiết bị. Chế độ online lưu các mục này theo tài khoản tại máy chủ. Mỗi lần đăng nhập bạn xuất phát từ trung tâm. Vé số dùng xu trong game.

## Chạy trên máy tính

Yêu cầu Node.js 22.12+ hoặc 24.

```sh
npm ci
npm run build
npm start
```

Mở `http://localhost:3000`. Để thử multiplayer, mở hai tab, bấm **Chơi solo** và tạo hai tài khoản khác nhau trên cùng địa chỉ. `npm run dev` chạy frontend riêng và chế độ solo. Nếu đã chạy backend ở cổng 3000, nhập `http://localhost:3000` trong hộp thoại online khi thử frontend dev.

## Máy chủ cho APK và bạn bè

Chạy một tiến trình Node lâu dài sau reverse proxy HTTPS có hỗ trợ nâng cấp WebSocket ở `/city`. Máy chủ phục vụ cả web lẫn WebSocket, và dùng `GET /health` để theo dõi. Một phòng có tối đa 24 cư dân. Lưu thư mục `CITY_DATA_DIR` trên ổ đĩa bền vững và sao lưu tệp `players.json`; chỉ chạy một tiến trình cho mỗi tệp dữ liệu.

```sh
docker build -t cozy-city .
docker run -d --restart unless-stopped --name cozy-city \
  -p 127.0.0.1:3000:3000 -v cozy-data:/app/data cozy-city
```

Ví dụ Caddy trên cùng máy chủ, thay `cozy.example.com` bằng tên miền có DNS trỏ về máy:

```caddyfile
cozy.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Nhập URL HTTPS này trong APK hoặc mở URL từ trình duyệt. Nếu đặt proxy trước Node và muốn giới hạn đăng nhập theo IP người chơi, hãy cấu hình proxy chuẩn hóa tiêu đề `X-Forwarded-For` và bật `CITY_TRUST_LOCAL_PROXY=1` trên Node.

Cả hai người bật mic để nói chuyện trong phạm vi 18 m. Âm lượng giảm theo khoảng cách. WebRTC dùng STUN mặc định; thiết lập TURN qua `CITY_ICE_SERVERS` (mảng cấu hình WebRTC ICE dạng JSON) cho mạng yêu cầu chuyển tiếp. Dùng thông tin TURN dành riêng cho game. Vercel phục vụ được frontend và solo; triển khai WebSocket trên một máy chủ Node riêng nếu giữ frontend trên Vercel.

## Đóng gói Android

Android 8.0 trở lên, Android System WebView có WebGL 2. APK chứa sẵn bản web để chơi solo khi mất mạng. Mic sử dụng quyền Android khi người chơi bật trong trận online. Để build, chuẩn bị Android SDK platform 35, Build Tools 35.0.0, JDK, Node.js và `zip`.

```sh
npm ci
ANDROID_SDK_ROOT=/path/to/android-sdk bash android/build-apk.sh
```

APK nằm ở `android/out/CozyCityCafe.apk`. Đặt `VITE_CITY_SERVER` lúc build nếu muốn nhập sẵn URL máy chủ. Bản mặc định ký bằng khóa phát triển. Khi phát hành, đặt `CITY_ANDROID_KEYSTORE`, `CITY_ANDROID_STORE_PASS`, `CITY_ANDROID_KEY_PASS` và `CITY_ANDROID_KEY_ALIAS` để dùng khóa của dự án.
