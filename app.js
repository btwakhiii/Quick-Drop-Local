import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDUXWOIgFzy8PlcTSS6xGK0vzuZ",
  authDomain: "quick-drop-local.firebaseapp.com",
  projectId: "quick-drop-local",
  storageBucket: "quick-drop-local.appspot.com",
  messagingSenderId: "1035987622256",
  appId: "1:1035987622256:web:7cbbfbe2fb96a",
  measurementId: "G-ZD63ENTXLD"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const ADMIN_PIN = "8285";

let products = [];
let cart = {};

window.showTab = (tabId) => {
  document.querySelectorAll(".tab-content").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".tabs button").forEach((btn) => btn.classList.remove("active"));

  const target = document.getElementById(tabId);
  if (target) target.classList.add("active");

  const activeTabBtn = document.querySelector(`.tabs button[onclick="showTab('${tabId}')"]`);
  if (activeTabBtn) activeTabBtn.classList.add("active");
};

function updateCartSummary() {
  let totalItems = 0;
  let totalAmount = 0;

  for (const [id, qty] of Object.entries(cart)) {
    const prod = products.find((p) => p.id === id);
    if (prod && qty > 0) {
      totalItems += qty;
      totalAmount += Number(prod.price || 0) * qty;
    }
  }

  const summary = document.getElementById("cartSummary");
  if (summary) summary.textContent = `${totalItems} items | ₹${totalAmount}`;
}

window.addToCart = (id) => {
  cart[id] = (cart[id] || 0) + 1;
  updateCartSummary();
};

function renderProducts() {
  const list = document.getElementById("productList");
  if (!list) return;

  if (products.length === 0) {
    list.innerHTML = `<p>No products yet. Add products from Admin tab.</p>`;
    updateCartSummary();
    return;
  }

  list.innerHTML = products
    .map(
      (p) => `
      <div class="card">
        <h3>${p.name}</h3>
        <div class="price">₹${p.price}</div>
        <button type="button" onclick="addToCart('${p.id}')">Add to Cart</button>
      </div>
    `
    )
    .join("");

  updateCartSummary();
}

onSnapshot(collection(db, "products"), (snapshot) => {
  products = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderProducts();
});

const orderForm = document.getElementById("orderForm");
if (orderForm) {
  orderForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById("orderMessage");

    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const prod = products.find((p) => p.id === id);
        return {
          id,
          name: prod ? prod.name : "Item",
          price: prod ? Number(prod.price || 0) : 0,
          qty
        };
      });

    if (items.length === 0) {
      if (msgEl) msgEl.textContent = "Please add at least one item to cart first.";
      return;
    }

    const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);

    try {
      const docRef = await addDoc(collection(db, "orders"), {
        name: document.getElementById("custName").value.trim(),
        phone: document.getElementById("custPhone").value.trim(),
        address: document.getElementById("custAddress").value.trim(),
        paymentMethod: document.getElementById("paymentMethod").value,
        items,
        total,
        status: "Placed",
        createdAt: serverTimestamp()
      });

      cart = {};
      updateCartSummary();
      orderForm.reset();
      if (msgEl) msgEl.textContent = `Order placed! ID: ${docRef.id}`;
    } catch (err) {
      if (msgEl) msgEl.textContent = `Error placing order: ${err.message}`;
    }
  });
}

const findOrdersBtn = document.getElementById("findOrdersBtn");
if (findOrdersBtn) {
  findOrdersBtn.addEventListener("click", async () => {
    const phone = document.getElementById("trackPhone").value.trim();
    const resultsEl = document.getElementById("trackResults");
    if (!phone || !resultsEl) return;

    resultsEl.innerHTML = "<p>Searching...</p>";
    const q = query(collection(db, "orders"), where("phone", "==", phone));
    const snap = await getDocs(q);

    if (snap.empty) {
      resultsEl.innerHTML = "<p>No orders found for this phone number.</p>";
      return;
    }

    resultsEl.innerHTML = snap.docs
      .map((d) => {
        const o = d.data();
        const itemsText = (o.items || []).map((i) => `${i.name} x${i.qty}`).join(", ");
        return `
          <div class="order-card">
            <h4>Status: ${o.status || "Placed"}</h4>
            <p><strong>Items:</strong> ${itemsText}</p>
            <p><strong>Total:</strong> ₹${o.total || 0} (${o.paymentMethod || "COD"})</p>
            <p><strong>Address:</strong> ${o.address || ""}</p>
          </div>
        `;
      })
      .join("");
  });
}

const adminLoginBtn = document.getElementById("adminLoginBtn");
if (adminLoginBtn) {
  adminLoginBtn.addEventListener("click", () => {
    const enteredPin = document.getElementById("adminPinInput").value.trim();
    if (enteredPin === ADMIN_PIN) {
      document.getElementById("adminDashboard").style.display = "block";
      listenAdminOrders();
    } else {
      alert("Wrong PIN");
    }
  });
}

const addProductForm = document.getElementById("addProductForm");
if (addProductForm) {
  addProductForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("prodName").value.trim();
    const price = Number(document.getElementById("prodPrice").value);
    if (!name || !price) return;

    await addDoc(collection(db, "products"), {
      name,
      price,
      createdAt: serverTimestamp()
    });

    addProductForm.reset();
    alert("Product added!");
  });
}

let ordersUnsub = null;
function listenAdminOrders() {
  if (ordersUnsub) return;
  ordersUnsub = onSnapshot(collection(db, "orders"), (snapshot) => {
    const container = document.getElementById("adminOrdersList");
    if (!container) return;

    if (snapshot.empty) {
      container.innerHTML = "<p>No live orders yet.</p>";
      return;
    }

    container.innerHTML = snapshot.docs
      .map((d) => {
        const o = d.data();
        const itemsText = (o.items || []).map((i) => `${i.name} x${i.qty}`).join(", ");
        return `
          <div class="order-card">
            <h4>${o.name || "Customer"} (${o.phone || ""})</h4>
            <p><strong>Items:</strong> ${itemsText}</p>
            <p><strong>Total:</strong> ₹${o.total || 0} | <strong>Status:</strong> ${o.status || "Placed"}</p>
            <p><strong>Address:</strong> ${o.address || ""}</p>
            <select onchange="updateOrderStatus('${d.id}', this.value)">
              <option value="Placed" ${o.status === "Placed" ? "selected" : ""}>Placed</option>
              <option value="Preparing" ${o.status === "Preparing" ? "selected" : ""}>Preparing</option>
              <option value="Out for Delivery" ${o.status === "Out for Delivery" ? "selected" : ""}>Out for Delivery</option>
              <option value="Delivered" ${o.status === "Delivered" ? "selected" : ""}>Delivered</option>
            </select>
          </div>
        `;
      })
      .join("");
  });
}

window.updateOrderStatus = async (orderId, status) => {
  await updateDoc(doc(db, "orders", orderId), { status });
};
