/**
 * Gửi thông báo về Telegram khi tạo hóa đơn hoặc lưu lịch hẹn.
 * Cần 2 Thuộc tính tập lệnh: TELE_TOKEN và TELE_CHAT_ID.
 */

function sendTele_(text) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("TELE_TOKEN");
  const chatId = props.getProperty("TELE_CHAT_ID");
  if (!token || !chatId)
    throw new Error("Chưa có TELE_TOKEN hoặc TELE_CHAT_ID");
  const res = UrlFetchApp.fetch(
    "https://api.telegram.org/bot" + token + "/sendMessage",
    {
      method: "post",
      payload: { chat_id: chatId, text: text },
      muteHttpExceptions: true,
    },
  );
  if (res.getResponseCode() !== 200) throw new Error(res.getContentText());
}

function vnd_(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "đ";
}

function notify_(req, data) {
  try {
    let lines;
    if (req.action === "createInvoice") {
      lines = [
        "🧾 HÓA ĐƠN MỚI " + data.number,
        "Khách: " + [data.customer, data.phone].filter(String).join(" - "),
      ].concat(
        data.items.map(function (i) {
          return (
            "• " +
            i.name +
            " x" +
            i.qty +
            ": " +
            vnd_(i.amount) +
            " (" +
            i.staffName +
            ")"
          );
        }),
      );
      if (data.discount > 0) lines.push("Giảm: " + vnd_(data.discount));
      lines.push("TỔNG: " + vnd_(data.total));
    } else if (req.action === "saveBooking") {
      lines = [
        req.id ? "✏️ SỬA LỊCH HẸN" : "📅 LỊCH HẸN MỚI",
        "Thời gian: " +
          data.time +
          " ngày " +
          data.date.split("-").reverse().join("/"),
        "Khách: " + [data.customer, data.phone].filter(String).join(" - "),
        "Dịch vụ: " + data.serviceNames,
        data.deposit ? "Đã cọc" : "Chưa cọc",
      ];
    } else {
      return;
    }
    if (data.note) lines.push("Ghi chú: " + data.note);
    if (req.user) lines.push("Người thao tác: " + req.user);
    sendTele_(lines.join("\n"));
  } catch (e) {
    console.error(e); // lỗi Telegram không làm hỏng việc lưu đơn
  }
}

// Chạy tay một lần để cấp quyền và thử gửi.
function testTele() {
  sendTele_("Kết nối Telegram thành công ✅");
}
