/* =====================================================================
   ProductHub — Admin Customer Orders View
   Connects to GET /api/admin/orders and PATCH /api/admin/orders/:id/status
   Uses the same MongoDB database as Admin Products & Customer Store.
   ===================================================================== */

// Same origin when served by Express; localhost only when opened as a file
const ADMIN_ORDERS_API =
  window.location.protocol === "file:"
    ? "http://localhost:5000/api/admin/orders"
    : "/api/admin/orders";
const STATUS_OPTIONS = ["Pending", "Processing", "Shipped", "Delivered", "Cancelled"];

let orders = [];
let searchDebounceTimer = null;

// DOM Elements
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const menuToggleBtn = document.getElementById("menuToggleBtn");
const sidebarCloseBtn = document.getElementById("sidebarCloseBtn");

const connectionDot = document.getElementById("connectionDot");
const connectionStatusText = document.getElementById("connectionStatusText");

const totalOrdersStat = document.getElementById("totalOrdersStat");
const cancelledOrdersMeta = document.getElementById("cancelledOrdersMeta");
const totalRevenueStat = document.getElementById("totalRevenueStat");
const pendingOrdersStat = document.getElementById("pendingOrdersStat");
const processingOrdersMeta = document.getElementById("processingOrdersMeta");
const deliveredOrdersStat = document.getElementById("deliveredOrdersStat");
const shippedOrdersMeta = document.getElementById("shippedOrdersMeta");

const ordersCountText = document.getElementById("ordersCountText");
const orderSearchInput = document.getElementById("orderSearchInput");
const orderStatusFilter = document.getElementById("orderStatusFilter");
const clearOrderFiltersBtn = document.getElementById("clearOrderFiltersBtn");
const refreshOrdersBtn = document.getElementById("refreshOrdersBtn");

const ordersErrorBanner = document.getElementById("ordersErrorBanner");
const ordersErrorText = document.getElementById("ordersErrorText");
const ordersRetryBtn = document.getElementById("ordersRetryBtn");
const ordersLoading = document.getElementById("ordersLoading");
const ordersTableWrapper = document.getElementById("ordersTableWrapper");
const ordersTableBody = document.getElementById("ordersTableBody");
const ordersEmptyState = document.getElementById("ordersEmptyState");

const orderDetailModal = document.getElementById("orderDetailModal");
const detailOrderNumber = document.getElementById("detailOrderNumber");
const detailOrderDate = document.getElementById("detailOrderDate");
const detailOrderStatus = document.getElementById("detailOrderStatus");
const detailCustomerName = document.getElementById("detailCustomerName");
const detailCustomerEmail = document.getElementById("detailCustomerEmail");
const detailPhone = document.getElementById("detailPhone");
const detailPayment = document.getElementById("detailPayment");
const detailAddress = document.getElementById("detailAddress");
const detailNotes = document.getElementById("detailNotes");
const detailItemsBody = document.getElementById("detailItemsBody");
const detailTotalPrice = document.getElementById("detailTotalPrice");
const closeDetailModalBtn = document.getElementById("closeDetailModalBtn");

const toastContainer = document.getElementById("toastContainer");

function formatPrice(amount) {
  return (
    "$" +
    Number(amount || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })
  );
}

function formatDate(dateString) {
  if (!dateString) return "—";
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function statusPillClass(status) {
  return `status-pill-${String(status || "Pending").toLowerCase()}`;
}

function setConnection(state, text) {
  connectionDot.className = `status-dot ${state}`;
  connectionStatusText.textContent = text;
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

function renderStats(stats) {
  totalOrdersStat.textContent = stats.totalOrders || 0;
  cancelledOrdersMeta.textContent = `${stats.cancelledCount || 0} cancelled`;
  totalRevenueStat.textContent = formatPrice(stats.totalRevenue || 0);
  pendingOrdersStat.textContent = stats.pendingCount || 0;
  processingOrdersMeta.textContent = `${stats.processingCount || 0} processing`;
  deliveredOrdersStat.textContent = stats.deliveredCount || 0;
  shippedOrdersMeta.textContent = `${stats.shippedCount || 0} shipped`;
}

function renderTable(totalInDb) {
  ordersCountText.textContent = `Showing ${orders.length} of ${totalInDb} ${
    totalInDb === 1 ? "order" : "orders"
  }`;

  if (orders.length === 0) {
    ordersTableBody.innerHTML = "";
    ordersTableWrapper.hidden = true;
    ordersEmptyState.hidden = false;
    return;
  }

  ordersEmptyState.hidden = true;
  ordersTableWrapper.hidden = false;

  ordersTableBody.innerHTML = orders
    .map((order) => {
      const id = order.id || order._id;
      const itemsSummary = (order.items || [])
        .map((i) => `${i.quantity}× ${i.name}`)
        .join(", ");
      const isCancelled = order.status === "Cancelled";

      const optionsHtml = STATUS_OPTIONS.map(
        (status) =>
          `<option value="${status}" ${order.status === status ? "selected" : ""}>${status}</option>`
      ).join("");

      return `
        <tr>
          <td>
            <strong>${escapeHtml(order.orderNumber)}</strong>
            <span class="order-sub-text">${formatDate(order.createdAt)}</span>
          </td>
          <td>
            <strong>${escapeHtml(order.customerName)}</strong>
            <span class="order-sub-text">${escapeHtml(order.customerEmail)}</span>
          </td>
          <td>
            <div style="max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(itemsSummary)}">
              ${escapeHtml(itemsSummary)}
            </div>
            <span class="order-sub-text">${order.totalItems} total item(s)</span>
          </td>
          <td class="price-cell">${formatPrice(order.totalPrice)}</td>
          <td><span class="badge ${statusPillClass(order.status)}">${escapeHtml(order.status)}</span></td>
          <td>
            <select
              class="order-status-select"
              data-status-order-id="${escapeHtml(id)}"
              aria-label="Update status for ${escapeHtml(order.orderNumber)}"
              ${isCancelled ? "disabled title=\"Cancelled orders cannot be reopened\"" : ""}
            >
              ${optionsHtml}
            </select>
          </td>
          <td class="text-right">
            <button type="button" class="icon-btn icon-btn-edit" data-view-order="${escapeHtml(id)}">
              View
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function fetchOrders() {
  const params = new URLSearchParams();
  const q = orderSearchInput.value.trim();
  const status = orderStatusFilter.value;

  if (q) params.append("search", q);
  if (status && status !== "all") params.append("status", status);

  const url = params.toString() ? `${ADMIN_ORDERS_API}?${params.toString()}` : ADMIN_ORDERS_API;

  setConnection("loading", "Syncing...");
  ordersLoading.hidden = false;
  ordersErrorBanner.hidden = true;
  ordersTableWrapper.hidden = true;
  ordersEmptyState.hidden = true;

  try {
    const response = await fetch(url);
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new Error((data && data.message) || `Request failed (${response.status}).`);
    }

    orders = Array.isArray(data.data) ? data.data : [];
    const stats = data.stats || { totalOrders: orders.length };

    setConnection("online", "Connected (Live)");
    ordersLoading.hidden = true;
    renderStats(stats);
    renderTable(stats.totalOrders || 0);
  } catch (error) {
    setConnection("offline", "Disconnected");
    ordersLoading.hidden = true;
    ordersErrorText.textContent =
      error instanceof TypeError
        ? "Cannot connect to the server. Please try again in a moment."
        : error.message;
    ordersErrorBanner.hidden = false;
    showToast(ordersErrorText.textContent, "error");
  }
}

async function updateOrderStatus(orderId, newStatus) {
  try {
    const response = await fetch(`${ADMIN_ORDERS_API}/${encodeURIComponent(orderId)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error((data && data.message) || "Failed to update order status.");
    }
    showToast(`Order status updated to "${newStatus}".`, "success");
    await fetchOrders();
  } catch (error) {
    showToast(error.message, "error");
    await fetchOrders();
  }
}

function openOrderDetails(orderId) {
  const order = orders.find((o) => (o.id || o._id) === orderId);
  if (!order) return;

  const addr = order.shippingAddress || {};

  detailOrderNumber.textContent = order.orderNumber;
  detailOrderDate.textContent = formatDate(order.createdAt);
  detailOrderStatus.textContent = order.status;
  detailOrderStatus.className = `badge ${statusPillClass(order.status)}`;

  detailCustomerName.textContent = order.customerName;
  detailCustomerEmail.textContent = order.customerEmail;
  detailPhone.textContent = addr.phone || "—";
  detailPayment.textContent = order.paymentMethod || "Cash on Delivery";
  detailAddress.textContent = `${addr.fullName || ""}, ${addr.address || ""}, ${addr.city || ""}`;
  detailNotes.textContent = addr.notes ? `Notes: ${addr.notes}` : "No extra delivery notes.";

  detailItemsBody.innerHTML = (order.items || [])
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.name)}</td>
          <td>${item.quantity}</td>
          <td>${formatPrice(item.price)}</td>
          <td class="text-right"><strong>${formatPrice(item.lineTotal)}</strong></td>
        </tr>
      `
    )
    .join("");

  detailTotalPrice.textContent = formatPrice(order.totalPrice);
  orderDetailModal.hidden = false;
  closeDetailModalBtn.focus();
}

function closeOrderDetails() {
  orderDetailModal.hidden = true;
}

// Sidebar mobile events
menuToggleBtn.addEventListener("click", () => {
  sidebar.classList.add("open");
  sidebarOverlay.classList.add("active");
});
sidebarCloseBtn.addEventListener("click", () => {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("active");
});
sidebarOverlay.addEventListener("click", () => {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("active");
});

orderSearchInput.addEventListener("input", () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(fetchOrders, 300);
});
orderStatusFilter.addEventListener("change", fetchOrders);
clearOrderFiltersBtn.addEventListener("click", () => {
  orderSearchInput.value = "";
  orderStatusFilter.value = "all";
  fetchOrders();
});
refreshOrdersBtn.addEventListener("click", fetchOrders);
ordersRetryBtn.addEventListener("click", fetchOrders);

ordersTableBody.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-status-order-id]");
  if (!select) return;
  const orderId = select.dataset.statusOrderId;
  const newStatus = select.value;

  if (newStatus === "Cancelled") {
    if (!window.confirm("Cancel this order? Product stock will be restored to inventory.")) {
      fetchOrders();
      return;
    }
  }
  updateOrderStatus(orderId, newStatus);
});

ordersTableBody.addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-view-order]");
  if (!btn) return;
  openOrderDetails(btn.dataset.viewOrder);
});

closeDetailModalBtn.addEventListener("click", closeOrderDetails);
orderDetailModal.addEventListener("click", (event) => {
  if (event.target === orderDetailModal) closeOrderDetails();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !orderDetailModal.hidden) closeOrderDetails();
});

fetchOrders();
