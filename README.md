# [TOOL] Trợ lý Đồng Nai — Sổ đầu bài & Lịch báo giảng

Công cụ hỗ trợ giáo viên thao tác nhanh trên cổng thông tin `https://truong.dongnai.edu.vn/`, triển khai dưới dạng **Bookmarklet tự động cập nhật** qua GitHub Pages.

- **Trang cài đặt & hướng dẫn trực quan:** https://cee-ka.github.io/TOOL-tro-ly-dong-nai/

## Tính năng chính

1. **Cài đặt 1 lần bằng kéo thả:** Giáo viên chỉ cần kéo nút **Trợ lý Đồng Nai** lên thanh Dấu trang (`Bookmark Bar`). Mỗi lần cập nhật `app.js` lên GitHub, công cụ tự động chạy bản mới nhất mà không cần cài lại.
2. **Điền tự động Sổ đầu bài:** Tự động điền điểm (`HT = 4`, `KL = 3`, `VS = 2`, `CC = 1`, `Tổng = 10`, `Hoàn thành`, `Nhận xét: Học tốt`) cho các dòng đã có **Tên bài dạy**.
3. **Sao chép Lịch báo giảng giữa 2 tuần:** Lưu tạm dữ liệu tuần mẫu vào `localStorage` của trình duyệt và điền sang tuần mới (giữ nguyên số tiết PPCT để đối chiếu).
4. **Nhập Thời khóa biểu từ Email (`.eml`):** Tự động đọc file `.eml`, chuẩn hóa tên môn viết tắt (`T. Anh → Tiếng Anh`, `N.văn → Ngữ văn`, `GDTC`), cho xem trước và điền đúng Thứ / Buổi / Tiết.
5. **An toàn dữ liệu:** Không tự động bấm nút Lưu trên hệ thống trường; giáo viên luôn kiểm tra lại rồi tự bấm Lưu chính thức.

## Cấu trúc thư mục

```text
├── index.html              # Trang cài đặt kéo-thả & hướng dẫn sử dụng (GitHub Pages)
├── styles.css              # Giao diện Flat Design
├── app.js                  # Script Bookmarklet (Shadow DOM, tự nhận diện trang)
├── assets/
│   └── guides/             # Bộ 6 ảnh SVG hướng dẫn từng bước
├── legacy-extension/       # Mã nguồn Chrome Extension phiên bản cũ (tham khảo)
├── .nojekyll               # Tắt xử lý Jekyll khi deploy GitHub Pages
└── .gitignore
```

## Cập nhật công cụ

Chỉ cần chỉnh sửa `app.js` (hoặc `index.html`, `styles.css`, `assets/`) rồi `git push` lên nhánh `main`. GitHub Pages sẽ tự động cập nhật và người dùng nhận phiên bản mới ngay ở lần bấm bookmark tiếp theo.

## Liên hệ hỗ trợ

- **Tác giả:** Vũ Sơn Lâm
- **SĐT:** 0979442250
- **STK:** 5906205157060
