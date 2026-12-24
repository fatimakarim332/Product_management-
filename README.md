# ProductHub — Full-Stack Product Management App

A clean, responsive, beginner-friendly **Full-Stack Product Management Dashboard** built with **HTML, CSS, Vanilla JavaScript (Fetch API), Node.js, Express.js (ES Modules), MongoDB, and Mongoose**.

Manage your product inventory with real-time database persistence, dashboard statistics, search and category filtering, inline form validation, loading states, error handling, and mobile-responsive design.

---

## Features

- **Modern Admin Dashboard UI**: Dark sidebar navigation, sticky navbar, live MongoDB connection badge, and responsive mobile drawer.
- **Live Statistics Cards**: Total Products, Total Units, Inventory Value (`price × quantity`), Low / Out of Stock alerts, and Active Categories.
- **Full CRUD Operations (MongoDB)**:
  - **Create**: Add products with Name, Price, Category, Quantity, Description, and optional Image URL (with live preview and SVG fallback).
  - **Read**: View all products in a clean responsive table with stock status badges (`In Stock`, `Low Stock`, `Out of Stock`).
  - **Update**: Switch the form into Edit Mode and save changes directly to MongoDB.
  - **Delete**: Custom accessible confirmation modal with safe database deletion.
- **Server-Side Search & Filter**: Debounced (`300ms`) search by name, category, or description plus category dropdown and clickable category breakdown cards.
- **Dual Validation**: Client-side inline form validation + server-side Mongoose schema validation.
- **Loading, Success & Error Feedback**: Loading spinner, disabled buttons during requests, Retry error banner, and toast notifications.
- **Clean Error Handling**: Centralized Express middleware handling invalid JSON (`400`), invalid MongoDB ObjectId (`400`), validation errors (`400`), duplicate keys (`409`), and unknown routes (`404`).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | HTML5, CSS3 (Grid, Flexbox, CSS Variables), Vanilla JavaScript (Fetch API) |
| Backend | Node.js, Express.js (`^5.3.0`, ES Modules) |
| Database | MongoDB + Mongoose (`^9.13.6`) |
| Config & Dev | `dotenv`, `cors`, `nodemon` |

---

## Project Folder Structure

```text
anti_gravitypractice/
├── .gitignore
├── README.md
├── frontend/
│   ├── index.html              # Dashboard layout, sidebar, navbar, form, table, modal
│   ├── style.css               # Theme variables, responsive design, spinner & alerts
│   └── script.js               # Fetch API CRUD, validation, debounced search/filter
└── backend/
    ├── .env                    # Local environment variables (ignored by Git)
    ├── .env.example            # Template for environment variables
    ├── .gitignore              # Ignores node_modules/ and .env
    ├── config/
    │   └── db.js               # MongoDB connection helper using Mongoose
    ├── models/
    │   └── Product.js          # Product Schema & Model with validation rules
    ├── middleware/
    │   ├── logger.js           # Request timestamp & route logger
    │   └── errorHandler.js     # 404 Not Found & centralized error handler
    ├── routes/
    │   └── productRoutes.js    # REST API CRUD routes + inventory stats calculation
    ├── seed.js                 # Optional script to insert 5 sample products
    ├── server.js               # Express server entry point (ES Modules)
    ├── package.json            # Dependencies & scripts (start, dev, seed)
    └── package-lock.json
```

---

## Prerequisites

- **Node.js** (v18+ recommended) & **npm**
- **MongoDB** — either:
  - **Local MongoDB** running on `127.0.0.1:27017`, **OR**
  - A free **MongoDB Atlas** cloud cluster connection string

---

## How to Run the Project

### 1. Install Backend Dependencies
```bash
cd backend
npm install
```

### 2. Configure Environment Variables
Open `backend/.env` (or copy `backend/.env.example` to `backend/.env`):

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/producthub
```

> **Using MongoDB Atlas?** Replace `MONGO_URI` with your Atlas connection string:
> `MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/producthub?retryWrites=true&w=majority`

### 3. *(Optional)* Seed Sample Products
If your database is empty and you want 5 sample products to start with:
```bash
npm run seed
```

### 4. Start the Backend Server
```bash
npm run dev
```
*(Use `npm start` for normal run without Nodemon.)*

You should see:
```text
MongoDB Connected: 127.0.0.1/producthub
Server running on http://localhost:5000
```

### 5. Open the Frontend
Open `frontend/index.html` directly in your browser (Chrome/Edge), or serve it using VS Code **Live Server**.

The sidebar badge will show **`Connected (Live)`** in green once the frontend connects to the backend API.

---

## REST API Endpoints

Base URL: `http://localhost:5000`

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Health check & live database connection status |
| `GET` | `/api/products` | Get all products + overall inventory stats (`?search=...&category=...`) |
| `GET` | `/api/products/:id` | Get a single product by MongoDB `_id` |
| `POST` | `/api/products` | Create a new product |
| `PUT` | `/api/products/:id` | Update an existing product (partial or full) |
| `DELETE` | `/api/products/:id` | Delete a product by MongoDB `_id` |

### Sample `POST /api/products` Request Body
```json
{
  "name": "Mechanical Keyboard",
  "price": 89.99,
  "category": "Electronics",
  "quantity": 15,
  "description": "Compact wireless mechanical keyboard with tactile switches and backlight.",
  "imageUrl": "https://example.com/keyboard.jpg"
}
```

### Valid Categories
`Electronics`, `Clothing`, `Home & Kitchen`, `Accessories`, `Books`, `Sports`, `Other`

---

## Testing Checklist

### Verified Automated Checks
- [x] **Syntax checks** (`node --check`) passed on all backend and frontend JS files.
- [x] **DOM ID integrity**: All 59 element IDs referenced in `frontend/script.js` exist in `frontend/index.html`.
- [x] **Schema validation**: Valid product accepted, `id` string returned, `__v` hidden, and all invalid cases rejected (`name`, `price`, `category`, `quantity`, `description`, `imageUrl`).
- [x] **Route guards & error middleware**: Invalid ObjectId (`400`), array body (`400`), empty/unknown-field `PUT` body (`400`), malformed JSON (`400`), and unknown route (`404`) all return proper JSON errors.
- [x] **Responsive CSS**: Breakpoints confirmed at `1180px`, `960px`, and `680px` with mobile sidebar drawer and horizontal table scroll.
- [x] **No leftover `localStorage` calls** in `frontend/script.js` and unused Phase 2 `backend/data/` folder removed.

### Manual End-to-End Tests (Run with MongoDB Active)
- [ ] Start MongoDB & run `npm run dev` — confirm `MongoDB Connected` log.
- [ ] Visit `http://localhost:5000/` — confirm `"database": "connected"`.
- [ ] Open `frontend/index.html` — confirm green `Connected (Live)` badge.
- [ ] Add a product, refresh the page — confirm data persists in MongoDB.
- [ ] Edit the product's price/quantity — confirm stats cards and table update.
- [ ] Test Search & Category filter — confirm matching rows appear and stats stay accurate.
- [ ] Delete the product via modal — confirm it disappears even after refresh.
- [ ] Resize browser to mobile width (`< 680px`) — test hamburger menu & table scroll.

---

## Common Beginner Errors & Solutions

| Error | Cause | Solution |
| :--- | :--- | :--- |
| `MongoDB Connection Error: ECONNREFUSED 127.0.0.1:27017` | Local MongoDB service is stopped or not installed | Start MongoDB service (`net start MongoDB`) or use a MongoDB Atlas URI in `backend/.env` |
| `ERROR: MONGO_URI is missing in backend/.env` | `.env` file missing or wrong folder | Ensure `.env` exists inside `backend/` (not project root) and restart server |
| `ERR_MODULE_NOT_FOUND` | Missing `.js` extension in ES Module import | Always add `.js` to relative imports (e.g., `import connectDB from "./config/db.js"`) |
| `EADDRINUSE: address already in use :::5000` | Another server process is already running on port 5000 | Stop the old terminal (`Ctrl + C`) or change `PORT` in `backend/.env` (and `API_BASE_URL` in `frontend/script.js`) |
| `Cannot connect to backend server (http://localhost:5000)` | Backend server is not running | Run `cd backend && npm run dev` and click **Retry** in the UI |
| `Invalid product ID format` (`400`) | Passed non-ObjectId like `/api/products/123` | Use a valid 24-character MongoDB `_id` returned by `GET /api/products` |
| `Validation failed` (`400`) | Missing required field or invalid value | Check rules: name ≥ 2 chars, price > 0, valid category, integer qty ≥ 0, description ≥ 10 chars |
| `SyntaxError: Unexpected token` (`400`) | Invalid JSON in Postman body | Check double quotes, missing commas, or trailing commas in JSON body |
| Atlas `MongoServerSelectionError` | IP address not whitelisted in Atlas | In MongoDB Atlas → **Network Access**, add your current IP (or `0.0.0.0/0` for dev) |

---

## Future Improvements

- Add user authentication & role-based access (JWT + bcrypt).
- Add image upload support (Cloudinary / Multer) instead of pasting URLs.
- Add pagination, column sorting, and CSV/Excel export for large inventories.
- Add automated integration tests with Jest + Supertest.

---

## License

ISC — Free to use for learning and portfolio projects.
