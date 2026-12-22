import type { ApiClient } from "./index";

// ── Layout (Server-Driven UI) ───────────────────────────────────────

export interface LayoutResponse {
  version: string;
  screen: string;
  meta: {
    pincode: string;
    city: string;
    eta: string;
    store_id?: string;
    is_serviceable: boolean;
    user_segment: string;
  };
  sections: Array<{
    type: string;
    id: string;
    data: Record<string, unknown>;
    order: number;
    visible: boolean;
  }>;
}

// Product Catalog
export interface ProductRead {
  id: string;
  organization_id: string;
  supplier_id: string | null;
  brand_id: string | null;
  category_id: string;
  sub_category_id: string | null;
  unit_id: string;
  gst_id: string | null;
  sku: string;
  name: string;
  slug: string;
  description: string | null;
  specification_json: string | null;
  mrp: number | null;
  list_price: number;
  approval_status: string;
  is_active: boolean;
  created_at: string;
}

export interface ProductDetailRead extends ProductRead {
  brand: { id: string; name: string; slug: string } | null;
  category: { id: string; name: string; slug: string };
  sub_category: { id: string; name: string; slug: string } | null;
  unit: { id: string; name: string; code: string; symbol: string | null };
  gst: { id: string; code: string; rate_percent: number } | null;
  images: Array<{ id: string; media_id: string; caption: string | null; sort_order: number; is_primary: boolean }>;
}

export interface ProductSearchResponse {
  items: ProductDetailRead[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
  filters: Record<string, string[]>;
  did_you_mean?: string | null;
}

export interface CategoryRead {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parent_category_id: string | null;
  is_active: boolean;
  created_at: string;
  product_count: number;
}

export interface SubCategoryRead {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BrandRead {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface UnitRead {
  id: string;
  name: string;
  code: string;
  symbol: string | null;
  is_active: boolean;
  created_at: string;
}

// Supplier
export interface SupplierRead {
  id: string;
  organization_id: string;
  supplier_code: string;
  is_verified: boolean;
  created_at: string;
}

export interface VendorRead {
  id: string;
  supplier_id: string;
  vendor_code: string;
  name: string;
  contact_phone: string | null;
  contact_email: string | null;
  is_active: boolean;
  created_at: string;
}

export interface WarehouseRead {
  id: string;
  organization_id: string;
  supplier_id: string | null;
  city_id: string;
  warehouse_code: string;
  name: string;
  address_line1: string;
  address_line2: string | null;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
  created_at: string;
}

export interface NearestWarehouseRead {
  id: string;
  name: string;
  warehouse_code: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  distance_km: number;
}

// RFQ
export interface RFQRead {
  id: string;
  organization_id: string;
  project_id: string | null;
  rfq_number: string;
  status: string;
  requested_by_user_id: string;
  due_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface RFQItemRead {
  id: string;
  rfq_id: string;
  product_id: string;
  requested_quantity: number;
  unit_price_hint: number | null;
  notes: string | null;
  created_at: string;
}

export interface RFQDetailRead extends RFQRead {
  items: RFQItemRead[];
  quotations: Array<{
    id: string;
    quotation_number: string;
    supplier_id: string;
    status: string;
    grand_total: number;
    valid_until: string | null;
  }>;
}

export interface QuotationRead {
  id: string;
  rfq_id: string;
  supplier_id: string;
  quotation_number: string;
  status: string;
  valid_until: string | null;
  subtotal: number;
  gst_total: number;
  grand_total: number;
  terms_and_conditions: string | null;
  created_at: string;
}

export interface QuotationDetailRead extends QuotationRead {
  items: Array<{
    id: string;
    quotation_id: string;
    product_id: string;
    quantity: number;
    unit_price: number;
    gst_amount: number;
    line_total: number;
  }>;
}

// Orders
export interface OrderRead {
  id: string;
  organization_id: string;
  purchase_order_id: string | null;
  order_number: string;
  status: string;
  placed_at: string;
  notes: string | null;
  created_at: string;
}

export interface OrderDetailRead extends OrderRead {
  items: Array<{
    id: string;
    order_id: string;
    purchase_order_id: string | null;
    product_id: string;
    quantity: number;
    unit_price: number;
    gst_amount: number;
    line_total: number;
  }>;
}

export interface PurchaseOrderRead {
  id: string;
  organization_id: string;
  project_id: string | null;
  rfq_id: string | null;
  order_number: string;
  status: string;
  order_date: string;
  expected_delivery_date: string | null;
  total_amount: number;
  created_at: string;
}

export interface CartRead {
  items: Array<{
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  gst_total: number;
  grand_total: number;
}

export interface InvoiceRead {
  id: string;
  organization_id: string;
  order_id: string | null;
  invoice_number: string;
  status: string;
  invoice_date: string;
  due_date: string | null;
  subtotal: number;
  gst_total: number;
  grand_total: number;
  created_at: string;
}

export interface ReturnRead {
  id: string;
  purchase_order_id: string;
  return_number: string;
  status: string;
  requested_at: string;
  reason: string | null;
  approved_at: string | null;
  created_at: string;
}

// Inventory
export interface InventoryRead {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity_on_hand: number;
  reserved_quantity: number;
  reorder_level: number;
  status: string;
  last_restocked_at: string | null;
  created_at: string;
}

export interface CartItemRead {
  id: string;
  user_id: string;
  product_id: string;
  variant_key: string;
  shade: string | null;
  quantity: number;
  created_at: string;
}

export interface CartItemUpsert {
  product_id: string;
  variant_key?: string | null;
  shade?: string | null;
  quantity: number;
}

export interface InventoryAlert {
  product_id: string;
  product_name: string;
  warehouse_id: string;
  warehouse_name: string;
  current_stock: number;
  reorder_level: number;
  alert_type: string;
}

export interface CouponOffer {
  code: string;
  description: string | null;
  discount_type: "flat" | "percent" | "ship";
  discount_value: number;
  max_discount: number | null;
  min_order: number;
  valid_till: string | null;
  category: string | null;
  usage_left: number | null;
}

export interface PlatformCouponRead {
  id: string;
  code: string;
  description: string | null;
  discount_type: "flat" | "percent" | "ship";
  discount_value: number;
  max_discount: number | null;
  min_order: number;
  valid_till: string | null;
  usage_limit: number | null;
  used_count: number;
  category: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryAnalytics {
  total_products: number;
  low_stock_count: number;
  out_of_stock_count: number;
  total_value: number;
  warehouse_breakdown: Array<{
    warehouse_id: string;
    warehouse_name: string;
    product_count: number;
    total_stock: number;
  }>;
}

// Delivery
export interface DeliveryRead {
  id: string;
  purchase_order_id: string;
  delivery_number: string;
  status: string;
  driver_id: string | null;
  vehicle_id: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_ping_at: string | null;
  dest_lat: number | null;
  dest_lng: number | null;
  created_at: string;
}

export interface DeliveryTrackStep {
  key: string;
  label: string;
  done: boolean;
  at: string | null;
}

export interface DeliveryTrackRead {
  delivery_id: string;
  delivery_number: string;
  status: string;
  last_lat: number | null;
  last_lng: number | null;
  last_ping_at: string | null;
  dest_lat: number | null;
  dest_lng: number | null;
  distance_km: number | null;
  eta_minutes: number | null;
  timeline: DeliveryTrackStep[];
}

// Support Chat
export interface SupportConversationRead {
  id: string;
  user_id: string;
  order_id: string | null;
  subject: string;
  status: string;
  created_at: string;
}

export interface SupportMessageRead {
  id: string;
  conversation_id: string;
  sender: string;
  body: string;
  created_at: string;
}

export interface SupportConversationDetailRead extends SupportConversationRead {
  messages: SupportMessageRead[];
}

export interface DriverRead {
  id: string;
  organization_id: string;
  full_name: string;
  phone_number: string;
  license_number: string | null;
  is_active: boolean;
  created_at: string;
}

export interface VehicleRead {
  id: string;
  organization_id: string;
  registration_number: string;
  vehicle_type: string;
  capacity_kg: number | null;
  is_active: boolean;
  created_at: string;
}

// Projects
export interface ProjectRead {
  id: string;
  organization_id: string;
  project_code: string;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  budget_amount: number | null;
  notes: string | null;
  created_at: string;
}

export interface ProjectDetailRead extends ProjectRead {
  construction_sites: Array<{
    id: string;
    project_id: string;
    city_id: string;
    site_code: string;
    name: string;
    address_line1: string;
    address_line2: string | null;
    pincode: string;
    status: string;
  }>;
  material_requests: Array<{
    id: string;
    project_id: string;
    requested_by_user_id: string;
    request_number: string;
    status: string;
    required_by_date: string | null;
    notes: string | null;
  }>;
  boq: Array<{
    id: string;
    project_id: string;
    version_number: number;
    title: string;
    status: string;
  }>;
}

export interface ConstructionSiteRead {
  id: string;
  project_id: string;
  city_id: string;
  site_code: string;
  name: string;
  address_line1: string;
  address_line2: string | null;
  pincode: string;
  status: string;
  created_at: string;
}

export interface MaterialRequestRead {
  id: string;
  project_id: string;
  requested_by_user_id: string;
  request_number: string;
  status: string;
  required_by_date: string | null;
  notes: string | null;
  created_at: string;
}

// AI Features
export interface AIMaterialRecommendationResponse {
  recommendations: Array<{
    product_id: string;
    name: string;
    sku: string;
    category_id: string;
    list_price: number;
    unit: string;
    description: string | null;
  }>;
  estimated_cost: number;
  alternatives: Array<Record<string, unknown>>;
  reasoning: string;
}

export interface BOQReaderResponse {
  items: Array<{
    product_name: string;
    quantity: number;
    unit: string;
    estimated_rate: number;
  }>;
  total_estimated_cost: number;
  confidence_score: number;
  extracted_text: string;
}

export interface AIQuoteComparisonResponse {
  comparison: Array<{
    quotation_id: string;
    quotation_number: string;
    supplier_id: string;
    grand_total: number;
    subtotal: number;
    gst_total: number;
    valid_until: string | null;
    delivery_timeline: string;
  }>;
  best_value: Record<string, unknown>;
  recommendations: string[];
  savings_potential: number;
}

export interface AIVendorMatchingResponse {
  matched_vendors: Array<{
    supplier_id: string;
    supplier_code: string;
    is_verified: boolean;
    rating: number;
    delivery_area: string;
    estimated_delivery: string;
  }>;
  ranking_criteria: string[];
  top_recommendation: Record<string, unknown>;
}

export interface AIProcurementAssistantResponse {
  answer: string;
  suggested_actions: string[];
  relevant_data: Array<Record<string, unknown>>;
}

export interface VoiceOrderResponse {
  order_items: Array<{
    product_name: string;
    quantity: number;
    unit: string;
  }>;
  confidence: number;
  confirmation_message: string;
}

export interface SmartReorderResponse {
  reorder_suggestions: Array<{
    product_id: string;
    product_name: string;
    current_stock: number;
    suggested_quantity: number;
    urgency: string;
  }>;
  total_estimated_cost: number;
  urgency_levels: string[];
}

// Analytics
export interface ModitAnalyticsSummary {
  total_organizations: number;
  total_products: number;
  total_suppliers: number;
  total_orders: number;
  total_revenue: number;
  active_projects: number;
  pending_rfqs: number;
  low_stock_items: number;
}

export function createModitApi(client: ApiClient) {
  const base = "/modit";

  return {
    // Product Catalog
    listProducts(params?: { page?: number; page_size?: number; search?: string; category_id?: string; brand_id?: string; category_slug?: string; brand_slug?: string; supplier_id?: string; slim?: boolean }, init?: RequestInit) {
      const query = new URLSearchParams();
      if (params?.page) query.set("page", String(params.page));
      if (params?.page_size) query.set("page_size", String(params.page_size));
      if (params?.slim) query.set("slim", "1");
      if (params?.search) query.set("search", params.search);
      if (params?.category_id) query.set("category_id", params.category_id);
      if (params?.brand_id) query.set("brand_id", params.brand_id);
      if (params?.category_slug) query.set("category_slug", params.category_slug);
      if (params?.brand_slug) query.set("brand_slug", params.brand_slug);
      if (params?.supplier_id) query.set("supplier_id", params.supplier_id);
      const qs = query.toString();
      return client.request<ProductSearchResponse>(`${base}/products${qs ? `?${qs}` : ""}`, init);
    },

    createProduct(payload: Record<string, unknown>) {
      return client.request<ProductRead>(`${base}/products`, { method: "POST", body: JSON.stringify(payload) });
    },

    getProduct(productId: string) {
      return client.request<ProductDetailRead>(`${base}/products/${productId}`);
    },

    updateProduct(productId: string, payload: Record<string, unknown>) {
      return client.request<ProductRead>(`${base}/products/${productId}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    deleteProduct(productId: string) {
      return client.request<{ message: string; data: string }>(`${base}/products/${productId}`, { method: "DELETE" });
    },

    addProductImage(productId: string, payload: Record<string, unknown>) {
      return client.request(`${base}/products/${productId}/images`, { method: "POST", body: JSON.stringify(payload) });
    },

    listCategories() {
      return client.request<CategoryRead[]>(`${base}/categories`);
    },

    createCategory(payload: Record<string, unknown>) {
      return client.request(`${base}/categories`, { method: "POST", body: JSON.stringify(payload) });
    },

    updateCategory(id: string, payload: Record<string, unknown>) {
      return client.request<CategoryRead>(`${base}/categories/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    listSubCategories(categoryId?: string) {
      const qs = categoryId ? `?category_id=${encodeURIComponent(categoryId)}` : "";
      return client.request<SubCategoryRead[]>(`${base}/subcategories${qs}`);
    },

    createSubCategory(payload: Record<string, unknown>) {
      return client.request<SubCategoryRead>(`${base}/subcategories`, { method: "POST", body: JSON.stringify(payload) });
    },

    updateSubCategory(id: string, payload: Record<string, unknown>) {
      return client.request<SubCategoryRead>(`${base}/subcategories/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    listBrands() {
      return client.request<BrandRead[]>(`${base}/brands`);
    },

    listUnits() {
      return client.request<UnitRead[]>(`${base}/units`);
    },

    // Supplier Platform
    listSuppliers() {
      return client.request<SupplierRead[]>(`${base}/suppliers`);
    },

    createSupplier(payload: Record<string, unknown>) {
      return client.request<SupplierRead>(`${base}/suppliers`, { method: "POST", body: JSON.stringify(payload) });
    },

    listSupplierVendors(supplierId: string) {
      return client.request<VendorRead[]>(`${base}/suppliers/${supplierId}/vendors`);
    },

    createVendor(supplierId: string, payload: Record<string, unknown>) {
      return client.request<VendorRead>(`${base}/suppliers/${supplierId}/vendors`, { method: "POST", body: JSON.stringify(payload) });
    },

    listWarehouses(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<WarehouseRead[]>(`${base}/warehouses${qs}`);
    },

    createWarehouse(payload: Record<string, unknown>) {
      return client.request<WarehouseRead>(`${base}/warehouses`, { method: "POST", body: JSON.stringify(payload) });
    },

    seedCatalog() {
      return client.request<{ seeded: boolean; products_created: number; products_updated: number; skipped: number }>(
        `${base}/admin/seed-catalog`,
        { method: "POST" },
      );
    },

    // Supplier surface — own catalog/orders/payouts only (supplier role).
    supplierMe() {
      return client.request<{ id: string; supplier_code: string; organization_id: string | null; is_verified: boolean; product_count: number }>(
        "/supplier/me",
      );
    },

    supplierProducts(params?: { page?: number; page_size?: number }) {
      const query = new URLSearchParams();
      if (params?.page) query.set("page", String(params.page));
      if (params?.page_size) query.set("page_size", String(params.page_size));
      const qs = query.toString();
      return client.request<{ items: Array<{ id: string; sku: string | null; name: string | null; list_price: number; mrp: number | null; is_active: boolean; approval_status: string | null }>; total: number; page: number; page_size: number }>(
        `/supplier/products${qs ? `?${qs}` : ""}`,
      );
    },

    supplierOrders() {
      return client.request<Array<{ id: string; order_number: string | null; status: string | null; placed_at: string | null; lines: Array<{ product_name: string | null; sku: string | null; quantity: number; unit_price: number; line_total: number }>; my_total: number }>>(
        "/supplier/orders",
      );
    },

    supplierSummary() {
      return client.request<{ supplier_code: string; is_verified: boolean; product_count: number; active_product_count: number; order_count: number; revenue: number; payable: number }>(
        "/supplier/summary",
      );
    },

    supplierPayouts() {
      return client.request<Array<{ order_id: string; order_number: string | null; status: string | null; amount: number; state: string; placed_at: string | null }>>(
        "/supplier/payouts",
      );
    },

    supplierRfqs() {
      return client.request<Array<{
        id: string; rfq_number: string; notes: string | null; due_date: string | null;
        status: string; items_count: number; quotes_count: number; created_at: string | null;
      }>>(
        "/supplier/rfqs",
      );
    },

    supplierRfqDetail(rfqId: string) {
      return client.request<RFQDetailRead>(
        `/supplier/rfq/${encodeURIComponent(rfqId)}`,
      );
    },

    quoteRFQ(rfqId: string, payload: {
      lines: Array<{ product_id: string; quantity: number; unit_price: number }>;
      valid_until?: string | null; terms_and_conditions?: string | null;
    }) {
      return client.request<{
        id: string; quotation_number: string; rfq_id: string; subtotal: number;
        gst_total: number; grand_total: number; status: string;
        lines: Array<{ product_id: string; quantity: number; unit_price: number; gst_amount: number; line_total: number }>;
      }>(
        `/supplier/rfq/${rfqId}/quote`,
        { method: "POST", body: JSON.stringify(payload) },
      );
    },

    supplierApply(payload: {
      business_name: string; contact_name: string; email: string; phone: string;
      password: string; gstin: string; pan: string; city: string; pincode: string;
      categories: string[]; brands: string[];
    }) {
      return client.request<{ supplier_id: string; supplier_code: string; status: string }>(
        "/supplier/apply",
        { method: "POST", body: JSON.stringify(payload) },
      );
    },

    listSupplierApplications(status?: string) {
      const qs = status ? `?status=${encodeURIComponent(status)}` : "";
      return client.request<Array<{
        supplier_id: string; supplier_code: string; business_name: string; contact_name: string;
        email: string; phone: string; gstin: string; pan: string; city: string; pincode: string;
        categories: string[]; brands: string[]; status: string;
      }>>(
        `/supplier/applications${qs}`,
      );
    },

    decideSupplierApplication(supplierId: string, action: "approve" | "reject") {
      return client.request<{
        supplier_id: string; supplier_code: string; business_name: string; status: string;
      }>(
        `/supplier/applications/${supplierId}`,
        { method: "PATCH", body: JSON.stringify({ action }) },
      );
    },

    // RFQ / Quotation
    listRFQs(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<RFQRead[]>(`${base}/rfq${qs}`);
    },

    createRFQ(payload: Record<string, unknown>) {
      return client.request<RFQDetailRead>(`${base}/rfq`, { method: "POST", body: JSON.stringify(payload) });
    },

    getRFQ(rfqId: string) {
      return client.request<RFQDetailRead>(`${base}/rfq/${rfqId}`);
    },

    addRFQItems(rfqId: string, lines: Array<{ product_id: string; requested_quantity: number; unit_price_hint?: number | null; notes?: string | null }>) {
      return client.request<RFQDetailRead>(`${base}/rfq/${rfqId}/items`, { method: "POST", body: JSON.stringify(lines) });
    },

    awardRFQ(rfqId: string, quotationId: string) {
      return client.request<{ rfq_id: string; quotation_id: string; purchase_order_id: string; order_number: string; grand_total: number; status: string }>(
        `${base}/rfq/${rfqId}/award`, { method: "POST", body: JSON.stringify({ quotation_id: quotationId }) });
    },

    listRFQQuotations(rfqId: string) {
      return client.request<QuotationRead[]>(`${base}/rfq/${rfqId}/quotations`);
    },

    createQuotation(payload: Record<string, unknown>) {
      return client.request<QuotationDetailRead>(`${base}/quotations`, { method: "POST", body: JSON.stringify(payload) });
    },

    getQuotation(quotationId: string) {
      return client.request<QuotationDetailRead>(`${base}/quotations/${quotationId}`);
    },

    // Orders
    createCart(payload: Record<string, unknown>) {
      return client.request<CartRead>(`${base}/cart`, { method: "POST", body: JSON.stringify(payload) });
    },

    listOrders(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<OrderRead[]>(`${base}/orders${qs}`);
    },

    createOrder(payload: Record<string, unknown>) {
      return client.request<OrderDetailRead>(`${base}/orders`, { method: "POST", body: JSON.stringify(payload) });
    },

    getOrder(orderId: string) {
      return client.request<OrderDetailRead>(`${base}/orders/${orderId}`);
    },

    listPurchaseOrders(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<PurchaseOrderRead[]>(`${base}/purchase-orders${qs}`);
    },

    createPurchaseOrder(payload: Record<string, unknown>) {
      return client.request<PurchaseOrderRead>(`${base}/purchase-orders`, { method: "POST", body: JSON.stringify(payload) });
    },

    listInvoices(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<InvoiceRead[]>(`${base}/invoices${qs}`);
    },

    createInvoice(payload: Record<string, unknown>) {
      return client.request<InvoiceRead>(`${base}/invoices`, { method: "POST", body: JSON.stringify(payload) });
    },

    createReturn(payload: Record<string, unknown>) {
      return client.request<ReturnRead>(`${base}/returns`, { method: "POST", body: JSON.stringify(payload) });
    },

    // Inventory
    listInventory(warehouseId?: string, productId?: string) {
      const qs = new URLSearchParams();
      if (warehouseId) qs.set("warehouse_id", warehouseId);
      if (productId) qs.set("product_id", productId);
      const q = qs.toString();
      return client.request<InventoryRead[]>(`${base}/inventory${q ? `?${q}` : ""}`);
    },

    // Coupons shown to buyers; checkout validates against the same data.
    listCoupons(init?: RequestInit) {
      return client.request<CouponOffer[]>(`${base}/coupons`, init);
    },

    // Server-managed coupons (checkout validation truth). These live on the
    // v1 ROOT (/api/v1/admin/coupons — admin_extended router), not under the
    // /modit prefix, so the path is absolute from the API base.
    listAdminCoupons(init?: RequestInit) {
      return client.request<PlatformCouponRead[]>(`/admin/coupons`, init);
    },

    createAdminCoupon(payload: Record<string, unknown>) {
      return client.request<PlatformCouponRead>(`/admin/coupons`, { method: "POST", body: JSON.stringify(payload) });
    },

    updateAdminCoupon(couponId: string, payload: Record<string, unknown>) {
      return client.request<PlatformCouponRead>(`/admin/coupons/${couponId}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    deleteAdminCoupon(couponId: string) {
      return client.request<PlatformCouponRead>(`/admin/coupons/${couponId}`, { method: "DELETE" });
    },

    createInventory(payload: Record<string, unknown>) {
      return client.request<InventoryRead>(`${base}/inventory`, { method: "POST", body: JSON.stringify(payload) });
    },

    updateInventory(inventoryId: string, payload: Record<string, unknown>) {
      return client.request<InventoryRead>(`${base}/inventory/${inventoryId}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    getInventoryAlerts(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<InventoryAlert[]>(`${base}/inventory/alerts${qs}`);
    },

    getInventoryAnalytics(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<InventoryAnalytics>(`${base}/inventory/analytics${qs}`);
    },

    // Buyer server cart (cross-device; guests keep the local cart)
    listCartItems() {
      return client.request<CartItemRead[]>(`${base}/cart/items`);
    },

    addCartItem(payload: CartItemUpsert) {
      return client.request<CartItemRead>(`${base}/cart/items`, { method: "POST", body: JSON.stringify(payload) });
    },

    updateCartItem(itemId: string, quantity: number) {
      return client.request<CartItemRead>(`${base}/cart/items/${itemId}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
    },

    deleteCartItem(itemId: string) {
      return client.request<{ message: string; data: string }>(`${base}/cart/items/${itemId}`, { method: "DELETE" });
    },

    clearServerCart() {
      return client.request<{ message: string; data: string }>(`${base}/cart`, { method: "DELETE" });
    },

    mergeServerCart(items: CartItemUpsert[]) {
      return client.request<CartItemRead[]>(`${base}/cart/merge`, { method: "POST", body: JSON.stringify({ items }) });
    },

    // Delivery
    listDeliveries(purchaseOrderId?: string) {
      const qs = purchaseOrderId ? `?purchase_order_id=${encodeURIComponent(purchaseOrderId)}` : "";
      return client.request<DeliveryRead[]>(`${base}/deliveries${qs}`);
    },

    createDelivery(payload: Record<string, unknown>) {
      return client.request<DeliveryRead>(`${base}/deliveries`, { method: "POST", body: JSON.stringify(payload) });
    },

    getDeliveryTrack(deliveryId: string) {
      return client.request<DeliveryTrackRead>(`${base}/deliveries/${deliveryId}/track`);
    },

    getOrderDelivery(orderId: string) {
      return client.request<DeliveryRead>(`${base}/orders/${orderId}/delivery`);
    },

    updateOrderStatus(orderId: string, status: string) {
      return client.request<OrderRead>(`${base}/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    },

    listReturns() {
      return client.request<ReturnRead[]>(`${base}/returns`);
    },

    updateReturnStatus(returnId: string, status: string) {
      return client.request<ReturnRead>(`${base}/returns/${returnId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
    },

    getNearestWarehouse(lat: number, lng: number, organizationId?: string) {
      const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
      if (organizationId) qs.set("organization_id", organizationId);
      return client.request<NearestWarehouseRead>(`${base}/warehouses/nearest?${qs.toString()}`);
    },

    listSupportConversations() {
      return client.request<SupportConversationRead[]>(`${base}/support/conversations`);
    },

    createSupportConversation(payload: { subject: string; order_id?: string }) {
      return client.request<SupportConversationRead>(`${base}/support/conversations`, { method: "POST", body: JSON.stringify(payload) });
    },

    getSupportConversation(conversationId: string) {
      return client.request<SupportConversationDetailRead>(`${base}/support/conversations/${conversationId}`);
    },

    postSupportMessage(conversationId: string, body: string) {
      return client.request<SupportMessageRead>(`${base}/support/conversations/${conversationId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
    },

    listDrivers(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<DriverRead[]>(`${base}/drivers${qs}`);
    },

    createDriver(payload: Record<string, unknown>) {
      return client.request<DriverRead>(`${base}/drivers`, { method: "POST", body: JSON.stringify(payload) });
    },

    listVehicles(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<VehicleRead[]>(`${base}/vehicles${qs}`);
    },

    createVehicle(payload: Record<string, unknown>) {
      return client.request<VehicleRead>(`${base}/vehicles`, { method: "POST", body: JSON.stringify(payload) });
    },

    // Projects
    listProjects(organizationId?: string) {
      const qs = organizationId ? `?organization_id=${encodeURIComponent(organizationId)}` : "";
      return client.request<ProjectRead[]>(`${base}/projects${qs}`);
    },

    createProject(payload: Record<string, unknown>) {
      return client.request<ProjectDetailRead>(`${base}/projects`, { method: "POST", body: JSON.stringify(payload) });
    },

    getProject(projectId: string) {
      return client.request<ProjectDetailRead>(`${base}/projects/${projectId}`);
    },

    updateProject(projectId: string, payload: Record<string, unknown>) {
      return client.request<ProjectRead>(`${base}/projects/${projectId}`, { method: "PATCH", body: JSON.stringify(payload) });
    },

    createConstructionSite(projectId: string, payload: Record<string, unknown>) {
      return client.request<ConstructionSiteRead>(`${base}/projects/${projectId}/sites`, { method: "POST", body: JSON.stringify(payload) });
    },

    listMaterialRequests(projectId: string) {
      return client.request<MaterialRequestRead[]>(`${base}/projects/${projectId}/material-requests`);
    },

    createMaterialRequest(payload: Record<string, unknown>) {
      return client.request<MaterialRequestRead>(`${base}/material-requests`, { method: "POST", body: JSON.stringify(payload) });
    },

    // AI Features
    aiMaterialRecommendation(payload: Record<string, unknown>) {
      return client.request<AIMaterialRecommendationResponse>(`${base}/ai/material-recommendation`, { method: "POST", body: JSON.stringify(payload) });
    },

    aiBOQReader(payload: { file_url: string; project_id: string }) {
      return client.request<BOQReaderResponse>(`${base}/ai/boq-reader`, { method: "POST", body: JSON.stringify(payload) });
    },

    aiQuoteComparison(rfqId: string) {
      return client.request<AIQuoteComparisonResponse>(`${base}/ai/quote-comparison?rfq_id=${encodeURIComponent(rfqId)}`, { method: "POST" });
    },

    aiVendorMatching(payload: Record<string, unknown>) {
      return client.request<AIVendorMatchingResponse>(`${base}/ai/vendor-matching`, { method: "POST", body: JSON.stringify(payload) });
    },

    aiProcurementAssistant(message: string, context?: Record<string, unknown>) {
      return client.request<AIProcurementAssistantResponse>(`${base}/ai/procurement-assistant`, { method: "POST", body: JSON.stringify({ message, context }) });
    },

    aiVoiceOrder(payload: { transcript: string; organization_id: string }) {
      return client.request<VoiceOrderResponse>(`${base}/ai/voice-order`, { method: "POST", body: JSON.stringify(payload) });
    },

    aiSmartReorder(payload: { organization_id: string; warehouse_id?: string }) {
      return client.request<SmartReorderResponse>(`${base}/ai/smart-reorder`, { method: "POST", body: JSON.stringify(payload) });
    },

    // Analytics
    analyticsSummary() {
      return client.request<ModitAnalyticsSummary>(`${base}/analytics/summary`);
    },

    trackEvent(eventName: string, properties?: Record<string, unknown>) {
      return client.request<{ message: string; data: string }>(`${base}/analytics/events?event_name=${encodeURIComponent(eventName)}`, {
        method: "POST",
        body: JSON.stringify({ properties }),
      });
    },

    // Notifications
    listNotifications(organizationId: string) {
      return client.request(`${base}/notifications?organization_id=${encodeURIComponent(organizationId)}`);
    },

    createNotification(organizationId: string, title: string, body: string) {
      return client.request(`${base}/notifications?organization_id=${encodeURIComponent(organizationId)}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, { method: "POST" });
    },

    // Layout (Server-Driven UI)
    getLayout(screen: string, params?: { pincode?: string; segment?: string }) {
      const qs = new URLSearchParams();
      if (params?.pincode) qs.set("pincode", params.pincode);
      if (params?.segment) qs.set("segment", params.segment);
      const query = qs.toString();
      return client.request<LayoutResponse>(`/layout/${screen}${query ? `?${query}` : ""}`);
    },
  };
}

export type ModitApi = ReturnType<typeof createModitApi>;
