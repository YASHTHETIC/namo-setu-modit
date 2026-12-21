from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator

_GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_PAN_RE = re.compile(r"^[A-Z]{5}\d{4}[A-Z]$")

from backend.app.schemas.common import ORMModel


class ModitPage(BaseModel):
    page: int
    page_size: int
    total: int
    pages: int


class ModitListResponse(ModitPage):
    items: list[Any]


# Organization
class OrganizationBase(BaseModel):
    name: str
    legal_name: str | None = None
    organization_type: str
    registration_number: str | None = None
    gst_number: str | None = None
    pan_number: str | None = None
    website_url: str | None = None
    billing_email: str | None = None
    settings_json: str | None = None


class OrganizationCreate(OrganizationBase):
    pass


class OrganizationRead(ORMModel):
    id: str
    owner_user_id: str | None
    name: str
    legal_name: str | None
    organization_type: str
    registration_number: str | None
    gst_number: str | None
    pan_number: str | None
    website_url: str | None
    is_active: bool
    billing_email: str | None
    settings_json: str | None
    created_at: datetime


# Product Catalog
class CategoryBase(BaseModel):
    name: str
    slug: str
    description: str | None = None
    parent_category_id: str | None = None


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    is_active: bool | None = None


class CategoryRead(ORMModel):
    id: str
    name: str
    slug: str
    description: str | None
    parent_category_id: str | None
    is_active: bool
    created_at: datetime
    # Live product count (active, non-deleted products). Defaults to 0 so
    # older callers constructing CategoryRead from ORM rows keep working.
    product_count: int = 0


class SubCategoryBase(BaseModel):
    category_id: str
    name: str
    slug: str
    description: str | None = None


class SubCategoryCreate(SubCategoryBase):
    pass


class SubCategoryUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    is_active: bool | None = None


class SubCategoryRead(ORMModel):
    id: str
    category_id: str
    name: str
    slug: str
    description: str | None
    is_active: bool
    created_at: datetime


class BrandBase(BaseModel):
    name: str
    slug: str
    description: str | None = None


class BrandCreate(BrandBase):
    pass


class BrandRead(ORMModel):
    id: str
    name: str
    slug: str
    description: str | None
    is_active: bool
    created_at: datetime


class UnitBase(BaseModel):
    name: str
    code: str
    symbol: str | None = None


class UnitCreate(UnitBase):
    pass


class UnitRead(ORMModel):
    id: str
    name: str
    code: str
    symbol: str | None
    is_active: bool
    created_at: datetime


class GSTBase(BaseModel):
    code: str
    rate_percent: float
    description: str | None = None


class GSTCreate(GSTBase):
    pass


class GSTRead(ORMModel):
    id: str
    code: str
    rate_percent: float
    description: str | None
    is_active: bool
    created_at: datetime


class ProductBase(BaseModel):
    organization_id: str
    supplier_id: str | None = None
    brand_id: str | None = None
    category_id: str
    sub_category_id: str | None = None
    unit_id: str
    gst_id: str | None = None
    sku: str
    name: str
    slug: str
    description: str | None = None
    specification_json: str | None = None
    mrp: float | None = None
    list_price: float = Field(gt=0)
    approval_status: str = "pending"

    @model_validator(mode="after")
    def _price_sanity(self) -> ProductBase:
        if self.mrp is not None and self.mrp < self.list_price:
            raise ValueError("MRP cannot be below the selling price")
        return self


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    name: str | None = None
    slug: str | None = None
    description: str | None = None
    specification_json: str | None = None
    mrp: float | None = Field(default=None, ge=0)
    list_price: float | None = Field(default=None, gt=0)
    approval_status: str | None = None
    is_active: bool | None = None
    supplier_id: str | None = None

    @model_validator(mode="after")
    def _price_sanity(self) -> ProductUpdate:
        if self.mrp is not None and self.list_price is not None and self.mrp < self.list_price:
            raise ValueError("MRP cannot be below the selling price")
        return self


class ProductRead(ORMModel):
    id: str
    organization_id: str
    supplier_id: str | None
    brand_id: str | None
    category_id: str
    sub_category_id: str | None
    unit_id: str
    gst_id: str | None
    sku: str
    name: str
    slug: str
    description: str | None
    specification_json: str | None
    mrp: float | None
    list_price: float
    approval_status: str
    is_active: bool
    created_at: datetime


class ProductDetailRead(ProductRead):
    brand: BrandRead | None
    category: CategoryRead
    sub_category: SubCategoryRead | None
    unit: UnitRead
    gst: GSTRead | None
    images: list[dict]
    # Sum of quantity_on_hand across inventory rows so the storefront and
    # admin console can show real availability without a second request.
    stock_units: float = 0.0


class ProductImageBase(BaseModel):
    product_id: str
    media_id: str
    caption: str | None = None
    sort_order: int = 0
    is_primary: bool = False


class ProductImageCreate(BaseModel):
    product_id: str | None = None
    media_id: str
    caption: str | None = None
    sort_order: int = 0
    is_primary: bool = False


class ProductImageRead(ORMModel):
    id: str
    product_id: str
    media_id: str
    caption: str | None
    sort_order: int
    is_primary: bool
    created_at: datetime


class ProductSearchResponse(ModitListResponse):
    # Enriched rows (brand/category/unit/gst/images) so the storefront can
    # render directly. See services.modit.search_products.
    items: list[ProductDetailRead]
    filters: dict[str, list[str]]
    did_you_mean: str | None = None


# Supplier
class SupplierBase(BaseModel):
    organization_id: str
    supplier_code: str


class SupplierCreate(SupplierBase):
    pass


class SupplierRead(ORMModel):
    id: str
    organization_id: str
    supplier_code: str
    is_verified: bool
    created_at: datetime


class VendorBase(BaseModel):
    supplier_id: str
    vendor_code: str
    name: str
    contact_phone: str | None = None
    contact_email: str | None = None


class VendorCreate(BaseModel):
    supplier_id: str | None = None
    vendor_code: str
    name: str
    contact_phone: str | None = None
    contact_email: str | None = None


class VendorRead(ORMModel):
    id: str
    supplier_id: str
    vendor_code: str
    name: str
    contact_phone: str | None
    contact_email: str | None
    is_active: bool
    created_at: datetime


class WarehouseBase(BaseModel):
    organization_id: str
    supplier_id: str | None = None
    city_id: str
    warehouse_code: str
    name: str
    address_line1: str
    address_line2: str | None = None
    pincode: str
    latitude: float | None = None
    longitude: float | None = None


class WarehouseCreate(WarehouseBase):
    pass


class WarehouseRead(ORMModel):
    id: str
    organization_id: str
    supplier_id: str | None
    city_id: str
    warehouse_code: str
    name: str
    address_line1: str
    address_line2: str | None
    pincode: str
    latitude: float | None = None
    longitude: float | None = None
    is_active: bool
    created_at: datetime


class NearestWarehouseRead(ORMModel):
    id: str
    name: str
    warehouse_code: str
    pincode: str
    latitude: float | None = None
    longitude: float | None = None
    distance_km: float


# Inventory
class InventoryBase(BaseModel):
    warehouse_id: str
    product_id: str
    quantity_on_hand: int = 0
    reserved_quantity: int = 0
    reorder_level: int = 0
    status: str = "in_stock"


class InventoryCreate(InventoryBase):
    pass


class InventoryUpdate(BaseModel):
    quantity_on_hand: int | None = None
    reserved_quantity: int | None = None
    reorder_level: int | None = None
    status: str | None = None


class InventoryRead(ORMModel):
    id: str
    warehouse_id: str
    product_id: str
    quantity_on_hand: int
    reserved_quantity: int
    reorder_level: int
    status: str
    last_restocked_at: datetime | None
    created_at: datetime


class InventoryAlert(BaseModel):
    product_id: str
    product_name: str
    warehouse_id: str
    warehouse_name: str
    current_stock: int
    reorder_level: int
    alert_type: str


class InventoryAnalytics(BaseModel):
    total_products: int
    low_stock_count: int
    out_of_stock_count: int
    total_value: float
    warehouse_breakdown: list[dict]


# RFQ
class RFQBase(BaseModel):
    organization_id: str
    project_id: str | None = None
    due_date: date | None = None
    notes: str | None = None


class RFQCreate(RFQBase):
    pass


class RFQRead(ORMModel):
    id: str
    organization_id: str
    project_id: str | None
    rfq_number: str
    status: str
    requested_by_user_id: str
    due_date: date | None
    notes: str | None
    created_at: datetime


class RFQItemBase(BaseModel):
    rfq_id: str
    product_id: str
    requested_quantity: float
    unit_price_hint: float | None = None
    notes: str | None = None


class RFQItemCreate(RFQItemBase):
    pass


class RFQItemRead(ORMModel):
    id: str
    rfq_id: str
    product_id: str
    requested_quantity: float
    unit_price_hint: float | None
    notes: str | None
    created_at: datetime
    # Joined from the catalog for the RFQ detail view.
    product_name: str | None = None


class RFQDetailRead(RFQRead):
    items: list[RFQItemRead]
    quotations: list[dict]


class RFQLineIn(BaseModel):
    """One buyer-requested line when creating an RFQ or adding items."""

    product_id: str
    requested_quantity: float = Field(gt=0, le=99999)
    unit_price_hint: float | None = None
    notes: str | None = None


class RFQCreateRequest(BaseModel):
    notes: str | None = None
    due_date: date | None = None
    organization_id: str | None = None
    items: list[RFQLineIn] = Field(default_factory=list, max_length=100)


class RFQQuoteLine(BaseModel):
    product_id: str
    quantity: float = Field(gt=0, le=99999)
    unit_price: float = Field(gt=0, le=99999999)


class RFQQuoteRequest(BaseModel):
    lines: list[RFQQuoteLine] = Field(min_length=1, max_length=100)
    valid_until: date | None = None
    terms_and_conditions: str | None = None


class RFQAwardRequest(BaseModel):
    quotation_id: str


class RFQAwardResponse(BaseModel):
    rfq_id: str
    quotation_id: str
    purchase_order_id: str
    order_number: str
    grand_total: float
    status: str = "awarded"


class SupplierRFQRead(BaseModel):
    id: str
    rfq_number: str
    notes: str | None = None
    due_date: date | None = None
    status: str
    items_count: int = 0
    quotes_count: int = 0
    created_at: datetime | None = None


# Quotation
class QuotationBase(BaseModel):
    rfq_id: str
    supplier_id: str
    valid_until: date | None = None
    terms_and_conditions: str | None = None


class QuotationCreate(QuotationBase):
    pass


class QuotationRead(ORMModel):
    id: str
    rfq_id: str
    supplier_id: str
    quotation_number: str
    status: str
    valid_until: date | None
    subtotal: float
    gst_total: float
    grand_total: float
    terms_and_conditions: str | None
    created_at: datetime


class QuotationItemBase(BaseModel):
    quotation_id: str
    product_id: str
    quantity: float
    unit_price: float
    gst_amount: float
    line_total: float


class QuotationItemCreate(QuotationItemBase):
    pass


class QuotationItemRead(ORMModel):
    id: str
    quotation_id: str
    product_id: str
    quantity: float
    unit_price: float
    gst_amount: float
    line_total: float
    created_at: datetime


class QuotationDetailRead(QuotationRead):
    items: list[QuotationItemRead]


# Orders
class OrderBase(BaseModel):
    organization_id: str
    purchase_order_id: str | None = None
    notes: str | None = None


class OrderCreate(OrderBase):
    pass


class OrderRead(ORMModel):
    id: str
    organization_id: str
    purchase_order_id: str | None
    order_number: str
    status: str
    placed_at: datetime
    notes: str | None
    gstin: str | None = None
    created_at: datetime
    # List-view money/counts. The buyer Orders page reads these straight off
    # the list payload (server totals_json is the source of truth — the
    # Order row itself carries no amount column).
    total: float = 0.0
    items_count: int = 0


class CartItemUpsert(BaseModel):
    product_id: str
    variant_key: str | None = Field(default=None, max_length=100)
    shade: str | None = Field(default=None, max_length=100)
    quantity: float = Field(gt=0, le=99999)


class CartQuantityUpdate(BaseModel):
    quantity: float = Field(gt=0, le=99999)


class CartMergeRequest(BaseModel):
    items: list[CartItemUpsert] = Field(default_factory=list, max_length=100)


class CartItemRead(ORMModel):
    id: str
    user_id: str
    product_id: str
    variant_key: str
    shade: str | None
    quantity: float
    created_at: datetime

    @field_validator("shade", mode="before")
    @classmethod
    def _empty_shade_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str) and not value.strip():
            return None
        return value


class OrderItemBase(BaseModel):
    order_id: str
    purchase_order_id: str | None = None
    product_id: str
    quantity: float
    unit_price: float
    gst_amount: float
    line_total: float


class OrderItemCreate(OrderItemBase):
    pass


class OrderItemRead(ORMModel):
    id: str
    order_id: str
    purchase_order_id: str | None
    product_id: str
    quantity: float
    unit_price: float
    gst_amount: float
    line_total: float
    created_at: datetime
    # Human labels for the order detail/receipt views (joined from products).
    sku: str | None = None
    name: str | None = None
    variant_label: str | None = None
    shade: str | None = None


class OrderDetailRead(OrderRead):
    items: list[OrderItemRead]
    delivery_id: str | None = None
    # Bill breakdown from the stored server totals (same numbers checkout
    # returned at placement). The detail page reads these directly.
    subtotal: float = 0.0
    discount_total: float = 0.0
    shipping_total: float = 0.0
    gst_total: float = 0.0
    grand_total: float = 0.0
    payment_status: str = "pending"
    # Online rails this order was set up on ("razorpay") — lets the buyer
    # retry a failed card/UPI payment straight from the order page.
    paid_via: str | None = None
    payment_method: str | None = None
    # Buyer address snapshot saved at placement (name/phone/line1/city/
    # state/pincode keys) — powers the detail header + invoice.
    address: dict | None = None


class OrderStatusUpdate(BaseModel):
    status: str = Field(min_length=1, max_length=20)


# B2C Checkout (real order placement — server is the source of truth
# for prices, taxes, shipping and coupons; the client never is).
class CheckoutItem(BaseModel):
    sku: str = Field(min_length=1, max_length=100)
    quantity: float = Field(gt=0, le=100000)
    variant_key: str | None = Field(default=None, max_length=100)
    variant_label: str | None = Field(default=None, max_length=100)
    shade: str | None = Field(default=None, max_length=100)


class CheckoutRequest(BaseModel):
    items: list[CheckoutItem] = Field(min_length=1, max_length=100)
    payment_method: str = Field(pattern="^(cod|razorpay|upi|credit)$")
    address_snapshot: dict | None = None
    gstin: str | None = Field(default=None, max_length=20)
    coupon_code: str | None = Field(default=None, max_length=50)
    delivery_slot: str | None = Field(default=None, max_length=50)
    notes: str | None = Field(default=None, max_length=1000)
    client_reference: str | None = Field(default=None, max_length=64)

    @field_validator("gstin")
    @classmethod
    def validate_gstin(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = re.sub(r"\s+", "", v).upper()
        if not cleaned:
            return None
        if not _GSTIN_RE.match(cleaned):
            raise ValueError("Invalid 15-character GSTIN format")
        return cleaned


class CheckoutItemRead(BaseModel):
    product_id: str
    sku: str
    name: str
    quantity: float
    unit_price: float
    gst_amount: float
    line_total: float


class CheckoutResponse(BaseModel):
    id: str
    order_number: str
    purchase_order_id: str
    status: str
    subtotal: float
    discount_total: float
    shipping_total: float
    gst_total: float
    grand_total: float
    payment_id: str
    payment_status: str
    payment_reference: str
    items: list[CheckoutItemRead]


class RazorpayOrderRequest(BaseModel):
    order_id: str


class RazorpayOrderResponse(BaseModel):
    key_id: str
    razorpay_order_id: str
    amount_paise: int
    currency: str = "INR"


class RazorpayVerifyRequest(BaseModel):
    order_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class RazorpayVerifyResponse(BaseModel):
    verified: bool
    payment_status: str


class PurchaseOrderBase(BaseModel):
    organization_id: str
    project_id: str | None = None
    rfq_id: str | None = None
    expected_delivery_date: date | None = None


class PurchaseOrderCreate(PurchaseOrderBase):
    pass


class PurchaseOrderRead(ORMModel):
    id: str
    organization_id: str
    project_id: str | None
    rfq_id: str | None
    order_number: str
    status: str
    order_date: date
    expected_delivery_date: date | None
    total_amount: float
    created_at: datetime


class CartItem(BaseModel):
    product_id: str
    quantity: float
    unit_price: float


class CartCreate(BaseModel):
    items: list[CartItem]
    organization_id: str
    project_id: str | None = None


class CartRead(BaseModel):
    items: list[dict]
    subtotal: float
    gst_total: float
    grand_total: float


# Invoice
class InvoiceBase(BaseModel):
    organization_id: str
    order_id: str | None = None
    due_date: date | None = None


class InvoiceCreate(InvoiceBase):
    pass


class InvoiceRead(ORMModel):
    id: str
    organization_id: str
    order_id: str | None
    invoice_number: str
    status: str
    invoice_date: date
    due_date: date | None
    subtotal: float
    gst_total: float
    grand_total: float
    created_at: datetime


# Projects
class ProjectBase(BaseModel):
    organization_id: str
    project_code: str
    name: str
    start_date: date | None = None
    end_date: date | None = None
    budget_amount: float | None = None
    notes: str | None = None


class ProjectCreate(BaseModel):
    organization_id: str | None = None
    project_code: str | None = None
    name: str
    start_date: date | None = None
    end_date: date | None = None
    budget_amount: float | None = None
    notes: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    status: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    budget_amount: float | None = None
    notes: str | None = None


class ProjectRead(ORMModel):
    id: str
    organization_id: str
    project_code: str
    name: str
    status: str
    start_date: date | None
    end_date: date | None
    budget_amount: float | None
    notes: str | None
    created_at: datetime


class ConstructionSiteBase(BaseModel):
    project_id: str
    city_id: str
    site_code: str
    name: str
    address_line1: str
    address_line2: str | None = None
    pincode: str


class ConstructionSiteCreate(BaseModel):
    project_id: str | None = None
    city_id: str
    site_code: str | None = None
    name: str
    address_line1: str
    address_line2: str | None = None
    pincode: str


class ConstructionSiteRead(ORMModel):
    id: str
    project_id: str
    city_id: str
    site_code: str
    name: str
    address_line1: str
    address_line2: str | None
    pincode: str
    status: str
    created_at: datetime


class MaterialRequestBase(BaseModel):
    project_id: str
    required_by_date: date | None = None
    notes: str | None = None


class MaterialRequestCreate(MaterialRequestBase):
    pass


class MaterialRequestRead(ORMModel):
    id: str
    project_id: str
    requested_by_user_id: str
    request_number: str
    status: str
    required_by_date: date | None
    notes: str | None
    created_at: datetime


class MaterialRequestItemBase(BaseModel):
    material_request_id: str
    product_id: str
    quantity: float
    unit_id: str
    notes: str | None = None


class MaterialRequestItemCreate(MaterialRequestItemBase):
    pass


class MaterialRequestItemRead(ORMModel):
    id: str
    material_request_id: str
    product_id: str
    quantity: float
    unit_id: str
    notes: str | None
    created_at: datetime


class BOQBase(BaseModel):
    project_id: str
    version_number: int
    title: str


class BOQCreate(BOQBase):
    pass


class BOQRead(ORMModel):
    id: str
    project_id: str
    version_number: int
    title: str
    status: str
    created_at: datetime


class BOQItemBase(BaseModel):
    boq_id: str
    product_id: str
    quantity: float
    unit_id: str
    rate: float | None = None


class BOQItemCreate(BOQItemBase):
    pass


class BOQItemRead(ORMModel):
    id: str
    boq_id: str
    product_id: str
    quantity: float
    unit_id: str
    rate: float | None
    created_at: datetime


class ProjectDetailRead(ProjectRead):
    construction_sites: list[ConstructionSiteRead]
    material_requests: list[MaterialRequestRead]
    boq: list[BOQRead]


# Delivery
class DeliveryBase(BaseModel):
    purchase_order_id: str
    driver_id: str | None = None
    vehicle_id: str | None = None
    dest_lat: float | None = None
    dest_lng: float | None = None


class DeliveryCreate(DeliveryBase):
    """Admin/dispatch creation.

    `status="picked_up"` means the goods have left the warehouse *now*
    (stamps dispatched_at) — used by the admin "Dispatch + delivery" button,
    so the buyer's track timeline agrees with the order status.
    `status="pending"` (default) waits for the rider's first GPS ping to
    auto-dispatch.
    """

    status: str = "pending"

    @model_validator(mode="after")
    def _check_status(self):
        if self.status not in {"pending", "picked_up"}:
            raise ValueError("status must be 'pending' or 'picked_up'")
        return self


class DeliveryRead(ORMModel):
    id: str
    purchase_order_id: str
    delivery_number: str
    status: str
    driver_id: str | None
    vehicle_id: str | None
    dispatched_at: datetime | None
    delivered_at: datetime | None
    last_lat: float | None = None
    last_lng: float | None = None
    last_ping_at: datetime | None = None
    dest_lat: float | None = None
    dest_lng: float | None = None
    created_at: datetime


class DeliveryPingCreate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class DeliveryPingRead(ORMModel):
    id: str
    delivery_id: str
    latitude: float
    longitude: float
    recorded_at: datetime
    created_at: datetime


class DeliveryTrackStep(BaseModel):
    key: str
    label: str
    done: bool
    at: datetime | None = None


class DeliveryTrackRead(BaseModel):
    delivery_id: str
    delivery_number: str
    status: str
    last_lat: float | None = None
    last_lng: float | None = None
    last_ping_at: datetime | None = None
    dest_lat: float | None = None
    dest_lng: float | None = None
    distance_km: float | None = None
    eta_minutes: int | None = None
    timeline: list[DeliveryTrackStep]


# Support Chat
class SupportConversationCreate(BaseModel):
    subject: str = Field(min_length=3, max_length=255)
    order_id: str | None = None


class SupportConversationRead(ORMModel):
    id: str
    user_id: str
    order_id: str | None
    subject: str
    status: str
    created_at: datetime


class SupportMessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class SupportMessageRead(ORMModel):
    id: str
    conversation_id: str
    sender: str
    body: str
    created_at: datetime


class SupportConversationDetailRead(SupportConversationRead):
    messages: list[SupportMessageRead] = []


class DriverBase(BaseModel):
    organization_id: str
    full_name: str
    phone_number: str
    license_number: str | None = None


class DriverCreate(DriverBase):
    pass


class DriverRead(ORMModel):
    id: str
    organization_id: str
    full_name: str
    phone_number: str
    license_number: str | None
    is_active: bool
    created_at: datetime


class VehicleBase(BaseModel):
    organization_id: str
    registration_number: str
    vehicle_type: str
    capacity_kg: float | None = None


class VehicleCreate(VehicleBase):
    pass


class VehicleRead(ORMModel):
    id: str
    organization_id: str
    registration_number: str
    vehicle_type: str
    capacity_kg: float | None
    is_active: bool
    created_at: datetime


# Returns
class ReturnBase(BaseModel):
    purchase_order_id: str
    reason: str | None = None


class ReturnCreate(ReturnBase):
    pass


class ReturnRead(ORMModel):
    id: str
    purchase_order_id: str
    return_number: str
    status: str
    requested_at: datetime
    reason: str | None
    approved_at: datetime | None
    created_at: datetime


class ReturnStatusUpdate(BaseModel):
    status: str = Field(min_length=1, max_length=20)


class PlatformCouponRead(ORMModel):
    id: str
    code: str
    description: str | None
    discount_type: str
    discount_value: float
    max_discount: float | None
    min_order: float
    valid_till: date | None
    usage_limit: int | None
    used_count: int
    category: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class CouponOfferRead(BaseModel):
    """Buyer-facing coupon offer (GET /modit/coupons)."""
    code: str
    description: str | None = None
    discount_type: str
    discount_value: float
    max_discount: float | None = None
    min_order: float = 0
    valid_till: str | None = None
    category: str | None = None
    usage_left: int | None = None


class PlatformCouponCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    description: str | None = None
    discount_type: str = Field(pattern="^(flat|percent|ship)$")
    discount_value: float = Field(ge=0, default=0)
    max_discount: float | None = Field(default=None, ge=0)
    min_order: float = Field(ge=0, default=0)
    valid_till: date | None = None
    usage_limit: int | None = Field(default=None, ge=1)
    category: str | None = Field(default=None, max_length=64)
    is_active: bool = True

    @model_validator(mode="after")
    def _code_shape(self) -> PlatformCouponCreate:
        self.code = self.code.strip().upper().replace(" ", "")
        if not self.code:
            raise ValueError("code cannot be empty")
        if self.discount_type != "percent" and self.max_discount is not None:
            self.max_discount = None
        if self.discount_type == "ship":
            self.discount_value = 0.0
        if self.discount_type == "percent" and self.discount_value > 90:
            raise ValueError("percentage discount cannot exceed 90%")
        return self


class PlatformCouponUpdate(BaseModel):
    description: str | None = None
    discount_type: str | None = Field(default=None, pattern="^(flat|percent|ship)$")
    discount_value: float | None = Field(default=None, ge=0)
    max_discount: float | None = Field(default=None, ge=0)
    min_order: float | None = Field(default=None, ge=0)
    valid_till: date | None = None
    usage_limit: int | None = Field(default=None, ge=1)
    category: str | None = Field(default=None, max_length=64)
    is_active: bool | None = None


# AI Features
class AIMaterialRecommendationRequest(BaseModel):
    project_type: str
    budget: float | None = None
    location: str | None = None
    requirements: str


class AIMaterialRecommendationResponse(BaseModel):
    recommendations: list[dict]
    estimated_cost: float
    alternatives: list[dict]
    reasoning: str


class BOQReaderRequest(BaseModel):
    file_url: str
    project_id: str


class BOQReaderResponse(BaseModel):
    items: list[dict]
    total_estimated_cost: float
    confidence_score: float
    extracted_text: str


class AIQuoteComparisonRequest(BaseModel):
    rfq_id: str


class AIQuoteComparisonResponse(BaseModel):
    comparison: list[dict]
    best_value: dict
    recommendations: list[str]
    savings_potential: float


class AIVendorMatchingRequest(BaseModel):
    product_id: str
    quantity: float
    location: str
    required_by: date


class AIVendorMatchingResponse(BaseModel):
    matched_vendors: list[dict]
    ranking_criteria: list[str]
    top_recommendation: dict


class AIPricePredictionRequest(BaseModel):
    product_id: str
    quantity: float
    time_horizon_days: int = 30


class AIPricePredictionResponse(BaseModel):
    predicted_price: float
    confidence: float
    price_trend: str
    factors: list[str]


class AIProcurementAssistantRequest(BaseModel):
    message: str
    context: dict | None = None


class AIProcurementAssistantResponse(BaseModel):
    answer: str
    suggested_actions: list[str]
    relevant_data: list[dict]


class VoiceOrderRequest(BaseModel):
    transcript: str
    organization_id: str


class VoiceOrderResponse(BaseModel):
    order_items: list[dict]
    confidence: float
    confirmation_message: str


class SmartReorderRequest(BaseModel):
    organization_id: str
    warehouse_id: str | None = None


class SmartReorderResponse(BaseModel):
    reorder_suggestions: list[dict]
    total_estimated_cost: float
    urgency_levels: list[str]


class AIDemandForecastingRequest(BaseModel):
    product_id: str
    forecast_days: int = 90


class AIDemandForecastingResponse(BaseModel):
    forecast: list[dict]
    seasonality_factors: list[str]
    confidence_interval: dict


class AIInventoryForecastingRequest(BaseModel):
    warehouse_id: str
    forecast_days: int = 90


class AIInventoryForecastingResponse(BaseModel):
    inventory_projection: list[dict]
    stockout_risks: list[dict]
    optimization_suggestions: list[str]


# Analytics
class ModitAnalyticsSummary(BaseModel):
    total_organizations: int
    total_products: int
    total_suppliers: int
    total_orders: int
    total_revenue: float
    active_projects: int
    pending_rfqs: int
    low_stock_items: int


class RevenueAnalytics(BaseModel):
    period: str
    total_revenue: float
    revenue_by_category: list[dict]
    revenue_by_supplier: list[dict]
    growth_rate: float


class OrderAnalytics(BaseModel):
    total_orders: int
    orders_by_status: dict[str, int]
    average_order_value: float
    top_products: list[dict]


class SupplierAnalytics(BaseModel):
    total_suppliers: int
    active_suppliers: int
    supplier_performance: list[dict]
    top_suppliers: list[dict]


# Notifications
class ModitNotificationRead(ORMModel):
    id: str
    organization_id: str
    user_id: str | None = None
    channel: str
    title: str
    body: str
    status: str
    scheduled_at: datetime | None = None
    created_at: datetime


# Business Credit (Net-30)
class BusinessRegistrationRequest(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    legal_name: str | None = Field(default=None, max_length=200)
    organization_type: str = Field(default="builder", pattern="^(builder|contractor|enterprise|dealer)$")
    billing_email: str | None = Field(default=None, max_length=150)
    gst_number: str
    pan_number: str
    registration_number: str | None = Field(default=None, max_length=120)

    @field_validator("gst_number")
    @classmethod
    def _clean_gst(cls, v: str) -> str:
        s = v.strip().upper()
        if not _GSTIN_RE.match(s):
            raise ValueError("Invalid 15-character GSTIN format")
        return s

    @field_validator("pan_number")
    @classmethod
    def _clean_pan(cls, v: str) -> str:
        s = v.strip().upper()
        if not _PAN_RE.match(s):
            raise ValueError("Invalid 10-character PAN format (e.g. AABCU9603R)")
        return s

    @field_validator("registration_number")
    @classmethod
    def _clean_reg(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        if s.upper().startswith("PERSONAL-"):
            raise ValueError("Invalid registration number")
        return s or None


class BusinessAccountRead(ORMModel):
    id: str
    name: str
    legal_name: str | None = None
    organization_type: str
    billing_email: str | None = None
    registration_number: str | None = None
    gst_number: str | None = None
    pan_number: str | None = None
    is_active: bool
    created_at: datetime


class CreditAccountRead(ORMModel):
    id: str
    organization_id: str
    organization_name: str | None = None
    organization_type: str | None = None
    billing_email: str | None = None
    registration_number: str | None = None
    gst_number: str | None = None
    pan_number: str | None = None
    credit_limit: float
    available_credit: float
    due_days: int
    is_active: bool
    created_at: datetime


class CreditAccountUpsert(BaseModel):
    organization_id: str
    credit_limit: float = Field(ge=0, le=100_000_000)
    available_credit: float | None = Field(default=None, ge=0, le=100_000_000)
    due_days: int = Field(default=30, ge=1, le=365)
    is_active: bool = True


class CreditStatusResponse(BaseModel):
    has_account: bool
    is_active: bool = False
    organization_id: str | None = None
    organization_name: str | None = None
    gst_number: str | None = None
    credit_limit: float = 0.0
    available_credit: float = 0.0
    due_days: int = 30
    accounts: list[CreditAccountRead] = []
