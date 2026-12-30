/* =====================================================================
   ProductHub — Multi-Page Customer Storefront Logic
   Supports:
   - Customer Home Page       (customer.html,       data-page="home")
   - All Products Page        (products.html,       data-page="products")
   - Product Details Page     (product-details.html,data-page="details")
   Uses existing Express + MongoDB read-only GET /api/products endpoints.
   Does NOT modify Admin Side or backend files.
   ===================================================================== */

// Same origin when served by Express; localhost only when opened as a file
const API_ORIGIN = window.location.protocol === "file:" ? "http://localhost:5000" : "";
const API_BASE_URL = `${API_ORIGIN}/api/products`;
const AUTH_API_URL = `${API_ORIGIN}/api/auth`;
const CUSTOMER_API_URL = `${API_ORIGIN}/api/customer`;
const ORDERS_API_URL = `${API_ORIGIN}/api/orders`;
const CART_STORAGE_KEY = "producthub_customer_cart";
const AUTH_TOKEN_KEY = "producthub_customer_token";
const AUTH_USER_KEY = "producthub_customer_user";
const LOW_STOCK_LIMIT = 5;
const SEARCH_DEBOUNCE_MS = 300;
const FEATURED_LIMIT = 8;

const FALLBACK_IMAGE =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="280" viewBox="0 0 400 280">
      <rect width="400" height="280" fill="#e2e8f0"/>
      <path d="M200 84l52 28v62l-52 28-52-28v-62z" fill="none" stroke="#64748b" stroke-width="5" stroke-linejoin="round"/>
      <path d="M148 112l52 28 52-28M200 140v62" fill="none" stroke="#64748b" stroke-width="5" stroke-linejoin="round"/>
    </svg>`
  );

const CATEGORY_LIST = [
  "Electronics",
  "Clothing",
  "Home & Kitchen",
  "Accessories",
  "Books",
  "Sports",
  "Other"
];

// ==================== SHARED STATE ====================
const pageType = document.body.dataset.page || "home";
let cart = loadCart();
let authToken = loadStoredToken();
let currentUser = loadStoredUser();
let productsById = new Map();
let refreshCurrentPageAfterCartChange = () => {};
let refreshAuthPageUI = () => {};

// ==================== SHARED DOM ELEMENTS ====================
const mobileMenuBtn = document.getElementById("mobileMenuBtn");
const navLinksDrawer = document.getElementById("navLinksDrawer");
const navCloseBtn = document.getElementById("navCloseBtn");
const navOverlay = document.getElementById("navOverlay");
const navSearchForm = document.getElementById("navSearchForm");
const navSearchInput = document.getElementById("navSearchInput");

const storeStatusDot = document.getElementById("storeStatusDot");
const storeStatusText = document.getElementById("storeStatusText");

const openCartBtn = document.getElementById("openCartBtn");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartDrawer = document.getElementById("cartDrawer");
const cartCountBadge = document.getElementById("cartCountBadge");
const cartHeaderSubtitle = document.getElementById("cartHeaderSubtitle");
const cartItemsContainer = document.getElementById("cartItemsContainer");
const cartEmptyState = document.getElementById("cartEmptyState");
const cartFooter = document.getElementById("cartFooter");
const cartSubtotal = document.getElementById("cartSubtotal");
const checkoutBtn = document.getElementById("checkoutBtn");
const clearCartBtn = document.getElementById("clearCartBtn");

const navAuthGuest = document.getElementById("navAuthGuest");
const navAuthUser = document.getElementById("navAuthUser");
const openProfileBtn = document.getElementById("openProfileBtn");
const navUserAvatar = document.getElementById("navUserAvatar");
const navUserName = document.getElementById("navUserName");
const logoutBtn = document.getElementById("logoutBtn");

const profileModal = document.getElementById("profileModal");
const closeProfileBtn = document.getElementById("closeProfileBtn");
const profileForm = document.getElementById("profileForm");
const profileNameInput = document.getElementById("profileNameInput");
const profileNameError = document.getElementById("profileNameError");
const profileEmailInput = document.getElementById("profileEmailInput");
const profileJoinedMeta = document.getElementById("profileJoinedMeta");
const profileLastLoginMeta = document.getElementById("profileLastLoginMeta");
const profilePermissionsList = document.getElementById("profilePermissionsList");
const saveProfileBtn = document.getElementById("saveProfileBtn");
const modalLogoutBtn = document.getElementById("modalLogoutBtn");

const toastContainer = document.getElementById("toastContainer");

// ==================== SHARED UTILITIES ====================
function getProductId(product) {
  return product.id || product._id;
}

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
  if (!dateString) return "Recently added";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "Recently added";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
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

function getSafeImage(url) {
  return url && isValidHttpUrl(url) ? url : FALLBACK_IMAGE;
}

function getStockStatus(quantity) {
  if (quantity <= 0) {
    return { label: "Out of Stock", className: "badge-out-stock" };
  }
  if (quantity <= LOW_STOCK_LIMIT) {
    return { label: "Low Stock", className: "badge-low-stock" };
  }
  return { label: "In Stock", className: "badge-in-stock" };
}

function setStatus(state, text) {
  if (!storeStatusDot || !storeStatusText) return;
  storeStatusDot.className = `status-dot ${state}`;
  storeStatusText.textContent = text;
}

function showToast(message, type = "success") {
  if (!toastContainer) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

async function fetchJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
  } catch {
    throw new Error(
      "Cannot connect to the server. Please try again in a moment."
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
    const err = new Error(
      ((data && data.message) || `Request failed (${response.status}).`) + details
    );
    err.status = response.status;
    err.errors = data && data.errors ? data.errors : [];
    throw err;
  }

  return data;
}

// ==================== CUSTOMER AUTH SESSION HELPERS ====================
function loadStoredToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && parsed.role === "customer" ? parsed : null;
  } catch {
    return null;
  }
}

function saveCustomerSession(token, user) {
  authToken = token || "";
  currentUser = user && user.role === "customer" ? user : null;
  try {
    if (authToken && currentUser) {
      localStorage.setItem(AUTH_TOKEN_KEY, authToken);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(currentUser));
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
  renderAuthUI();
  refreshAuthPageUI();
}

function clearCustomerSession() {
  saveCustomerSession("", null);
}

function getAuthHeaders() {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

function getUserInitial(user) {
  if (!user || !user.name) return "C";
  return user.name.trim().charAt(0).toUpperCase() || "C";
}

function formatPermissionLabel(key) {
  return String(key)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderAuthUI() {
  if (!navAuthGuest || !navAuthUser) return;

  if (currentUser && authToken) {
    navAuthGuest.hidden = true;
    navAuthUser.hidden = false;
    if (navUserAvatar) navUserAvatar.textContent = getUserInitial(currentUser);
    if (navUserName) navUserName.textContent = currentUser.name;
  } else {
    navAuthGuest.hidden = false;
    navAuthUser.hidden = true;
  }
}

async function verifyCustomerSession() {
  if (!authToken) {
    if (currentUser) clearCustomerSession();
    return;
  }

  try {
    const result = await fetchJson(`${AUTH_API_URL}/me`, {
      headers: getAuthHeaders()
    });
    if (result && result.user && result.user.role === "customer") {
      saveCustomerSession(authToken, result.user);
    } else {
      clearCustomerSession();
    }
  } catch (error) {
    // Only clear stored session when server explicitly rejects the token
    if (error.status === 401 || error.status === 403) {
      clearCustomerSession();
    }
  }
}

async function logoutCustomer() {
  const tokenToRevoke = authToken;
  closeProfileModal();

  if (tokenToRevoke) {
    try {
      await fetchJson(`${AUTH_API_URL}/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenToRevoke}` }
      });
    } catch {
      // Clear local session even if token was already expired or server is offline
    }
  }

  clearCustomerSession();
  showToast("You have been logged out.", "warning");
}

function populateProfileModal(user) {
  if (!user || !profileModal) return;
  if (profileNameInput) profileNameInput.value = user.name || "";
  if (profileNameError) profileNameError.textContent = "";
  if (profileEmailInput) profileEmailInput.value = user.email || "";
  if (profileJoinedMeta) profileJoinedMeta.textContent = formatDate(user.createdAt);
  if (profileLastLoginMeta) {
    profileLastLoginMeta.textContent = user.lastLoginAt
      ? formatDate(user.lastLoginAt)
      : "Just now";
  }
  if (profilePermissionsList) {
    const perms = Array.isArray(user.permissions)
      ? user.permissions
      : ["browse_products", "view_product_details", "manage_own_cart", "view_own_profile"];
    profilePermissionsList.innerHTML = perms
      .map((p) => `<span class="permission-tag">${escapeHtml(formatPermissionLabel(p))}</span>`)
      .join("");
  }
}

async function openProfileModal() {
  if (!profileModal || !currentUser || !authToken) return;
  populateProfileModal(currentUser);
  profileModal.hidden = false;
  if (profileNameInput) profileNameInput.focus();

  try {
    const result = await fetchJson(`${CUSTOMER_API_URL}/profile`, {
      headers: getAuthHeaders()
    });
    if (result && result.data) {
      saveCustomerSession(authToken, result.data);
      populateProfileModal(result.data);
    }
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      clearCustomerSession();
      closeProfileModal();
      showToast("Your session expired. Please log in again.", "error");
    }
  }
}

function closeProfileModal() {
  if (!profileModal) return;
  profileModal.hidden = true;
}

function getSafeRedirectUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get("redirect") || "").trim();
  // Only allow safe local customer HTML pages (prevents open redirects)
  const allowedPattern = /^(customer\.html|products\.html|product-details\.html|checkout\.html|my-orders\.html)(\?[A-Za-z0-9=&%_.-]*)?$/;
  return allowedPattern.test(raw) ? raw : "customer.html";
}

function getCurrentRelativePageUrl() {
  const file = window.location.pathname.split("/").pop() || "customer.html";
  return `${file}${window.location.search}`;
}

function buildProductCardHtml(product) {
  const id = getProductId(product);
  const detailsUrl = `product-details.html?id=${encodeURIComponent(id)}`;
  const stock = getStockStatus(product.quantity);
  const isOutOfStock = product.quantity <= 0;
  const inCartQty = getCartItemQty(id);
  const remaining = Math.max(0, product.quantity - inCartQty);
  const addLabel = isOutOfStock
    ? "Out of Stock"
    : remaining === 0
    ? "Max in Cart"
    : "Add to Cart";

  return `
    <article class="product-card">
      <a href="${detailsUrl}" class="card-media" aria-label="View details for ${escapeHtml(product.name)}">
        <img
          src="${escapeHtml(getSafeImage(product.imageUrl))}"
          alt="${escapeHtml(product.name)}"
          loading="lazy"
          onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
        />
        <div class="card-media-badges">
          <span class="badge badge-category">${escapeHtml(product.category)}</span>
          <span class="badge ${stock.className}">${stock.label}</span>
        </div>
      </a>

      <div class="card-body">
        <a href="${detailsUrl}" class="card-title-link">
          <h3 class="card-title" title="${escapeHtml(product.name)}">${escapeHtml(product.name)}</h3>
        </a>
        <p class="card-desc" title="${escapeHtml(product.description)}">${escapeHtml(product.description)}</p>

        <div class="card-price-row">
          <span class="card-price">${formatPrice(product.price)}</span>
          <span class="card-stock">${isOutOfStock ? "0 left" : `${product.quantity} available`}</span>
        </div>

        <div class="card-actions">
          <a href="${detailsUrl}" class="btn btn-outline btn-sm">Details</a>
          <button
            type="button"
            class="btn btn-emerald btn-sm"
            data-action="add"
            data-id="${escapeHtml(id)}"
            ${isOutOfStock || remaining === 0 ? "disabled" : ""}
          >
            ${addLabel}
          </button>
        </div>
      </div>
    </article>
  `;
}

// ==================== SHARED CART ====================
function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Ignore storage errors
  }
}

function getCartItemQty(productId) {
  const item = cart.find((entry) => entry.id === productId);
  return item ? item.quantity : 0;
}

function syncCartWithLoadedProducts() {
  let changed = false;
  cart = cart
    .map((item) => {
      const latest = productsById.get(item.id);
      if (!latest) return item;
      const updated = {
        ...item,
        name: latest.name,
        price: Number(latest.price),
        imageUrl: latest.imageUrl || "",
        stock: Number(latest.quantity)
      };
      if (updated.stock <= 0) {
        changed = true;
        return null;
      }
      if (updated.quantity > updated.stock) {
        updated.quantity = updated.stock;
        changed = true;
      }
      if (
        updated.name !== item.name ||
        updated.price !== item.price ||
        updated.stock !== item.stock
      ) {
        changed = true;
      }
      return updated;
    })
    .filter(Boolean);

  if (changed) saveCart();
  renderCart();
}

function addToCart(productId, qtyToAdd = 1) {
  const product = productsById.get(productId);
  if (!product) return;

  if (product.quantity <= 0) {
    showToast("This product is currently out of stock.", "warning");
    return;
  }

  const existing = cart.find((item) => item.id === productId);
  const currentQty = existing ? existing.quantity : 0;
  const maxAllowed = product.quantity - currentQty;

  if (maxAllowed <= 0) {
    showToast(
      `You already have the maximum available quantity (${product.quantity}) in your cart.`,
      "warning"
    );
    return;
  }

  const addedQty = Math.min(Math.max(1, qtyToAdd), maxAllowed);

  if (existing) {
    existing.quantity += addedQty;
    existing.stock = Number(product.quantity);
    existing.price = Number(product.price);
    existing.name = product.name;
    existing.imageUrl = product.imageUrl || "";
  } else {
    cart.push({
      id: productId,
      name: product.name,
      price: Number(product.price),
      imageUrl: product.imageUrl || "",
      stock: Number(product.quantity),
      quantity: addedQty
    });
  }

  saveCart();
  renderCart();
  refreshCurrentPageAfterCartChange();
  showToast(`Added ${addedQty} × "${product.name}" to your cart.`, "success");
}

function updateCartItemQuantity(productId, delta) {
  const item = cart.find((entry) => entry.id === productId);
  if (!item) return;

  const latest = productsById.get(productId);
  const maxStock = latest ? Number(latest.quantity) : Number(item.stock);
  const nextQty = item.quantity + delta;

  if (nextQty <= 0) {
    cart = cart.filter((entry) => entry.id !== productId);
  } else if (nextQty > maxStock) {
    showToast(`Only ${maxStock} unit(s) available in stock.`, "warning");
    item.quantity = maxStock;
  } else {
    item.quantity = nextQty;
  }

  saveCart();
  renderCart();
  refreshCurrentPageAfterCartChange();
}

function removeFromCart(productId) {
  cart = cart.filter((entry) => entry.id !== productId);
  saveCart();
  renderCart();
  refreshCurrentPageAfterCartChange();
  showToast("Item removed from cart.", "warning");
}

function clearCart(silent = false) {
  cart = [];
  saveCart();
  renderCart();
  refreshCurrentPageAfterCartChange();
  if (!silent) showToast("Cart cleared.", "warning");
}

function renderCart() {
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (cartCountBadge) cartCountBadge.textContent = totalItems;
  if (cartHeaderSubtitle) {
    cartHeaderSubtitle.textContent = `${totalItems} ${totalItems === 1 ? "item" : "items"}`;
  }
  if (cartSubtotal) cartSubtotal.textContent = formatPrice(subtotal);

  if (!cartItemsContainer || !cartFooter || !cartEmptyState) return;

  if (cart.length === 0) {
    cartItemsContainer.hidden = true;
    cartFooter.hidden = true;
    cartEmptyState.hidden = false;
    return;
  }

  cartItemsContainer.hidden = false;
  cartFooter.hidden = false;
  cartEmptyState.hidden = true;

  cartItemsContainer.innerHTML = cart
    .map((item) => {
      const lineTotal = item.price * item.quantity;
      const latest = productsById.get(item.id);
      const maxStock = latest ? Number(latest.quantity) : Number(item.stock);
      const detailsUrl = `product-details.html?id=${encodeURIComponent(item.id)}`;

      return `
        <div class="cart-item">
          <img
            class="cart-item-img"
            src="${escapeHtml(getSafeImage(item.imageUrl))}"
            alt="${escapeHtml(item.name)}"
            onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
          />
          <div class="cart-item-info">
            <a href="${detailsUrl}" class="cart-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</a>
            <div class="cart-item-price">${formatPrice(item.price)} each &middot; <strong>${formatPrice(lineTotal)}</strong></div>
            <div class="cart-item-controls">
              <div class="cart-qty-btns">
                <button type="button" data-cart-action="dec" data-id="${escapeHtml(item.id)}" aria-label="Decrease quantity">&minus;</button>
                <span>${item.quantity}</span>
                <button type="button" data-cart-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Increase quantity" ${item.quantity >= maxStock ? "disabled" : ""}>+</button>
              </div>
              <button type="button" class="cart-remove-btn" data-cart-action="remove" data-id="${escapeHtml(item.id)}">Remove</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function openCart() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = false;
  cartDrawer.classList.add("open");
  cartDrawer.setAttribute("aria-hidden", "false");
  if (closeCartBtn) closeCartBtn.focus();
}

function closeCart() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = true;
  cartDrawer.classList.remove("open");
  cartDrawer.setAttribute("aria-hidden", "true");
}

// ==================== SHARED NAVBAR & GLOBAL EVENTS ====================
function openMobileNav() {
  if (navLinksDrawer) navLinksDrawer.classList.add("open");
  if (navOverlay) navOverlay.classList.add("active");
}

function closeMobileNav() {
  if (navLinksDrawer) navLinksDrawer.classList.remove("open");
  if (navOverlay) navOverlay.classList.remove("active");
}

if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileNav);
if (navCloseBtn) navCloseBtn.addEventListener("click", closeMobileNav);
if (navOverlay) navOverlay.addEventListener("click", closeMobileNav);

if (navSearchForm && navSearchInput) {
  navSearchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = navSearchInput.value.trim();
    if (pageType === "products") return; // Handled live on All Products page
    const target = query ? `products.html?search=${encodeURIComponent(query)}` : "products.html";
    window.location.href = target;
  });
}

if (openCartBtn) openCartBtn.addEventListener("click", openCart);
if (closeCartBtn) closeCartBtn.addEventListener("click", closeCart);
if (cartBackdrop) cartBackdrop.addEventListener("click", closeCart);

if (cartItemsContainer) {
  cartItemsContainer.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-cart-action]");
    if (!button) return;
    const action = button.dataset.cartAction;
    const id = button.dataset.id;

    if (action === "inc") updateCartItemQuantity(id, 1);
    else if (action === "dec") updateCartItemQuantity(id, -1);
    else if (action === "remove") removeFromCart(id);
  });
}

if (clearCartBtn) clearCartBtn.addEventListener("click", () => clearCart(false));

if (checkoutBtn) {
  checkoutBtn.addEventListener("click", () => {
    if (cart.length === 0) return;
    closeCart();
    if (!currentUser || !authToken) {
      window.location.href = "auth.html?mode=login&redirect=checkout.html";
      return;
    }
    window.location.href = "checkout.html";
  });
}

if (openProfileBtn) openProfileBtn.addEventListener("click", openProfileModal);
if (closeProfileBtn) closeProfileBtn.addEventListener("click", closeProfileModal);
if (profileModal) {
  profileModal.addEventListener("click", (event) => {
    if (event.target === profileModal) closeProfileModal();
  });
}
if (logoutBtn) logoutBtn.addEventListener("click", logoutCustomer);
if (modalLogoutBtn) modalLogoutBtn.addEventListener("click", logoutCustomer);

if (profileForm) {
  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!authToken) return;

    const newName = profileNameInput.value.trim();
    if (newName.length < 2) {
      profileNameError.textContent = "Full name must be at least 2 characters.";
      return;
    }
    profileNameError.textContent = "";
    saveProfileBtn.disabled = true;
    saveProfileBtn.textContent = "Saving...";

    try {
      const result = await fetchJson(`${CUSTOMER_API_URL}/profile`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ name: newName })
      });
      if (result && result.data) {
        saveCustomerSession(authToken, result.data);
        populateProfileModal(result.data);
        showToast("Profile updated in MongoDB!", "success");
      }
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        clearCustomerSession();
        closeProfileModal();
      }
      showToast(error.message, "error");
    } finally {
      saveProfileBtn.disabled = false;
      saveProfileBtn.textContent = "Save Name";
    }
  });
}

document.addEventListener("click", (event) => {
  const addBtn = event.target.closest('button[data-action="add"]');
  if (!addBtn) return;
  addToCart(addBtn.dataset.id, 1);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (profileModal && !profileModal.hidden) closeProfileModal();
  if (cartDrawer && cartDrawer.classList.contains("open")) closeCart();
  if (navLinksDrawer && navLinksDrawer.classList.contains("open")) closeMobileNav();
});

// ==================== PAGE 1: CUSTOMER HOME PAGE ====================
function initHomePage() {
  const heroProductCount = document.getElementById("heroProductCount");
  const heroCategoryCount = document.getElementById("heroCategoryCount");
  const heroTotalUnits = document.getElementById("heroTotalUnits");
  const homeCategoryGrid = document.getElementById("homeCategoryGrid");
  const homeErrorBanner = document.getElementById("homeErrorBanner");
  const homeErrorText = document.getElementById("homeErrorText");
  const homeRetryBtn = document.getElementById("homeRetryBtn");
  const homeLoadingIndicator = document.getElementById("homeLoadingIndicator");
  const featuredProductsGrid = document.getElementById("featuredProductsGrid");
  const homeEmptyState = document.getElementById("homeEmptyState");

  let featuredProducts = [];

  function renderCategories(categoryCounts = {}) {
    homeCategoryGrid.innerHTML = CATEGORY_LIST.map((category) => {
      const count = categoryCounts[category] || 0;
      return `
        <a href="products.html?category=${encodeURIComponent(category)}" class="category-card">
          <div class="category-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
              <line x1="7" y1="7" x2="7.01" y2="7" />
            </svg>
          </div>
          <strong>${escapeHtml(category)}</strong>
          <span>${count} ${count === 1 ? "product" : "products"}</span>
        </a>
      `;
    }).join("");
  }

  function renderFeatured() {
    if (featuredProducts.length === 0) {
      featuredProductsGrid.hidden = true;
      homeEmptyState.hidden = false;
      return;
    }

    homeEmptyState.hidden = true;
    featuredProductsGrid.hidden = false;
    featuredProductsGrid.innerHTML = featuredProducts.map(buildProductCardHtml).join("");
  }

  async function loadHomeData() {
    setStatus("loading", "Syncing...");
    homeLoadingIndicator.hidden = false;
    homeErrorBanner.hidden = true;
    featuredProductsGrid.hidden = true;
    homeEmptyState.hidden = true;

    try {
      const result = await fetchJson(API_BASE_URL);
      const list = Array.isArray(result.data) ? result.data : [];
      list.forEach((p) => productsById.set(getProductId(p), p));

      featuredProducts = list.slice(0, FEATURED_LIMIT);
      const stats = result.stats || {
        totalProducts: list.length,
        totalCategories: new Set(list.map((p) => p.category)).size,
        totalUnits: list.reduce((s, p) => s + Number(p.quantity || 0), 0),
        categoryCounts: {}
      };

      heroProductCount.textContent = stats.totalProducts;
      heroCategoryCount.textContent = stats.totalCategories;
      heroTotalUnits.textContent = stats.totalUnits;

      setStatus("online", "Live Store");
      homeLoadingIndicator.hidden = true;

      renderCategories(stats.categoryCounts || {});
      syncCartWithLoadedProducts();
      renderFeatured();
    } catch (error) {
      setStatus("offline", "Offline");
      homeLoadingIndicator.hidden = true;
      homeErrorText.textContent = error.message;
      homeErrorBanner.hidden = false;
      renderCategories({});
      showToast(error.message, "error");
    }
  }

  refreshCurrentPageAfterCartChange = renderFeatured;
  homeRetryBtn.addEventListener("click", loadHomeData);
  renderCategories({});
  loadHomeData();
}

// ==================== PAGE 2: ALL PRODUCTS PAGE ====================
function initProductsPage() {
  const catalogSearchInput = document.getElementById("catalogSearchInput");
  const sortSelect = document.getElementById("sortSelect");
  const inStockOnlyToggle = document.getElementById("inStockOnlyToggle");
  const clearFiltersBtn = document.getElementById("clearFiltersBtn");
  const categoryPills = document.getElementById("categoryPills");
  const resultsCountText = document.getElementById("resultsCountText");
  const productsErrorBanner = document.getElementById("productsErrorBanner");
  const productsErrorText = document.getElementById("productsErrorText");
  const productsRetryBtn = document.getElementById("productsRetryBtn");
  const productsLoadingIndicator = document.getElementById("productsLoadingIndicator");
  const productsGrid = document.getElementById("productsGrid");
  const emptyState = document.getElementById("emptyState");
  const emptyTitle = document.getElementById("emptyTitle");
  const emptyText = document.getElementById("emptyText");
  const emptyResetBtn = document.getElementById("emptyResetBtn");

  let products = [];
  let totalInStore = 0;
  let activeCategory = "all";
  let searchDebounceTimer = null;
  let latestRequestId = 0;

  // Read initial filters from URL (?search=...&category=...)
  const urlParams = new URLSearchParams(window.location.search);
  const initialSearch = (urlParams.get("search") || "").trim();
  const initialCategory = (urlParams.get("category") || "all").trim();

  if (initialSearch) {
    catalogSearchInput.value = initialSearch;
    if (navSearchInput) navSearchInput.value = initialSearch;
  }
  if (initialCategory && initialCategory !== "all") {
    activeCategory = initialCategory;
  }

  function syncUrlWithFilters() {
    const params = new URLSearchParams();
    const query = catalogSearchInput.value.trim();
    if (query) params.set("search", query);
    if (activeCategory && activeCategory !== "all") params.set("category", activeCategory);
    const nextUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;
    window.history.replaceState({}, "", nextUrl);
  }

  function updateCategoryPillsUI() {
    categoryPills.querySelectorAll(".pill").forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.category === activeCategory);
    });
  }

  function getFilteredAndSorted() {
    let list = [...products];
    if (inStockOnlyToggle.checked) {
      list = list.filter((p) => Number(p.quantity) > 0);
    }

    switch (sortSelect.value) {
      case "price-asc":
        return list.sort((a, b) => Number(a.price) - Number(b.price));
      case "price-desc":
        return list.sort((a, b) => Number(b.price) - Number(a.price));
      case "name-asc":
        return list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      default:
        return list;
    }
  }

  function renderProducts() {
    const list = getFilteredAndSorted();
    resultsCountText.textContent = `Showing ${list.length} of ${totalInStore} ${
      totalInStore === 1 ? "product" : "products"
    }`;

    if (list.length === 0) {
      productsGrid.innerHTML = "";
      productsGrid.hidden = true;
      emptyState.hidden = false;

      const hasFilters =
        catalogSearchInput.value.trim() !== "" ||
        activeCategory !== "all" ||
        inStockOnlyToggle.checked;

      if (totalInStore === 0) {
        emptyTitle.textContent = "Store catalog is currently empty";
        emptyText.textContent = "No products have been added by the Admin yet.";
        emptyResetBtn.hidden = true;
      } else if (hasFilters) {
        emptyTitle.textContent = "No matching products found";
        emptyText.textContent = "Try adjusting your search keyword, category, or stock filter.";
        emptyResetBtn.hidden = false;
      }
      return;
    }

    emptyState.hidden = true;
    productsGrid.hidden = false;
    productsGrid.innerHTML = list.map(buildProductCardHtml).join("");
  }

  async function loadProducts() {
    syncUrlWithFilters();

    const params = new URLSearchParams();
    const query = catalogSearchInput.value.trim();
    if (query) params.append("search", query);
    if (activeCategory && activeCategory !== "all") params.append("category", activeCategory);

    const url = params.toString() ? `${API_BASE_URL}?${params.toString()}` : API_BASE_URL;
    const requestId = ++latestRequestId;

    setStatus("loading", "Syncing...");
    productsLoadingIndicator.hidden = false;
    productsErrorBanner.hidden = true;
    productsGrid.hidden = true;
    emptyState.hidden = true;

    try {
      const result = await fetchJson(url);
      if (requestId !== latestRequestId) return;

      products = Array.isArray(result.data) ? result.data : [];
      products.forEach((p) => productsById.set(getProductId(p), p));
      totalInStore = result.stats ? result.stats.totalProducts : products.length;

      setStatus("online", "Live Store");
      productsLoadingIndicator.hidden = true;

      syncCartWithLoadedProducts();
      renderProducts();
    } catch (error) {
      if (requestId !== latestRequestId) return;

      setStatus("offline", "Offline");
      productsLoadingIndicator.hidden = true;
      resultsCountText.textContent = "Unable to load products.";
      productsErrorText.textContent = error.message;
      productsErrorBanner.hidden = false;
      showToast(error.message, "error");
    }
  }

  function scheduleSearch() {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(loadProducts, SEARCH_DEBOUNCE_MS);
  }

  function clearAllFilters() {
    clearTimeout(searchDebounceTimer);
    catalogSearchInput.value = "";
    if (navSearchInput) navSearchInput.value = "";
    activeCategory = "all";
    inStockOnlyToggle.checked = false;
    sortSelect.value = "newest";
    updateCategoryPillsUI();
    loadProducts();
  }

  catalogSearchInput.addEventListener("input", () => {
    if (navSearchInput) navSearchInput.value = catalogSearchInput.value;
    scheduleSearch();
  });

  if (navSearchInput) {
    navSearchInput.addEventListener("input", () => {
      catalogSearchInput.value = navSearchInput.value;
      scheduleSearch();
    });
  }

  sortSelect.addEventListener("change", renderProducts);
  inStockOnlyToggle.addEventListener("change", renderProducts);

  categoryPills.addEventListener("click", (event) => {
    const pill = event.target.closest("button[data-category]");
    if (!pill) return;
    activeCategory = pill.dataset.category;
    updateCategoryPillsUI();
    loadProducts();
  });

  clearFiltersBtn.addEventListener("click", clearAllFilters);
  emptyResetBtn.addEventListener("click", clearAllFilters);
  productsRetryBtn.addEventListener("click", loadProducts);

  refreshCurrentPageAfterCartChange = renderProducts;
  updateCategoryPillsUI();
  loadProducts();
}

// ==================== PAGE 3: PRODUCT DETAILS PAGE ====================
function initDetailsPage() {
  const breadcrumbCategory = document.getElementById("breadcrumbCategory");
  const breadcrumbProductName = document.getElementById("breadcrumbProductName");
  const detailsLoadingIndicator = document.getElementById("detailsLoadingIndicator");
  const detailsErrorState = document.getElementById("detailsErrorState");
  const detailsErrorTitle = document.getElementById("detailsErrorTitle");
  const detailsErrorText = document.getElementById("detailsErrorText");
  const detailsRetryBtn = document.getElementById("detailsRetryBtn");
  const detailsContent = document.getElementById("detailsContent");

  const detailsImage = document.getElementById("detailsImage");
  const detailsCategoryBadge = document.getElementById("detailsCategoryBadge");
  const detailsStockBadge = document.getElementById("detailsStockBadge");
  const detailsTitle = document.getElementById("detailsTitle");
  const detailsPrice = document.getElementById("detailsPrice");
  const detailsDescription = document.getElementById("detailsDescription");
  const detailsStockNote = document.getElementById("detailsStockNote");
  const detailsSkuMeta = document.getElementById("detailsSkuMeta");
  const detailsUpdatedMeta = document.getElementById("detailsUpdatedMeta");

  const detailsQtyMinus = document.getElementById("detailsQtyMinus");
  const detailsQtyInput = document.getElementById("detailsQtyInput");
  const detailsQtyPlus = document.getElementById("detailsQtyPlus");
  const detailsAddToCartBtn = document.getElementById("detailsAddToCartBtn");

  const relatedSection = document.getElementById("relatedSection");
  const relatedProductsGrid = document.getElementById("relatedProductsGrid");

  const urlParams = new URLSearchParams(window.location.search);
  const productId = (urlParams.get("id") || "").trim();

  let currentProduct = null;
  let relatedProducts = [];

  function updateQtyAndStockUI() {
    if (!currentProduct) return;

    const id = getProductId(currentProduct);
    const inCart = getCartItemQty(id);
    const remaining = Math.max(0, Number(currentProduct.quantity) - inCart);

    detailsStockNote.textContent =
      currentProduct.quantity <= 0
        ? "Currently out of stock."
        : inCart > 0
        ? `${currentProduct.quantity} unit(s) available (${inCart} already in your cart).`
        : `${currentProduct.quantity} unit(s) available in stock.`;

    if (remaining <= 0) {
      detailsQtyInput.value = 0;
      detailsQtyInput.disabled = true;
      detailsQtyMinus.disabled = true;
      detailsQtyPlus.disabled = true;
      detailsAddToCartBtn.disabled = true;
      detailsAddToCartBtn.textContent =
        currentProduct.quantity <= 0 ? "Out of Stock" : "Max Quantity in Cart";
      return;
    }

    let val = parseInt(detailsQtyInput.value, 10);
    if (Number.isNaN(val) || val < 1) val = 1;
    if (val > remaining) val = remaining;

    detailsQtyInput.disabled = false;
    detailsQtyInput.value = val;
    detailsQtyInput.max = remaining;
    detailsQtyMinus.disabled = val <= 1;
    detailsQtyPlus.disabled = val >= remaining;
    detailsAddToCartBtn.disabled = false;
    detailsAddToCartBtn.textContent = "Add to Cart";
  }

  function renderRelated() {
    if (relatedProducts.length === 0) {
      relatedSection.hidden = true;
      return;
    }
    relatedSection.hidden = false;
    relatedProductsGrid.innerHTML = relatedProducts.map(buildProductCardHtml).join("");
  }

  function renderDetails(product) {
    const id = getProductId(product);
    const stock = getStockStatus(product.quantity);

    document.title = `${product.name} — ProductHub Store`;
    breadcrumbCategory.textContent = product.category;
    breadcrumbCategory.href = `products.html?category=${encodeURIComponent(product.category)}`;
    breadcrumbProductName.textContent = product.name;

    detailsImage.src = getSafeImage(product.imageUrl);
    detailsImage.alt = product.name;
    detailsImage.onerror = () => {
      detailsImage.onerror = null;
      detailsImage.src = FALLBACK_IMAGE;
    };

    detailsCategoryBadge.textContent = product.category;
    detailsStockBadge.textContent = stock.label;
    detailsStockBadge.className = `badge ${stock.className}`;
    detailsTitle.textContent = product.name;
    detailsPrice.textContent = formatPrice(product.price);
    detailsDescription.textContent = product.description;
    detailsSkuMeta.textContent = id.slice(-8).toUpperCase();
    detailsUpdatedMeta.textContent = formatDate(product.updatedAt || product.createdAt);

    detailsQtyInput.value = 1;
    updateQtyAndStockUI();

    detailsContent.hidden = false;
  }

  async function loadRelatedProducts(category, currentId) {
    try {
      const result = await fetchJson(
        `${API_BASE_URL}?category=${encodeURIComponent(category)}`
      );
      const list = Array.isArray(result.data) ? result.data : [];
      list.forEach((p) => productsById.set(getProductId(p), p));
      relatedProducts = list.filter((p) => getProductId(p) !== currentId).slice(0, 4);
      renderRelated();
    } catch {
      relatedSection.hidden = true;
    }
  }

  async function loadProductDetails() {
    if (!productId) {
      setStatus("offline", "No Product");
      detailsLoadingIndicator.hidden = true;
      detailsContent.hidden = true;
      detailsErrorTitle.textContent = "Product not specified";
      detailsErrorText.textContent = "Please choose a product from our catalog to view its full details.";
      detailsRetryBtn.hidden = true;
      detailsErrorState.hidden = false;
      return;
    }

    setStatus("loading", "Loading...");
    detailsLoadingIndicator.hidden = false;
    detailsContent.hidden = true;
    detailsErrorState.hidden = true;
    relatedSection.hidden = true;

    try {
      const result = await fetchJson(`${API_BASE_URL}/${encodeURIComponent(productId)}`);
      if (!result || !result.data) {
        throw new Error("Product could not be found.");
      }

      currentProduct = result.data;
      productsById.set(getProductId(currentProduct), currentProduct);

      setStatus("online", "Live Store");
      detailsLoadingIndicator.hidden = true;

      syncCartWithLoadedProducts();
      renderDetails(currentProduct);
      loadRelatedProducts(currentProduct.category, getProductId(currentProduct));
    } catch (error) {
      setStatus("offline", "Error");
      detailsLoadingIndicator.hidden = true;
      detailsContent.hidden = true;
      detailsErrorTitle.textContent =
        error.status === 404 || error.status === 400
          ? "Product not found"
          : "Unable to load product";
      detailsErrorText.textContent = error.message;
      detailsRetryBtn.hidden = error.status === 404 || error.status === 400;
      detailsErrorState.hidden = false;
      showToast(error.message, "error");
    }
  }

  detailsQtyMinus.addEventListener("click", () => {
    detailsQtyInput.value = Math.max(1, (parseInt(detailsQtyInput.value, 10) || 1) - 1);
    updateQtyAndStockUI();
  });

  detailsQtyPlus.addEventListener("click", () => {
    detailsQtyInput.value = (parseInt(detailsQtyInput.value, 10) || 1) + 1;
    updateQtyAndStockUI();
  });

  detailsQtyInput.addEventListener("input", updateQtyAndStockUI);

  detailsAddToCartBtn.addEventListener("click", () => {
    if (!currentProduct) return;
    const qty = parseInt(detailsQtyInput.value, 10) || 1;
    addToCart(getProductId(currentProduct), qty);
  });

  detailsRetryBtn.addEventListener("click", loadProductDetails);

  refreshCurrentPageAfterCartChange = () => {
    updateQtyAndStockUI();
    renderRelated();
  };

  loadProductDetails();
}

// ==================== PAGE 4: CUSTOMER LOGIN & SIGNUP PAGE ====================
function initAuthPage() {
  const authHeading = document.getElementById("authHeading");
  const authSubheading = document.getElementById("authSubheading");
  const authLoggedInBox = document.getElementById("authLoggedInBox");
  const loggedInAvatar = document.getElementById("loggedInAvatar");
  const loggedInName = document.getElementById("loggedInName");
  const loggedInEmail = document.getElementById("loggedInEmail");
  const authPageLogoutBtn = document.getElementById("authPageLogoutBtn");
  const authFormsWrapper = document.getElementById("authFormsWrapper");

  const loginTabBtn = document.getElementById("loginTabBtn");
  const signupTabBtn = document.getElementById("signupTabBtn");
  const authAlert = document.getElementById("authAlert");

  const loginForm = document.getElementById("loginForm");
  const loginEmail = document.getElementById("loginEmail");
  const loginPassword = document.getElementById("loginPassword");
  const loginEmailError = document.getElementById("loginEmailError");
  const loginPasswordError = document.getElementById("loginPasswordError");
  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  const switchToSignupBtn = document.getElementById("switchToSignupBtn");

  const signupForm = document.getElementById("signupForm");
  const signupName = document.getElementById("signupName");
  const signupEmail = document.getElementById("signupEmail");
  const signupPassword = document.getElementById("signupPassword");
  const signupConfirmPassword = document.getElementById("signupConfirmPassword");
  const signupNameError = document.getElementById("signupNameError");
  const signupEmailError = document.getElementById("signupEmailError");
  const signupPasswordError = document.getElementById("signupPasswordError");
  const signupConfirmError = document.getElementById("signupConfirmError");
  const signupSubmitBtn = document.getElementById("signupSubmitBtn");
  const switchToLoginBtn = document.getElementById("switchToLoginBtn");

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const redirectTarget = getSafeRedirectUrl();
  const initialMode =
    new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login";

  function showAlert(message, type = "error") {
    authAlert.textContent = message;
    authAlert.className = type === "success" ? "auth-alert success" : "auth-alert";
    authAlert.hidden = false;
  }

  function hideAlert() {
    authAlert.hidden = true;
  }

  function setError(inputEl, errorEl, message) {
    const field = inputEl.closest(".auth-field");
    errorEl.textContent = message;
    if (field) field.classList.toggle("has-error", Boolean(message));
    return !message;
  }

  function setMode(mode) {
    hideAlert();
    const isSignup = mode === "signup";
    loginTabBtn.classList.toggle("active", !isSignup);
    loginTabBtn.setAttribute("aria-selected", String(!isSignup));
    signupTabBtn.classList.toggle("active", isSignup);
    signupTabBtn.setAttribute("aria-selected", String(isSignup));
    loginForm.hidden = isSignup;
    signupForm.hidden = !isSignup;

    authHeading.textContent = isSignup
      ? "Create Customer Account"
      : "Sign in to ProductHub";
    authSubheading.textContent = isSignup
      ? "Join ProductHub Store to save your profile and enjoy a smoother shopping experience."
      : "Access your Customer account, manage your profile, and keep shopping seamlessly.";
  }

  function renderAuthPageState() {
    if (currentUser && authToken) {
      authFormsWrapper.hidden = true;
      authLoggedInBox.hidden = false;
      loggedInAvatar.textContent = getUserInitial(currentUser);
      loggedInName.textContent = currentUser.name;
      loggedInEmail.textContent = currentUser.email;
      authHeading.textContent = "You're Logged In";
      authSubheading.textContent = "Your Customer session is active and verified with MongoDB.";
    } else {
      authLoggedInBox.hidden = true;
      authFormsWrapper.hidden = false;
    }
  }

  // Show/hide password toggles
  document.querySelectorAll(".pw-toggle[data-toggle-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.toggleTarget);
      if (!target) return;
      const isHidden = target.type === "password";
      target.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Hide" : "Show";
      btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    });
  });

  loginTabBtn.addEventListener("click", () => setMode("login"));
  signupTabBtn.addEventListener("click", () => setMode("signup"));
  switchToSignupBtn.addEventListener("click", () => setMode("signup"));
  switchToLoginBtn.addEventListener("click", () => setMode("login"));
  authPageLogoutBtn.addEventListener("click", async () => {
    await logoutCustomer();
    setMode("login");
  });

  // Clear field errors while typing
  loginEmail.addEventListener("input", () => setError(loginEmail, loginEmailError, ""));
  loginPassword.addEventListener("input", () => setError(loginPassword, loginPasswordError, ""));
  signupName.addEventListener("input", () => setError(signupName, signupNameError, ""));
  signupEmail.addEventListener("input", () => setError(signupEmail, signupEmailError, ""));
  signupPassword.addEventListener("input", () => setError(signupPassword, signupPasswordError, ""));
  signupConfirmPassword.addEventListener("input", () =>
    setError(signupConfirmPassword, signupConfirmError, "")
  );

  // LOGIN SUBMIT
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    hideAlert();

    const email = loginEmail.value.trim().toLowerCase();
    const password = loginPassword.value;

    const validEmail = setError(
      loginEmail,
      loginEmailError,
      !email
        ? "Email is required."
        : !EMAIL_REGEX.test(email)
        ? "Please enter a valid email address."
        : ""
    );
    const validPassword = setError(
      loginPassword,
      loginPasswordError,
      !password ? "Password is required." : ""
    );

    if (!validEmail || !validPassword) return;

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = "Logging in...";

    try {
      const result = await fetchJson(`${AUTH_API_URL}/login`, {
        method: "POST",
        body: JSON.stringify({ email, password, portal: "customer" })
      });

      saveCustomerSession(result.token, result.user);
      showAlert("Welcome back! Redirecting to store...", "success");
      showToast(`Welcome back, ${result.user.name}!`, "success");

      setTimeout(() => {
        window.location.href = redirectTarget;
      }, 650);
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = "Login as Customer";
    }
  });

  // SIGNUP SUBMIT
  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    hideAlert();

    const name = signupName.value.trim();
    const email = signupEmail.value.trim().toLowerCase();
    const password = signupPassword.value;
    const confirmPassword = signupConfirmPassword.value;

    const validName = setError(
      signupName,
      signupNameError,
      !name
        ? "Full name is required."
        : name.length < 2
        ? "Full name must be at least 2 characters."
        : ""
    );
    const validEmail = setError(
      signupEmail,
      signupEmailError,
      !email
        ? "Email is required."
        : !EMAIL_REGEX.test(email)
        ? "Please enter a valid email address."
        : ""
    );
    const validPassword = setError(
      signupPassword,
      signupPasswordError,
      !password
        ? "Password is required."
        : password.length < 6
        ? "Password must be at least 6 characters."
        : ""
    );
    const validConfirm = setError(
      signupConfirmPassword,
      signupConfirmError,
      !confirmPassword
        ? "Please confirm your password."
        : password !== confirmPassword
        ? "Passwords do not match."
        : ""
    );

    if (!validName || !validEmail || !validPassword || !validConfirm) return;

    signupSubmitBtn.disabled = true;
    signupSubmitBtn.textContent = "Creating account...";

    try {
      const result = await fetchJson(`${AUTH_API_URL}/signup`, {
        method: "POST",
        body: JSON.stringify({ name, email, password })
      });

      saveCustomerSession(result.token, result.user);
      showAlert("Account created successfully! Redirecting to store...", "success");
      showToast(`Welcome to ProductHub, ${result.user.name}!`, "success");

      setTimeout(() => {
        window.location.href = redirectTarget;
      }, 700);
    } catch (error) {
      showAlert(error.message, "error");
    } finally {
      signupSubmitBtn.disabled = false;
      signupSubmitBtn.textContent = "Create Customer Account";
    }
  });

  refreshAuthPageUI = renderAuthPageState;
  setMode(initialMode);
  renderAuthPageState();
}

// ==================== PAGE 5: CHECKOUT PAGE ====================
function initCheckoutPage() {
  const orderSuccessBox = document.getElementById("orderSuccessBox");
  const successOrderNumber = document.getElementById("successOrderNumber");
  const successOrderTotal = document.getElementById("successOrderTotal");
  const checkoutEmptyState = document.getElementById("checkoutEmptyState");
  const checkoutAuthPrompt = document.getElementById("checkoutAuthPrompt");
  const checkoutGrid = document.getElementById("checkoutGrid");

  const checkoutForm = document.getElementById("checkoutForm");
  const checkoutErrorBanner = document.getElementById("checkoutErrorBanner");
  const shipFullName = document.getElementById("shipFullName");
  const shipFullNameError = document.getElementById("shipFullNameError");
  const shipPhone = document.getElementById("shipPhone");
  const shipPhoneError = document.getElementById("shipPhoneError");
  const shipAddress = document.getElementById("shipAddress");
  const shipAddressError = document.getElementById("shipAddressError");
  const shipCity = document.getElementById("shipCity");
  const shipCityError = document.getElementById("shipCityError");
  const shipNotes = document.getElementById("shipNotes");
  const shipNotesError = document.getElementById("shipNotesError");
  const placeOrderBtn = document.getElementById("placeOrderBtn");

  const checkoutSummaryCount = document.getElementById("checkoutSummaryCount");
  const checkoutItemsList = document.getElementById("checkoutItemsList");
  const checkoutSubtotal = document.getElementById("checkoutSubtotal");
  const checkoutTotal = document.getElementById("checkoutTotal");

  let orderPlaced = false;

  function setFieldErr(input, errEl, msg) {
    errEl.textContent = msg;
    const field = input.closest(".auth-field");
    if (field) field.classList.toggle("has-error", Boolean(msg));
    return !msg;
  }

  function renderCheckoutSummary() {
    if (orderPlaced) return;

    if (cart.length === 0) {
      checkoutEmptyState.hidden = false;
      checkoutAuthPrompt.hidden = true;
      checkoutGrid.hidden = true;
      return;
    }

    if (!currentUser || !authToken) {
      checkoutEmptyState.hidden = true;
      checkoutAuthPrompt.hidden = false;
      checkoutGrid.hidden = true;
      return;
    }

    checkoutEmptyState.hidden = true;
    checkoutAuthPrompt.hidden = true;
    checkoutGrid.hidden = false;

    if (!shipFullName.value.trim() && currentUser.name) {
      shipFullName.value = currentUser.name;
    }

    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

    checkoutSummaryCount.textContent = `${totalItems} ${totalItems === 1 ? "item" : "items"}`;
    checkoutSubtotal.textContent = formatPrice(total);
    checkoutTotal.textContent = formatPrice(total);

    checkoutItemsList.innerHTML = cart
      .map((item) => {
        const lineTotal = item.price * item.quantity;
        const latest = productsById.get(item.id);
        const maxStock = latest ? Number(latest.quantity) : Number(item.stock);

        return `
          <div class="cart-item">
            <img
              class="cart-item-img"
              src="${escapeHtml(getSafeImage(item.imageUrl))}"
              alt="${escapeHtml(item.name)}"
              onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
            />
            <div class="cart-item-info">
              <a href="product-details.html?id=${encodeURIComponent(item.id)}" class="cart-item-name">${escapeHtml(item.name)}</a>
              <div class="cart-item-price">${formatPrice(item.price)} each &middot; <strong>${formatPrice(lineTotal)}</strong></div>
              <div class="cart-item-controls">
                <div class="cart-qty-btns">
                  <button type="button" data-co-action="dec" data-id="${escapeHtml(item.id)}" aria-label="Decrease quantity">&minus;</button>
                  <span>${item.quantity}</span>
                  <button type="button" data-co-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Increase quantity" ${item.quantity >= maxStock ? "disabled" : ""}>+</button>
                </div>
                <button type="button" class="cart-remove-btn" data-co-action="remove" data-id="${escapeHtml(item.id)}">Remove</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function syncLatestCatalogForStock() {
    try {
      setStatus("loading", "Checking stock...");
      const result = await fetchJson(API_BASE_URL);
      const list = Array.isArray(result.data) ? result.data : [];
      list.forEach((p) => productsById.set(getProductId(p), p));
      setStatus("online", "Live Store");
      syncCartWithLoadedProducts();
      renderCheckoutSummary();
    } catch {
      setStatus("offline", "Offline");
    }
  }

  checkoutItemsList.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-co-action]");
    if (!btn) return;
    const action = btn.dataset.coAction;
    const id = btn.dataset.id;
    if (action === "inc") updateCartItemQuantity(id, 1);
    else if (action === "dec") updateCartItemQuantity(id, -1);
    else if (action === "remove") removeFromCart(id);
  });

  [shipFullName, shipPhone, shipAddress, shipCity, shipNotes].forEach((input) => {
    input.addEventListener("input", () => {
      checkoutErrorBanner.hidden = true;
      const errMap = {
        shipFullName: shipFullNameError,
        shipPhone: shipPhoneError,
        shipAddress: shipAddressError,
        shipCity: shipCityError,
        shipNotes: shipNotesError
      };
      setFieldErr(input, errMap[input.id], "");
    });
  });

  checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    checkoutErrorBanner.hidden = true;

    const fullName = shipFullName.value.trim();
    const phone = shipPhone.value.trim();
    const address = shipAddress.value.trim();
    const city = shipCity.value.trim();
    const notes = shipNotes.value.trim();

    const ok1 = setFieldErr(
      shipFullName,
      shipFullNameError,
      fullName.length < 2 ? "Full name must be at least 2 characters." : ""
    );
    const ok2 = setFieldErr(
      shipPhone,
      shipPhoneError,
      phone.length < 7 ? "Please enter a valid phone number." : ""
    );
    const ok3 = setFieldErr(
      shipAddress,
      shipAddressError,
      address.length < 5 ? "Please enter your complete street address." : ""
    );
    const ok4 = setFieldErr(
      shipCity,
      shipCityError,
      city.length < 2 ? "Please enter your city." : ""
    );
    const ok5 = setFieldErr(
      shipNotes,
      shipNotesError,
      notes.length > 400 ? "Order notes cannot exceed 400 characters." : ""
    );

    if (!ok1 || !ok2 || !ok3 || !ok4 || !ok5) return;

    placeOrderBtn.disabled = true;
    placeOrderBtn.textContent = "Placing Order...";

    try {
      const payload = {
        items: cart.map((item) => ({
          productId: item.id,
          quantity: item.quantity
        })),
        shippingAddress: { fullName, phone, address, city, notes }
      };

      const result = await fetchJson(ORDERS_API_URL, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });

      orderPlaced = true;
      clearCart(true);

      checkoutGrid.hidden = true;
      checkoutEmptyState.hidden = true;
      checkoutAuthPrompt.hidden = true;
      successOrderNumber.textContent = result.data.orderNumber;
      successOrderTotal.textContent = formatPrice(result.data.totalPrice);
      orderSuccessBox.hidden = false;

      showToast(`Order ${result.data.orderNumber} placed successfully!`, "success");
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        clearCustomerSession();
        renderCheckoutSummary();
      }
      checkoutErrorBanner.textContent = error.message;
      checkoutErrorBanner.hidden = false;
      showToast(error.message, "error");
    } finally {
      placeOrderBtn.disabled = false;
      placeOrderBtn.textContent = "Place Order";
    }
  });

  refreshCurrentPageAfterCartChange = renderCheckoutSummary;
  refreshAuthPageUI = renderCheckoutSummary;
  renderCheckoutSummary();
  syncLatestCatalogForStock();
}

// ==================== PAGE 6: MY ORDERS PAGE ====================
function initOrdersPage() {
  const ordersAuthPrompt = document.getElementById("ordersAuthPrompt");
  const ordersContent = document.getElementById("ordersContent");
  const myTotalOrdersStat = document.getElementById("myTotalOrdersStat");
  const myPendingOrdersStat = document.getElementById("myPendingOrdersStat");
  const myDeliveredOrdersStat = document.getElementById("myDeliveredOrdersStat");
  const myTotalSpentStat = document.getElementById("myTotalSpentStat");
  const refreshMyOrdersBtn = document.getElementById("refreshMyOrdersBtn");
  const ordersErrorBanner = document.getElementById("ordersErrorBanner");
  const ordersErrorText = document.getElementById("ordersErrorText");
  const ordersRetryBtn = document.getElementById("ordersRetryBtn");
  const ordersLoadingIndicator = document.getElementById("ordersLoadingIndicator");
  const myOrdersList = document.getElementById("myOrdersList");
  const myOrdersEmptyState = document.getElementById("myOrdersEmptyState");

  function statusClass(status) {
    return `status-${String(status || "Pending").toLowerCase()}`;
  }

  function renderOrders(orders, stats) {
    myTotalOrdersStat.textContent = stats.totalOrders || 0;
    myPendingOrdersStat.textContent = stats.pendingCount || 0;
    myDeliveredOrdersStat.textContent = stats.deliveredCount || 0;
    myTotalSpentStat.textContent = formatPrice(stats.totalSpent || 0);

    if (orders.length === 0) {
      myOrdersList.innerHTML = "";
      myOrdersList.hidden = true;
      myOrdersEmptyState.hidden = false;
      return;
    }

    myOrdersEmptyState.hidden = true;
    myOrdersList.hidden = false;

    myOrdersList.innerHTML = orders
      .map((order) => {
        const id = order.id || order._id;
        const canCancel = order.status === "Pending";
        const addr = order.shippingAddress || {};

        const itemsHtml = (order.items || [])
          .map(
            (item) => `
              <div class="order-item-row">
                <img
                  class="order-item-thumb"
                  src="${escapeHtml(getSafeImage(item.imageUrl))}"
                  alt="${escapeHtml(item.name)}"
                  onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
                />
                <div class="order-item-main">
                  <a href="product-details.html?id=${encodeURIComponent(item.product)}">${escapeHtml(item.name)}</a>
                  <small>${item.quantity} &times; ${formatPrice(item.price)}</small>
                </div>
                <div class="order-item-total">${formatPrice(item.lineTotal)}</div>
              </div>
            `
          )
          .join("");

        return `
          <article class="order-card">
            <div class="order-card-head">
              <div class="order-head-left">
                <span class="order-number">${escapeHtml(order.orderNumber)}</span>
                <span class="order-date">${formatDate(order.createdAt)}</span>
              </div>
              <span class="order-status ${statusClass(order.status)}">${escapeHtml(order.status)}</span>
            </div>

            <div class="order-card-body">${itemsHtml}</div>

            <div class="order-card-foot">
              <div class="order-shipping-summary">
                <strong>Deliver to:</strong> ${escapeHtml(addr.fullName || order.customerName)},
                ${escapeHtml(addr.address || "")}, ${escapeHtml(addr.city || "")}
                (${escapeHtml(addr.phone || "")}) &middot; ${escapeHtml(order.paymentMethod || "Cash on Delivery")}
              </div>
              <div class="order-foot-right">
                ${
                  canCancel
                    ? `<button type="button" class="btn btn-outline btn-sm" data-cancel-order="${escapeHtml(id)}">Cancel Order</button>`
                    : ""
                }
                <span class="order-grand-total">Total: ${formatPrice(order.totalPrice)}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function loadMyOrders() {
    if (!currentUser || !authToken) {
      ordersAuthPrompt.hidden = false;
      ordersContent.hidden = true;
      setStatus("offline", "Guest");
      return;
    }

    ordersAuthPrompt.hidden = true;
    ordersContent.hidden = false;
    ordersErrorBanner.hidden = true;
    ordersLoadingIndicator.hidden = false;
    myOrdersList.hidden = true;
    myOrdersEmptyState.hidden = true;
    setStatus("loading", "Loading...");

    try {
      const result = await fetchJson(`${ORDERS_API_URL}/my`, {
        headers: getAuthHeaders()
      });
      setStatus("online", "Live Store");
      ordersLoadingIndicator.hidden = true;
      renderOrders(result.data || [], result.stats || {});
    } catch (error) {
      ordersLoadingIndicator.hidden = true;
      if (error.status === 401 || error.status === 403) {
        clearCustomerSession();
        ordersAuthPrompt.hidden = false;
        ordersContent.hidden = true;
        return;
      }
      setStatus("offline", "Offline");
      ordersErrorText.textContent = error.message;
      ordersErrorBanner.hidden = false;
      showToast(error.message, "error");
    }
  }

  myOrdersList.addEventListener("click", async (event) => {
    const cancelBtn = event.target.closest("button[data-cancel-order]");
    if (!cancelBtn) return;

    const orderId = cancelBtn.dataset.cancelOrder;
    if (!window.confirm("Are you sure you want to cancel this Pending order?")) return;

    cancelBtn.disabled = true;
    cancelBtn.textContent = "Cancelling...";

    try {
      await fetchJson(`${ORDERS_API_URL}/my/${encodeURIComponent(orderId)}/cancel`, {
        method: "PATCH",
        headers: getAuthHeaders()
      });
      showToast("Order cancelled and stock restored.", "warning");
      await loadMyOrders();
    } catch (error) {
      cancelBtn.disabled = false;
      cancelBtn.textContent = "Cancel Order";
      showToast(error.message, "error");
    }
  });

  refreshMyOrdersBtn.addEventListener("click", loadMyOrders);
  ordersRetryBtn.addEventListener("click", loadMyOrders);

  refreshAuthPageUI = () => {
    if (!currentUser || !authToken) {
      ordersAuthPrompt.hidden = false;
      ordersContent.hidden = true;
    }
  };

  loadMyOrders();
}

// ==================== BOOTSTRAP ====================
renderCart();
renderAuthUI();
verifyCustomerSession();

if (pageType === "home") {
  initHomePage();
} else if (pageType === "products") {
  initProductsPage();
} else if (pageType === "details") {
  initDetailsPage();
} else if (pageType === "auth") {
  initAuthPage();
} else if (pageType === "checkout") {
  initCheckoutPage();
} else if (pageType === "orders") {
  initOrdersPage();
}
