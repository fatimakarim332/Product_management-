/* =====================================================================
   ProductHub — Frontend Logic (Phase 3: MongoDB + Fetch API Integration)
   localStorage has been completely replaced with live Express + MongoDB
   REST API requests using JavaScript Fetch API.
   ===================================================================== */

// Backend API Base URL (same-origin on Express/Railway, localhost fallback for file://)
const API_BASE_URL =
  window.location.protocol === "file:"
    ? "http://localhost:5000/api/products"
    : "/api/products";
const LOW_STOCK_LIMIT = 5;
const SEARCH_DEBOUNCE_MS = 300;

// Inline SVG fallback image (used when Image URL is empty or fails to load)
const FALLBACK_IMAGE =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <rect width="96" height="96" rx="12" fill="#e2e8f0"/>
      <path d="M48 24l20 11v26L48 72 28 61V35z" fill="none" stroke="#64748b" stroke-width="4" stroke-linejoin="round"/>
      <path d="M28 35l20 11 20-11M48 46v26" fill="none" stroke="#64748b" stroke-width="4" stroke-linejoin="round"/>
    </svg>`
  );

// Application State
let products = [];
let pendingDeleteId = null;
let searchDebounceTimer = null;
let isSubmitting = false;
let latestRequestId = 0;

// ==================== DOM ELEMENT REFERENCES ====================
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const menuToggleBtn = document.getElementById("menuToggleBtn");
const sidebarCloseBtn = document.getElementById("sidebarCloseBtn");
const navLinks = document.querySelectorAll(".nav-link");

const connectionDot = document.getElementById("connectionDot");
const connectionStatusText = document.getElementById("connectionStatusText");

const quickAddBtn = document.getElementById("quickAddBtn");
const navSearchInput = document.getElementById("navSearchInput");

// Stat elements
const totalProductsStat = document.getElementById("totalProductsStat");
const totalUnitsMeta = document.getElementById("totalUnitsMeta");
const totalValueStat = document.getElementById("totalValueStat");
const lowStockStat = document.getElementById("lowStockStat");
const outOfStockMeta = document.getElementById("outOfStockMeta");
const totalCategoriesStat = document.getElementById("totalCategoriesStat");

// Form elements
const productFormSection = document.getElementById("productFormSection");
const productForm = document.getElementById("productForm");
const formTitle = document.getElementById("formTitle");
const formSubtitle = document.getElementById("formSubtitle");
const formModeBadge = document.getElementById("formModeBadge");
const editProductIdInput = document.getElementById("editProductId");

const nameInput = document.getElementById("productName");
const priceInput = document.getElementById("productPrice");
const categoryInput = document.getElementById("productCategory");
const quantityInput = document.getElementById("productQuantity");
const imageInput = document.getElementById("productImage");
const descriptionInput = document.getElementById("productDescription");

const imagePreview = document.getElementById("imagePreview");
const previewPlaceholder = document.querySelector(".preview-placeholder");

const submitBtn = document.getElementById("submitBtn");
const submitBtnText = document.getElementById("submitBtnText");
const resetBtn = document.getElementById("resetBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");

// Table, Filter, Loading & Error elements
const productsTableSection = document.getElementById("productsTableSection");
const tableWrapper = document.getElementById("tableWrapper");
const productsTableBody = document.getElementById("productsTableBody");
const tableCountText = document.getElementById("tableCountText");
const searchInput = document.getElementById("searchInput");
const categoryFilter = document.getElementById("categoryFilter");
const clearFiltersBtn = document.getElementById("clearFiltersBtn");
const loadingIndicator = document.getElementById("loadingIndicator");
const loadingText = document.getElementById("loadingText");
const apiErrorBanner = document.getElementById("apiErrorBanner");
const apiErrorText = document.getElementById("apiErrorText");
const retryBtn = document.getElementById("retryBtn");
const emptyState = document.getElementById("emptyState");
const emptyStateTitle = document.getElementById("emptyStateTitle");
const emptyStateText = document.getElementById("emptyStateText");
const emptyActionBtn = document.getElementById("emptyActionBtn");
const categoryBreakdown = document.getElementById("categoryBreakdown");

// Delete modal elements
const deleteModal = document.getElementById("deleteModal");
const deleteModalMessage = document.getElementById("deleteModalMessage");
const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");
const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");

// Toast container
const toastContainer = document.getElementById("toastContainer");

// ==================== API HELPER (FETCH WRAPPER) ====================
function setConnectionStatus(status, text) {
  connectionDot.className = `status-dot ${status}`;
  connectionStatusText.textContent = text;
}

function setTableLoading(isLoading, message = "Loading products from database...") {
  loadingIndicator.hidden = !isLoading;
  loadingText.textContent = message;
  if (isLoading) {
    tableWrapper.hidden = true;
    emptyState.hidden = true;
  } else {
    tableWrapper.hidden = false;
  }
}

function showErrorBanner(message) {
  apiErrorText.textContent = message;
  apiErrorBanner.hidden = false;
}

function hideErrorBanner() {
  apiErrorBanner.hidden = true;
}

// Reusable Fetch API helper: handles JSON parsing & clean error messages
async function apiRequest(url, options = {}) {
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
  } catch {
    throw new Error(
      "Cannot connect to backend server. Make sure the Express server and MongoDB are running."
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const details =
      data && Array.isArray(data.errors) && data.errors.length > 0
        ? ` ${data.errors.join(" ")}`
        : "";
    const message = (data && data.message ? data.message : `Request failed (${response.status}).`) + details;
    const err = new Error(message);
    err.status = response.status;
    err.errors = data && data.errors ? data.errors : [];
    throw err;
  }

  return data;
}

// ==================== DATABASE API OPERATIONS ====================
async function fetchProducts() {
  const params = new URLSearchParams();
  const query = searchInput.value.trim();
  const selectedCategory = categoryFilter.value;

  if (query) params.append("search", query);
  if (selectedCategory && selectedCategory !== "all") {
    params.append("category", selectedCategory);
  }

  const url = params.toString() ? `${API_BASE_URL}?${params.toString()}` : API_BASE_URL;
  const requestId = ++latestRequestId;

  setConnectionStatus("loading", "Syncing...");
  setTableLoading(true, "Loading products from database...");
  hideErrorBanner();

  try {
    const result = await apiRequest(url);
    if (requestId !== latestRequestId) return; // Ignore stale response from older search/filter

    products = Array.isArray(result.data) ? result.data : [];

    setConnectionStatus("online", "Connected (Live)");
    setTableLoading(false);

    const stats = result.stats || {
      totalProducts: products.length,
      totalUnits: 0,
      totalValue: 0,
      lowOrOutCount: 0,
      outOfStockCount: 0,
      totalCategories: 0,
      categoryCounts: {}
    };

    renderStats(stats);
    renderCategories(stats.categoryCounts || {});
    renderTable(stats.totalProducts);
  } catch (error) {
    if (requestId !== latestRequestId) return;

    console.error("Error fetching products:", error);
    setConnectionStatus("offline", "Disconnected");
    setTableLoading(false);
    tableWrapper.hidden = true;
    emptyState.hidden = true;
    showErrorBanner(error.message);
    showToast(error.message, "error");
  }
}

// ==================== UTILITY HELPERS ====================
function getProductId(product) {
  return product.id || product._id;
}

function formatPrice(amount) {
  return (
    "$" +
    Number(amount).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })
  );
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function getStockStatus(quantity) {
  if (quantity === 0) {
    return { label: "Out of Stock", className: "badge-out-stock" };
  }
  if (quantity <= LOW_STOCK_LIMIT) {
    return { label: "Low Stock", className: "badge-low-stock" };
  }
  return { label: "In Stock", className: "badge-in-stock" };
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3500);
}

// ==================== VALIDATION HELPERS ====================
function setFieldError(inputEl, errorElId, message) {
  const group = inputEl.closest(".form-group");
  const errorEl = document.getElementById(errorElId);

  if (message) {
    group.classList.add("has-error");
    errorEl.textContent = message;
    return false;
  }

  group.classList.remove("has-error");
  errorEl.textContent = "";
  return true;
}

function clearAllErrors() {
  setFieldError(nameInput, "nameError", "");
  setFieldError(priceInput, "priceError", "");
  setFieldError(categoryInput, "categoryError", "");
  setFieldError(quantityInput, "quantityError", "");
  setFieldError(imageInput, "imageError", "");
  setFieldError(descriptionInput, "descriptionError", "");
}

function validateForm() {
  let isValid = true;

  const name = nameInput.value.trim();
  const priceValue = priceInput.value.trim();
  const price = Number(priceValue);
  const category = categoryInput.value.trim();
  const qtyValue = quantityInput.value.trim();
  const quantity = Number(qtyValue);
  const imageUrl = imageInput.value.trim();
  const description = descriptionInput.value.trim();

  if (!name) {
    isValid = setFieldError(nameInput, "nameError", "Product name is required.") && isValid;
  } else if (name.length < 2) {
    isValid = setFieldError(nameInput, "nameError", "Product name must be at least 2 characters.") && isValid;
  } else {
    setFieldError(nameInput, "nameError", "");
  }

  if (!priceValue || Number.isNaN(price)) {
    isValid = setFieldError(priceInput, "priceError", "Please enter a valid price.") && isValid;
  } else if (price <= 0) {
    isValid = setFieldError(priceInput, "priceError", "Price must be greater than 0.") && isValid;
  } else {
    setFieldError(priceInput, "priceError", "");
  }

  if (!category) {
    isValid = setFieldError(categoryInput, "categoryError", "Please select a category.") && isValid;
  } else {
    setFieldError(categoryInput, "categoryError", "");
  }

  if (qtyValue === "" || Number.isNaN(quantity)) {
    isValid = setFieldError(quantityInput, "quantityError", "Please enter the quantity.") && isValid;
  } else if (!Number.isInteger(quantity) || quantity < 0) {
    isValid = setFieldError(quantityInput, "quantityError", "Quantity must be a whole number (0 or more).") && isValid;
  } else {
    setFieldError(quantityInput, "quantityError", "");
  }

  if (imageUrl && !isValidHttpUrl(imageUrl)) {
    isValid =
      setFieldError(imageInput, "imageError", "Enter a valid URL starting with http:// or https://") &&
      isValid;
  } else {
    setFieldError(imageInput, "imageError", "");
  }

  if (!description) {
    isValid = setFieldError(descriptionInput, "descriptionError", "Description is required.") && isValid;
  } else if (description.length < 10) {
    isValid =
      setFieldError(descriptionInput, "descriptionError", "Description must be at least 10 characters.") &&
      isValid;
  } else {
    setFieldError(descriptionInput, "descriptionError", "");
  }

  return isValid;
}

function updateImagePreview() {
  const url = imageInput.value.trim();

  if (url && isValidHttpUrl(url)) {
    imagePreview.src = url;
    imagePreview.hidden = false;
    previewPlaceholder.hidden = true;

    imagePreview.onerror = () => {
      imagePreview.hidden = true;
      previewPlaceholder.hidden = false;
      previewPlaceholder.textContent = "Invalid";
    };
  } else {
    imagePreview.removeAttribute("src");
    imagePreview.hidden = true;
    previewPlaceholder.hidden = false;
    previewPlaceholder.textContent = "Preview";
  }
}

// ==================== RENDERING FUNCTIONS ====================
function renderStats(stats) {
  totalProductsStat.textContent = stats.totalProducts;
  totalUnitsMeta.textContent = `${stats.totalUnits} total ${stats.totalUnits === 1 ? "unit" : "units"} in stock`;
  totalValueStat.textContent = formatPrice(stats.totalValue);
  lowStockStat.textContent = stats.lowOrOutCount;
  outOfStockMeta.textContent = `${stats.outOfStockCount} out of stock`;
  totalCategoriesStat.textContent = stats.totalCategories;
}

function renderTable(totalInDb = products.length) {
  tableCountText.textContent = `Showing ${products.length} of ${totalInDb} ${
    totalInDb === 1 ? "product" : "products"
  }`;

  if (products.length === 0) {
    productsTableBody.innerHTML = "";
    tableWrapper.hidden = true;
    emptyState.hidden = false;

    const hasFilters = searchInput.value.trim() !== "" || categoryFilter.value !== "all";
    if (totalInDb === 0) {
      emptyStateTitle.textContent = "Your database inventory is empty";
      emptyStateText.textContent = "Use the Add Product form above to save your first product to MongoDB.";
      emptyActionBtn.hidden = true;
    } else if (hasFilters) {
      emptyStateTitle.textContent = "No matching products found";
      emptyStateText.textContent = "Try changing your search text or selected category filter.";
      emptyActionBtn.hidden = false;
    }
    return;
  }

  tableWrapper.hidden = false;
  emptyState.hidden = true;

  productsTableBody.innerHTML = products
    .map((product) => {
      const id = getProductId(product);
      const status = getStockStatus(product.quantity);
      const safeImage =
        product.imageUrl && isValidHttpUrl(product.imageUrl) ? product.imageUrl : FALLBACK_IMAGE;

      return `
        <tr>
          <td>
            <div class="product-cell">
              <img
                class="product-thumb"
                src="${escapeHtml(safeImage)}"
                alt="${escapeHtml(product.name)}"
                onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
              />
              <div class="product-meta">
                <div class="product-name" title="${escapeHtml(product.name)}">${escapeHtml(product.name)}</div>
                <div class="product-desc" title="${escapeHtml(product.description)}">${escapeHtml(product.description)}</div>
              </div>
            </div>
          </td>
          <td><span class="badge badge-category">${escapeHtml(product.category)}</span></td>
          <td class="price-cell">${formatPrice(product.price)}</td>
          <td class="qty-cell">${product.quantity}</td>
          <td><span class="badge ${status.className}">${status.label}</span></td>
          <td class="text-right">
            <div class="action-buttons">
              <button
                type="button"
                class="icon-btn icon-btn-edit"
                data-action="edit"
                data-id="${escapeHtml(id)}"
                aria-label="Edit ${escapeHtml(product.name)}"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
                Edit
              </button>
              <button
                type="button"
                class="icon-btn icon-btn-delete"
                data-action="delete"
                data-id="${escapeHtml(id)}"
                aria-label="Delete ${escapeHtml(product.name)}"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
                Delete
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderCategories(categoryCounts) {
  const entries = Object.entries(categoryCounts);

  if (entries.length === 0) {
    categoryBreakdown.innerHTML =
      '<p class="card-subtitle">No categories yet. Add products to see category statistics.</p>';
    return;
  }

  categoryBreakdown.innerHTML = entries
    .map(
      ([category, count]) => `
        <button type="button" class="category-chip-card" data-category="${escapeHtml(category)}">
          <strong>${escapeHtml(category)}</strong>
          <span>${count} ${count === 1 ? "product" : "products"}</span>
        </button>
      `
    )
    .join("");
}

// ==================== CRUD OPERATIONS (FETCH API) ====================
async function handleFormSubmit(event) {
  event.preventDefault();
  if (isSubmitting) return;

  if (!validateForm()) {
    showToast("Please fix the highlighted form errors.", "error");
    return;
  }

  const productData = {
    name: nameInput.value.trim(),
    price: Number(Number(priceInput.value).toFixed(2)),
    category: categoryInput.value,
    quantity: parseInt(quantityInput.value, 10),
    imageUrl: imageInput.value.trim(),
    description: descriptionInput.value.trim()
  };

  const editId = editProductIdInput.value;
  const isEditing = Boolean(editId);

  isSubmitting = true;
  submitBtn.disabled = true;
  resetBtn.disabled = true;
  cancelEditBtn.disabled = true;
  submitBtnText.textContent = isEditing ? "Updating..." : "Saving...";

  try {
    if (isEditing) {
      // UPDATE in MongoDB via PUT /api/products/:id
      await apiRequest(`${API_BASE_URL}/${encodeURIComponent(editId)}`, {
        method: "PUT",
        body: JSON.stringify(productData)
      });
      showToast("Product updated in MongoDB!", "success");
      exitEditMode();
    } else {
      // CREATE in MongoDB via POST /api/products
      await apiRequest(API_BASE_URL, {
        method: "POST",
        body: JSON.stringify(productData)
      });
      showToast("Product saved to MongoDB!", "success");
      resetFormState();
    }

    await fetchProducts();
  } catch (error) {
    console.error("Save product failed:", error);
    showToast(error.message, "error");
  } finally {
    isSubmitting = false;
    submitBtn.disabled = false;
    resetBtn.disabled = false;
    cancelEditBtn.disabled = false;
    submitBtnText.textContent = editProductIdInput.value ? "Update Product" : "Add Product";
  }
}

function startEditProduct(productId) {
  const product = products.find((item) => getProductId(item) === productId);
  if (!product) return;

  editProductIdInput.value = getProductId(product);
  nameInput.value = product.name;
  priceInput.value = product.price;
  categoryInput.value = product.category;
  quantityInput.value = product.quantity;
  imageInput.value = product.imageUrl || "";
  descriptionInput.value = product.description;

  clearAllErrors();
  updateImagePreview();

  formTitle.textContent = "Edit Product";
  formSubtitle.textContent = `Updating "${product.name}". Click Update Product to save changes to MongoDB.`;
  formModeBadge.textContent = "Edit Mode";
  formModeBadge.classList.add("editing");
  submitBtnText.textContent = "Update Product";
  cancelEditBtn.hidden = false;

  productFormSection.scrollIntoView({ behavior: "smooth", block: "start" });
  nameInput.focus({ preventScroll: true });
}

function resetFormState() {
  productForm.reset();
  clearAllErrors();
  updateImagePreview();
}

function exitEditMode() {
  editProductIdInput.value = "";
  resetFormState();
  formTitle.textContent = "Add New Product";
  formSubtitle.textContent = "Fill in the details below to add a product to your inventory.";
  formModeBadge.textContent = "Add Mode";
  formModeBadge.classList.remove("editing");
  submitBtnText.textContent = "Add Product";
  cancelEditBtn.hidden = true;
}

function openDeleteModal(productId) {
  const product = products.find((item) => getProductId(item) === productId);
  if (!product) return;

  pendingDeleteId = productId;
  deleteModalMessage.textContent = `Are you sure you want to delete "${product.name}" from the database? This action cannot be undone.`;
  deleteModal.hidden = false;
  confirmDeleteBtn.focus();
}

function closeDeleteModal() {
  pendingDeleteId = null;
  confirmDeleteBtn.disabled = false;
  confirmDeleteBtn.textContent = "Yes, Delete";
  cancelDeleteBtn.disabled = false;
  deleteModal.hidden = true;
}

async function confirmDelete() {
  if (!pendingDeleteId) return;

  const targetId = pendingDeleteId;
  const deletedProduct = products.find((item) => getProductId(item) === targetId);

  confirmDeleteBtn.disabled = true;
  cancelDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = "Deleting...";

  try {
    // DELETE from MongoDB via DELETE /api/products/:id
    await apiRequest(`${API_BASE_URL}/${encodeURIComponent(targetId)}`, {
      method: "DELETE"
    });

    if (editProductIdInput.value === targetId) {
      exitEditMode();
    }

    closeDeleteModal();
    showToast(
      deletedProduct ? `Deleted "${deletedProduct.name}" from database.` : "Product deleted.",
      "warning"
    );
    await fetchProducts();
  } catch (error) {
    console.error("Delete product failed:", error);
    showToast(error.message, "error");
    confirmDeleteBtn.disabled = false;
    cancelDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Yes, Delete";
  }
}

// ==================== SIDEBAR & FILTER HELPERS ====================
function openSidebar() {
  sidebar.classList.add("open");
  sidebarOverlay.classList.add("active");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("active");
}

function scheduleSearchFetch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    fetchProducts();
  }, SEARCH_DEBOUNCE_MS);
}

function clearFilters() {
  clearTimeout(searchDebounceTimer);
  searchInput.value = "";
  navSearchInput.value = "";
  categoryFilter.value = "all";
  fetchProducts();
}

// ==================== EVENT LISTENERS ====================
menuToggleBtn.addEventListener("click", openSidebar);
sidebarCloseBtn.addEventListener("click", closeSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);

navLinks.forEach((link) => {
  link.addEventListener("click", () => {
    navLinks.forEach((item) => item.classList.remove("active"));
    link.classList.add("active");
    closeSidebar();
  });
});

quickAddBtn.addEventListener("click", () => {
  exitEditMode();
  productFormSection.scrollIntoView({ behavior: "smooth", block: "start" });
  nameInput.focus({ preventScroll: true });
});

productForm.addEventListener("submit", handleFormSubmit);
resetBtn.addEventListener("click", () => {
  if (editProductIdInput.value) {
    exitEditMode();
  } else {
    resetFormState();
  }
});
cancelEditBtn.addEventListener("click", exitEditMode);

nameInput.addEventListener("input", () => setFieldError(nameInput, "nameError", ""));
priceInput.addEventListener("input", () => setFieldError(priceInput, "priceError", ""));
categoryInput.addEventListener("change", () => setFieldError(categoryInput, "categoryError", ""));
quantityInput.addEventListener("input", () => setFieldError(quantityInput, "quantityError", ""));
imageInput.addEventListener("input", () => {
  setFieldError(imageInput, "imageError", "");
  updateImagePreview();
});
descriptionInput.addEventListener("input", () =>
  setFieldError(descriptionInput, "descriptionError", "")
);

// Search & Category filter events (live API query with debounce)
searchInput.addEventListener("input", () => {
  navSearchInput.value = searchInput.value;
  scheduleSearchFetch();
});

navSearchInput.addEventListener("input", () => {
  searchInput.value = navSearchInput.value;
  scheduleSearchFetch();
});

categoryFilter.addEventListener("change", fetchProducts);
clearFiltersBtn.addEventListener("click", () => {
  clearFilters();
  showToast("Filters cleared.", "success");
});
emptyActionBtn.addEventListener("click", clearFilters);
retryBtn.addEventListener("click", fetchProducts);

productsTableBody.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  const id = button.dataset.id;

  if (action === "edit") {
    startEditProduct(id);
  } else if (action === "delete") {
    openDeleteModal(id);
  }
});

categoryBreakdown.addEventListener("click", (event) => {
  const card = event.target.closest("button[data-category]");
  if (!card) return;

  categoryFilter.value = card.dataset.category;
  fetchProducts();
  productsTableSection.scrollIntoView({ behavior: "smooth", block: "start" });
});

cancelDeleteBtn.addEventListener("click", closeDeleteModal);
confirmDeleteBtn.addEventListener("click", confirmDelete);
deleteModal.addEventListener("click", (event) => {
  if (event.target === deleteModal && !confirmDeleteBtn.disabled) {
    closeDeleteModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !deleteModal.hidden && !confirmDeleteBtn.disabled) {
    closeDeleteModal();
  }
});

// ==================== INITIALIZE APP ====================
fetchProducts();
