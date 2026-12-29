from __future__ import annotations

import json
import pathlib
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.deps import get_current_user, get_optional_user, is_staff, require_permission
from backend.app.core.database import get_db
from backend.app.core.orm_utils import safe_collection_append
from backend.app.core.rbac import PermissionName
from backend.app.models.enums import InventoryStatus, ProductCode, QuotationStatus, RFQStatus
from backend.app.models.modit import (
    BOQ,
    BOQItem,
    Brand,
    Category,
    ConstructionSite,
    CreditAccount,
    Delivery,
    Driver,
    Inventory,
    Invoice,
    MaterialRequest,
    ModitNotification,
    ModitPayment,
    Order,
    OrderItem,
    Organization,
    OrganizationUser,
    Product,
    ProductImage,
    Project,
    PurchaseOrder,
    PlatformCoupon,
    Quotation,
    QuotationItem,
    RFQ,
    RFQItem,
    Return,
    SubCategory,
    Supplier,
    Transaction,
    Unit,
    Vehicle,
    Vendor,
    Warehouse,
)
from backend.app.models.user import User
from backend.app.services.audit_service import create_audit_log
from backend.app.schemas.modit import (
    BOQCreate,
    BOQItemCreate,
    BOQItemRead,
    BOQRead,
    BrandCreate,
    BrandRead,
    BusinessAccountRead,
    BusinessRegistrationRequest,
    CartCreate,
    CartItemRead,
    CartItemUpsert,
    CartMergeRequest,
    CartQuantityUpdate,
    CartRead,
    CategoryCreate,
    CategoryRead,
    CategoryUpdate,
    CheckoutRequest,
    CheckoutResponse,
    ConstructionSiteCreate,
    ConstructionSiteRead,
    CouponOfferRead,
    CreditAccountRead,
    CreditAccountUpsert,
    CreditStatusResponse,
    DeliveryCreate,
    DeliveryPingCreate,
    DeliveryPingRead,
    DeliveryRead,
    DeliveryTrackRead,
    DriverCreate,
    DriverRead,
    InventoryAlert,
    InventoryAnalytics,
    InventoryCreate,
    InventoryRead,
    InventoryUpdate,
    InvoiceCreate,
    InvoiceRead,
    MaterialRequestCreate,
    MaterialRequestRead,
    ModitAnalyticsSummary,
    ModitNotificationRead,
    NearestWarehouseRead,
    OrderCreate,
    OrderDetailRead,
    OrderItemRead,
    OrderRead,
    OrderStatusUpdate,
    ProductCreate,
    ProductDetailRead,
    ProductImageCreate,
    ProductImageRead,
    ProductRead,
    ProductSearchResponse,
    ProductUpdate,
    ProjectCreate,
    ProjectDetailRead,
    ProjectRead,
    ProjectUpdate,
    PurchaseOrderCreate,
    PurchaseOrderRead,
    QuotationCreate,
    QuotationDetailRead,
    QuotationItemRead,
    QuotationRead,
    RFQAwardRequest,
    RFQAwardResponse,
    RFQCreateRequest,
    RFQDetailRead,
    RFQLineIn,
    RFQRead,
    ReturnCreate,
    ReturnRead,
    ReturnStatusUpdate,
    SmartReorderRequest,
    SmartReorderResponse,
    SubCategoryCreate,
    SubCategoryRead,
    SubCategoryUpdate,
    SupportConversationCreate,
    SupportConversationDetailRead,
    SupportConversationRead,
    SupportMessageCreate,
    SupportMessageRead,
    SupplierCreate,
    SupplierRead,
    UnitCreate,
    UnitRead,
    VendorCreate,
    VendorRead,
    VehicleCreate,
    VehicleRead,
    WarehouseCreate,
    WarehouseRead,
)
from backend.app.schemas.platform import StandardResponse
from backend.app.services.geo import find_nearest_warehouse
from backend.app.services.support import (
    create_conversation,
    get_conversation_detail,
    list_conversations,
    post_user_message,
)
from backend.app.services.tracking import get_delivery_track, get_order_delivery, record_delivery_ping
from backend.app.services.modit import (
    analytics_summary,
    create_modit_notification,
    create_project,
    create_rfq,
    get_inventory_alerts,
    get_inventory_analytics,
    get_smart_reorder_suggestions,
    get_product_or_404,
    product_to_detail,
    product_to_read,
    project_to_detail,
    rfq_to_detail,
    search_products,
    suggest_correction,
    track_analytics_event,
)
from backend.app.services.checkout import (
    get_or_create_personal_org,
    place_checkout_order,
)

router = APIRouter(prefix="/modit", tags=["modit"])
admin_read_dependency = Depends(require_permission(PermissionName.CONFIG_READ))
admin_dependency = Depends(require_permission(PermissionName.CONFIG_WRITE))


def _pages(total: int, page_size: int) -> int:
    return (total + page_size - 1) // page_size if total else 0


async def _count(session: AsyncSession, stmt) -> int:
    return int((await session.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one())


# =====================================================
# 1. Product Catalog
# =====================================================

@router.get("/products", response_model=ProductSearchResponse)
async def list_products(
    page: int = Query(1, ge=1),
    # Slim card rows are cheap enough to serve the whole catalog in one
    # request (storefront walks page_size=2000); full-detail rows stay
    # capped at 200 inside the handler below.
    page_size: int = Query(20, ge=1, le=2000),
    search: str | None = None,
    category_id: str | None = None,
    brand_id: str | None = None,
    category_slug: str | None = None,
    brand_slug: str | None = None,
    # Back-compat: older storefront sends the slug in `category`.
    category: str | None = None,
    supplier_id: str | None = None,
    slim: bool = Query(False),
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> ProductSearchResponse:
    """List products with search and filters.

    Accepts category/brand as UUID *or* slug: `category_slug` (preferred),
    `category` (legacy slug alias), or a slug inside `category_id`.
    """
    eff_category_slug = category_slug or category
    if not slim and page_size > 200:
        page_size = 200
    # Staff callers (admin console) also see hidden/deactivated rows.
    allow_inactive = is_staff(user)
    items, total, suggestions = await search_products(
        db, query=search, category_id=category_id, brand_id=brand_id,
        page=page, page_size=page_size,
        category_slug=eff_category_slug, brand_slug=brand_slug,
        include_inactive=allow_inactive, supplier_id=supplier_id, slim=slim,
    )
    did_you_mean: str | None = None
    if total == 0 and search:
        # Typo tolerance: retry once with the closest matching product name.
        corrected = await suggest_correction(
            db, search, category_id=category_id, brand_id=brand_id,
            category_slug=eff_category_slug, brand_slug=brand_slug,
        )
        if corrected:
            did_you_mean = corrected
            items, total, suggestions = await search_products(
                db, query=corrected, category_id=category_id, brand_id=brand_id,
                page=page, page_size=page_size,
                category_slug=eff_category_slug, brand_slug=brand_slug,
                include_inactive=allow_inactive, supplier_id=supplier_id, slim=slim,
            )
    if slim:
        # Card-only rows built directly in the service (see _slim_row_from_orm):
        # same envelope, ~2-4x smaller items so full-catalog screens ship
        # well under the full-detail payload. HTTP-cached briefly so repeat
        # page loads and back/forward navigation skip the catalog download;
        # checkout always re-prices server-side, so a 60s list staleness
        # window cannot change what a buyer is charged.
        return JSONResponse(
            content={
                "items": items,
                "page": page,
                "page_size": page_size,
                "total": total,
                "pages": _pages(total, page_size),
                "filters": {"category": [], "brand": []},
                "did_you_mean": did_you_mean,
            },
            headers={"Cache-Control": "public, max-age=60, stale-while-revalidate=300"},
        )
    return ProductSearchResponse(
        items=items,
        page=page,
        page_size=page_size,
        total=total,
        pages=_pages(total, page_size),
        filters={"category": [], "brand": []},
        did_you_mean=did_you_mean,
    )


@router.post("/products", response_model=ProductRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_product(payload: ProductCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ProductRead:
    """Create a product."""
    product = Product(**payload.model_dump())
    db.add(product)
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.product.create", entity_type="product", entity_id=payload.sku)
    await db.commit()
    await db.refresh(product)
    return await product_to_read(db, product)


@router.get("/products/{product_id}", response_model=ProductDetailRead)
async def get_product(product_id: str, db: AsyncSession = Depends(get_db)) -> ProductDetailRead:
    """Get product details."""
    product = await get_product_or_404(db, product_id)
    return await product_to_detail(db, product)


@router.patch("/products/{product_id}", response_model=ProductRead, dependencies=[admin_dependency])
async def update_product(product_id: str, payload: ProductUpdate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ProductRead:
    """Update product."""
    product = await get_product_or_404(db, product_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("supplier_id") is not None:
        if await db.get(Supplier, data["supplier_id"]) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier not found")
    before = {k: getattr(product, k) for k in data}
    for key, value in data.items():
        setattr(product, key, value)
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.product.update", entity_type="product", entity_id=product.sku, before=before, after=data)
    await db.commit()
    await db.refresh(product)
    return await product_to_read(db, product)


@router.delete("/products/{product_id}", response_model=StandardResponse[str], dependencies=[admin_dependency])
async def delete_product(product_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> StandardResponse[str]:
    """Delete product (soft delete)."""
    product = await get_product_or_404(db, product_id)
    product.is_active = False
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.product.delete", entity_type="product", entity_id=product.sku)
    await db.commit()
    return StandardResponse(message="Product deleted", data=product_id)


@router.post("/products/{product_id}/images", response_model=ProductImageRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def add_product_image(product_id: str, payload: ProductImageCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ProductImageRead:
    """Add product image."""
    await get_product_or_404(db, product_id)
    image = ProductImage(product_id=product_id, **payload.model_dump(exclude={"product_id"}))
    db.add(image)
    await db.commit()
    await db.refresh(image)
    return ProductImageRead.model_validate(image)


# Categories
@router.get("/categories", response_model=list[CategoryRead])
async def list_categories(response: Response, db: AsyncSession = Depends(get_db)) -> list[dict]:
    # Lookup dictionaries are fetched on every page load; HTTP-cache briefly
    # (counts lag ≤60s, names are stable) to cut DB hits and repeat-load time.
    response.headers["Cache-Control"] = "public, max-age=60, stale-while-revalidate=300"
    """List all categories with live product counts."""
    counts = dict(
        (
            await db.execute(
                select(Product.category_id, func.count())
                .where(Product.is_active.is_(True), Product.deleted_at.is_(None))
                .group_by(Product.category_id)
            )
        ).all()
    )
    result = await db.execute(select(Category).where(Category.is_active.is_(True), Category.deleted_at.is_(None)).order_by(Category.name.asc()))
    out: list[dict] = []
    for cat in result.scalars().all():
        payload = CategoryRead.model_validate(cat).model_dump(mode="json")
        payload["product_count"] = int(counts.get(cat.id, 0))
        out.append(payload)
    return out


@router.post("/categories", response_model=CategoryRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_category(payload: CategoryCreate, db: AsyncSession = Depends(get_db)) -> Category:
    """Create a category."""
    category = Category(**payload.model_dump())
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return category


@router.patch("/categories/{category_id}", response_model=CategoryRead, dependencies=[admin_dependency])
async def update_category(category_id: str, payload: CategoryUpdate, db: AsyncSession = Depends(get_db)) -> Category:
    """Rename / describe / activate / deactivate a category. No deletes —
    deactivation hides it everywhere while products keep working."""
    category = await db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(category, field, value)
    await db.commit()
    await db.refresh(category)
    return category


# Subcategories
@router.get("/subcategories", response_model=list[SubCategoryRead])
async def list_subcategories(response: Response, category_id: str | None = None, db: AsyncSession = Depends(get_db)) -> list[SubCategory]:
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
    """List subcategories."""
    stmt = select(SubCategory).where(SubCategory.is_active.is_(True), SubCategory.deleted_at.is_(None))
    if category_id:
        stmt = stmt.where(SubCategory.category_id == category_id)
    result = await db.execute(stmt.order_by(SubCategory.name.asc()))
    return result.scalars().all()


@router.post("/subcategories", response_model=SubCategoryRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_subcategory(payload: SubCategoryCreate, db: AsyncSession = Depends(get_db)) -> SubCategory:
    """Create a subcategory."""
    item = SubCategory(**payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return SubCategoryRead.model_validate(item)


@router.patch("/subcategories/{subcategory_id}", response_model=SubCategoryRead, dependencies=[admin_dependency])
async def update_subcategory(subcategory_id: str, payload: SubCategoryUpdate, db: AsyncSession = Depends(get_db)) -> SubCategory:
    """Rename / describe / activate / deactivate a subcategory."""
    item = await db.get(SubCategory, subcategory_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subcategory not found")
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(item, field, value)
    await db.commit()
    await db.refresh(item)
    return SubCategoryRead.model_validate(item)


# Brands
@router.get("/brands", response_model=list[BrandRead])
async def list_brands(response: Response, db: AsyncSession = Depends(get_db)) -> list[Brand]:
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
    """List all brands."""
    result = await db.execute(select(Brand).where(Brand.is_active.is_(True), Brand.deleted_at.is_(None)).order_by(Brand.name.asc()))
    return result.scalars().all()


@router.post("/brands", response_model=BrandRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_brand(payload: BrandCreate, db: AsyncSession = Depends(get_db)) -> Brand:
    """Create a brand."""
    brand = Brand(**payload.model_dump())
    db.add(brand)
    await db.commit()
    await db.refresh(brand)
    return brand


# Units
@router.get("/units", response_model=list[UnitRead])
async def list_units(response: Response, db: AsyncSession = Depends(get_db)) -> list[Unit]:
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
    """List all units."""
    result = await db.execute(select(Unit).where(Unit.is_active.is_(True), Unit.deleted_at.is_(None)).order_by(Unit.name.asc()))
    return result.scalars().all()


@router.post("/units", response_model=UnitRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_unit(payload: UnitCreate, db: AsyncSession = Depends(get_db)) -> Unit:
    """Create a unit."""
    unit = Unit(**payload.model_dump())
    db.add(unit)
    await db.commit()
    await db.refresh(unit)
    return unit


# =====================================================
# 2. Supplier Platform
# =====================================================

@router.get("/suppliers", response_model=list[SupplierRead])
async def list_suppliers(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Supplier]:
    """List all suppliers (login required)."""
    result = await db.execute(select(Supplier).order_by(Supplier.supplier_code.asc()))
    return result.scalars().all()


@router.post("/suppliers", response_model=SupplierRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_supplier(payload: SupplierCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Supplier:
    """Create a supplier."""
    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    await db.commit()
    await db.refresh(supplier)
    return SupplierRead.model_validate(supplier)


@router.get("/suppliers/{supplier_id}/vendors", response_model=list[VendorRead])
async def list_supplier_vendors(supplier_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Vendor]:
    """List vendors for a supplier (login required)."""
    result = await db.execute(
        select(Vendor).where(Vendor.supplier_id == supplier_id, Vendor.is_active.is_(True), Vendor.deleted_at.is_(None)).order_by(Vendor.name.asc())
    )
    return result.scalars().all()


@router.post("/suppliers/{supplier_id}/vendors", response_model=VendorRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_vendor(supplier_id: str, payload: VendorCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Vendor:
    """Create a vendor."""
    vendor = Vendor(supplier_id=supplier_id, **payload.model_dump(exclude={"supplier_id"}))
    db.add(vendor)
    await db.commit()
    await db.refresh(vendor)
    return VendorRead.model_validate(vendor)


@router.get("/warehouses", response_model=list[WarehouseRead])
async def list_warehouses(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Warehouse]:
    """List warehouses (login required; /warehouses/nearest stays public)."""
    stmt = select(Warehouse).where(Warehouse.is_active.is_(True), Warehouse.deleted_at.is_(None))
    if organization_id:
        stmt = stmt.where(Warehouse.organization_id == organization_id)
    result = await db.execute(stmt.order_by(Warehouse.name.asc()))
    return result.scalars().all()


@router.post("/warehouses", response_model=WarehouseRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_warehouse(payload: WarehouseCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Warehouse:
    """Create a warehouse."""
    warehouse = Warehouse(**payload.model_dump())
    db.add(warehouse)
    await db.commit()
    await db.refresh(warehouse)
    return WarehouseRead.model_validate(warehouse)


@router.get("/warehouses/nearest", response_model=NearestWarehouseRead)
async def nearest_warehouse(
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    organization_id: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> NearestWarehouseRead:
    """Closest geo-tagged warehouse to a point (hyperlocal fulfillment)."""
    warehouse, distance_km = await find_nearest_warehouse(db, lat, lng, organization_id)
    if warehouse is None or distance_km is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No geo-tagged warehouse found")
    data = WarehouseRead.model_validate(warehouse).model_dump()
    return NearestWarehouseRead(**data, distance_km=round(distance_km, 2))


# =====================================================
# 3. RFQ / Quotation System
# =====================================================

@router.get("/rfq", response_model=list[RFQRead])
async def list_rfqs(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[RFQRead]:
    """List RFQs. Staff: all orgs. Users: their own orgs only."""
    stmt = select(RFQ)
    if not is_staff(user):
        own = await _own_org_ids(db, user)
        if not own:
            return []
        stmt = stmt.where(RFQ.organization_id.in_(own))
    if organization_id:
        stmt = stmt.where(RFQ.organization_id == organization_id)
    result = await db.execute(stmt.order_by(RFQ.created_at.desc()))
    return [RFQRead.model_validate(item) for item in result.scalars().all()]


async def _resolve_product_id(db: AsyncSession, ident: str) -> str:
    product = await db.get(Product, ident)
    if product is None and hasattr(db, "execute"):
        product = (
            (
                await db.execute(
                    select(Product).where(
                        or_(Product.slug == ident, Product.sku == ident),
                        Product.is_active.is_(True),
                        Product.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .first()
        )
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown product: {ident}")
    return str(product.id)


@router.post("/rfq", response_model=RFQDetailRead, status_code=status.HTTP_201_CREATED)
async def create_rfq_endpoint(
    payload: RFQCreateRequest, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> RFQDetailRead:
    """Create an RFQ with material lines. Buyers without an org get their
    personal org (same as checkout) - never a null organization."""
    org_id = payload.organization_id
    if org_id:
        if not is_staff(user) and org_id not in await _own_org_ids(db, user):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not belong to this organization")
        if await db.get(Organization, org_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    else:
        org_id = (await get_or_create_personal_org(db, user)).id
    items: list[dict] = []
    for line in payload.items:
        resolved_pid = await _resolve_product_id(db, line.product_id)
        items.append({
            "product_id": resolved_pid,
            "requested_quantity": float(line.requested_quantity),
            "unit_price_hint": line.unit_price_hint,
            "notes": line.notes,
        })
    rfq = await create_rfq(db, org_id, user.id, items, notes=payload.notes, due_date=payload.due_date)
    await db.commit()
    await db.refresh(rfq)
    return await rfq_to_detail(db, rfq)


@router.post("/rfq/{rfq_id}/items", response_model=RFQDetailRead)
async def add_rfq_items(
    rfq_id: str, payload: list[RFQLineIn], db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RFQDetailRead:
    """Buyer adds material lines to their own RFQ (staff may edit any)."""
    rfq = await db.get(RFQ, rfq_id)
    if rfq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RFQ not found")
    if rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can add items.")
    if (rfq.status or "") not in (RFQStatus.OPEN.value, RFQStatus.SENT.value):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"RFQ is {rfq.status} - items locked.")
    if not payload:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Add at least one line.")
    for line in payload:
        resolved_pid = await _resolve_product_id(db, line.product_id)
        item = RFQItem(
            id=str(uuid4()),
            rfq_id=rfq.id,
            product_id=resolved_pid,
            requested_quantity=float(line.requested_quantity),
            unit_price_hint=line.unit_price_hint,
            notes=line.notes,
        )
        db.add(item)
        # Test fakes need the in-memory append; persistent rows skip it (an
        # unloaded-collection append would sync-lazy-load -> MissingGreenlet).
        safe_collection_append(rfq, "items", item)
    await db.commit()
    return await rfq_to_detail(db, rfq)


@router.post("/rfq/{rfq_id}/award", response_model=RFQAwardResponse)
async def award_rfq(
    rfq_id: str, payload: RFQAwardRequest, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RFQAwardResponse:
    """Award a quote: RFQ -> awarded, chosen quote accepted, rest rejected,
    and a purchase order is created from the winning totals."""
    from backend.app.services.modit import make_modit_reference

    rfq = None
    if hasattr(db, "execute"):
        res = await db.execute(select(RFQ).where(RFQ.id == rfq_id).with_for_update())
        for cand in res.scalars().all():
            if str(getattr(cand, "id", "")) == str(rfq_id):
                rfq = cand
                break
    if rfq is None:
        rfq = await db.get(RFQ, rfq_id)
    if rfq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RFQ not found")
    if rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can award it.")
    if (rfq.status or "") not in (RFQStatus.OPEN.value, RFQStatus.SENT.value, RFQStatus.QUOTED.value):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"RFQ is {rfq.status} - cannot award.")
    quotation = await db.get(Quotation, payload.quotation_id)
    if quotation is None or str(quotation.rfq_id) != str(rfq.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found on this RFQ.")
    if str(getattr(quotation, "status", "") or "").lower() == QuotationStatus.REJECTED.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Rejected quotations cannot be awarded.")
    now = datetime.now(timezone.utc)
    if getattr(quotation, "valid_until", None) is not None and quotation.valid_until < now.date():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This quotation expired on {quotation.valid_until.isoformat()} — request an updated quote.",
        )
    quotes = (await db.execute(select(Quotation).where(Quotation.rfq_id == rfq.id))).scalars().all()
    for quote in quotes:
        quote.status = (
            QuotationStatus.ACCEPTED.value
            if str(quote.id) == str(quotation.id)
            else QuotationStatus.REJECTED.value
        )
    rfq.status = RFQStatus.AWARDED.value
    po = PurchaseOrder(
        id=str(uuid4()),
        organization_id=rfq.organization_id,
        project_id=rfq.project_id,
        rfq_id=rfq.id,
        order_number=make_modit_reference("PO"),
        status="placed",
        order_date=now.date(),
        total_amount=float(quotation.grand_total or 0.0),
    )
    db.add(po)
    await db.flush()

    q_items = (
        (await db.execute(select(QuotationItem).where(QuotationItem.quotation_id == quotation.id)))
        .scalars()
        .all()
    )
    grand_total = float(quotation.grand_total or 0.0)
    credit_deducted = False
    credit_org_id: str | None = None
    if grand_total > 0:
        acct = (
            (
                await db.execute(
                    select(CreditAccount)
                    .where(
                        CreditAccount.organization_id == rfq.organization_id,
                        CreditAccount.is_active.is_(True),
                    )
                    .with_for_update()
                    .limit(1)
                )
            )
            .scalars()
            .first()
        )
        if acct is not None:
            if float(acct.available_credit) < grand_total:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Insufficient business credit to award this quotation.",
                )
            acct.available_credit = float(acct.available_credit) - grand_total
            credit_deducted = True
            credit_org_id = str(acct.organization_id)

    order = Order(
        id=str(uuid4()),
        organization_id=rfq.organization_id,
        purchase_order_id=po.id,
        order_number=make_modit_reference("ORD"),
        status="placed",
        placed_at=now,
        notes=f"Awarded from {rfq.rfq_number} ({quotation.quotation_number})",
        totals_json=json.dumps(
            {
                "subtotal": float(quotation.subtotal or 0.0),
                "discount_total": 0.0,
                "shipping_total": 0.0,
                "gst_total": float(quotation.gst_total or 0.0),
                "grand_total": grand_total,
                "payment_method": "credit" if credit_deducted else "po_invoice",
                "credit_deducted": credit_deducted,
                "credit_org_id": credit_org_id,
                "inventory_reserved": False,
            }
        ),
    )
    db.add(order)
    await db.flush()

    for qi in q_items:
        db.add(
            OrderItem(
                id=str(uuid4()),
                order_id=order.id,
                purchase_order_id=po.id,
                product_id=qi.product_id,
                quantity=qi.quantity,
                unit_price=qi.unit_price,
                gst_amount=qi.gst_amount,
                line_total=qi.line_total,
            )
        )

    invoice = Invoice(
        id=str(uuid4()),
        organization_id=rfq.organization_id,
        order_id=order.id,
        invoice_number=make_modit_reference("INV"),
        status="issued",
        invoice_date=now.date(),
        due_date=quotation.valid_until,
        subtotal=float(quotation.subtotal or 0.0),
        gst_total=float(quotation.gst_total or 0.0),
        grand_total=float(quotation.grand_total or 0.0),
    )
    db.add(invoice)
    db.add(
        ModitPayment(
            id=str(uuid4()),
            organization_id=rfq.organization_id,
            purchase_order_id=po.id,
            invoice_id=invoice.id,
            order_id=order.id,
            payment_reference=make_modit_reference("PAY"),
            payment_status="pending",
            amount=float(quotation.grand_total or 0.0),
            currency="INR",
            transaction_type="debit",
        )
    )
    await create_audit_log(
        db,
        product_code=ProductCode.MODIT,
        actor_user_id=user.id,
        action="modit.rfq.award",
        entity_type="rfq",
        entity_id=rfq.rfq_number or str(rfq.id),
        after={"quotation_id": str(quotation.id), "po": po.order_number, "order": order.order_number},
    )
    await db.commit()
    return RFQAwardResponse(
        rfq_id=str(rfq.id),
        quotation_id=str(quotation.id),
        purchase_order_id=str(po.id),
        order_number=po.order_number,
        grand_total=float(quotation.grand_total or 0.0),
    )


@router.get("/rfq/{rfq_id}", response_model=RFQDetailRead)
async def get_rfq(rfq_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> RFQDetailRead:
    """Get RFQ details (owner or staff)."""
    rfq = await db.get(RFQ, rfq_id)
    if rfq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RFQ not found")
    if rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can view it.")
    return await rfq_to_detail(db, rfq)


@router.get("/rfq/{rfq_id}/quotations", response_model=list[QuotationRead])
async def list_rfq_quotations(rfq_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[QuotationRead]:
    """List quotations for an RFQ (owner or staff)."""
    rfq = await db.get(RFQ, rfq_id)
    if rfq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RFQ not found")
    if rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can view quotations.")
    result = await db.execute(select(Quotation).where(Quotation.rfq_id == rfq_id, Quotation.deleted_at.is_(None)).order_by(Quotation.grand_total.asc()))
    return [QuotationRead.model_validate(item) for item in result.scalars().all()]


@router.post("/quotations", response_model=QuotationDetailRead, status_code=status.HTTP_201_CREATED)
async def create_quotation(payload: QuotationCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> QuotationDetailRead:
    """Create a quotation (RFQ owner or staff)."""
    rfq = await db.get(RFQ, payload.rfq_id)
    if rfq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="RFQ not found")
    if rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can add quotations.")
    if (rfq.status or "") not in (RFQStatus.OPEN.value, RFQStatus.SENT.value, RFQStatus.QUOTED.value):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"RFQ is {rfq.status} — closed for quoting.")
    if getattr(payload, "valid_until", None) is not None and payload.valid_until < datetime.now(timezone.utc).date():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quotation valid_until cannot be in the past.")
    from backend.app.services.modit import make_modit_reference

    data = payload.model_dump()
    # quotation_number is NOT NULL + unique in the DB and has no default —
    # without this every quotation insert fails with an IntegrityError.
    data["quotation_number"] = make_modit_reference("QT")
    quotation = Quotation(**data)
    db.add(quotation)
    await db.commit()
    # Eager-load items for QuotationDetailRead serialization (unloaded
    # relationship access during model_validate raises MissingGreenlet).
    await db.refresh(quotation, ["items"])
    return QuotationDetailRead.model_validate(quotation)


@router.get("/quotations/{quotation_id}", response_model=QuotationDetailRead)
async def get_quotation(quotation_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> QuotationDetailRead:
    """Get quotation details (RFQ owner or staff)."""
    quotation = await db.get(Quotation, quotation_id)
    if quotation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found")
    rfq = await db.get(RFQ, quotation.rfq_id)
    if rfq is not None and rfq.requested_by_user_id != user.id and not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the RFQ owner can view this quotation.")
    await db.refresh(quotation, ["items"])
    return QuotationDetailRead(
        **QuotationRead.model_validate(quotation).model_dump(),
        items=[QuotationItemRead.model_validate(item) for item in quotation.items],
    )


# =====================================================
# 4. Orders
# =====================================================

@router.post("/cart", response_model=CartRead)
async def create_cart(payload: CartCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> CartRead:
    """Create a cart from items."""
    items = []
    subtotal = 0.0
    gst_total = 0.0

    # One query for all products instead of a query per item (N+1).
    product_ids = {item.product_id for item in payload.items}
    products_by_id = {}
    if product_ids:
        product_rows = await db.execute(select(Product).where(Product.id.in_(product_ids)))
        products_by_id = {p.id: p for p in product_rows.scalars()}

    for item in payload.items:
        product = products_by_id.get(item.product_id)
        if product:
            line_total = item.quantity * item.unit_price
            subtotal += line_total
            gst_total += line_total * 0.18  # 18% GST
            items.append({
                "product_id": item.product_id,
                "product_name": product.name,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "line_total": line_total,
            })

    return CartRead(items=items, subtotal=subtotal, gst_total=gst_total, grand_total=subtotal + gst_total)


_ORDER_TOTAL_KEYS = ("subtotal", "discount_total", "shipping_total", "gst_total", "grand_total")


def _parse_order_totals(totals_json: str | None) -> dict[str, float]:
    """Stored server bill for an order. Missing/corrupt JSON = zeros (never crash the list)."""
    out = {key: 0.0 for key in _ORDER_TOTAL_KEYS}
    if not totals_json:
        return out
    try:
        data = json.loads(totals_json)
    except (TypeError, ValueError):
        return out
    if not isinstance(data, dict):
        return out
    for key in _ORDER_TOTAL_KEYS:
        try:
            out[key] = round(float(data.get(key, 0.0) or 0.0), 2)
        except (TypeError, ValueError):
            out[key] = 0.0
    return out


def _parse_order_meta(totals_json: str | None) -> dict:
    """Optional checkout metadata (payment_method, per-line variant/shade)."""
    if not totals_json:
        return {}
    try:
        data = json.loads(totals_json)
    except (TypeError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _parse_order_address(address_json: str | None) -> dict | None:
    """Buyer address snapshot saved at placement (name/phone/line1/city/state/pincode)."""
    if not address_json:
        return None
    try:
        data = json.loads(address_json)
    except (TypeError, ValueError):
        return None
    return data if isinstance(data, dict) else None


@router.get("/orders", response_model=list[OrderRead])
async def list_orders(
    organization_id: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[OrderRead]:
    """List orders. Anonymous callers see nothing; customers see their own
    orgs (an org filter may only narrow to one of those); staff see
    everything, optionally narrowed to one org."""
    stmt = select(Order)
    if organization_id and is_staff(user):
        stmt = stmt.where(Order.organization_id == organization_id)
    elif not is_staff(user):
        if user is None:
            return []
        org_ids = await _own_org_ids(db, user)
        if not org_ids:
            return []
        # An org filter may only narrow to one of the caller's own orgs —
        # arbitrary values scope to nothing instead of leaking other orgs.
        if organization_id and organization_id not in org_ids:
            return []
        stmt = stmt.where(Order.organization_id.in_([organization_id] if organization_id else org_ids))
    result = await db.execute(stmt.order_by(Order.created_at.desc()))
    orders = list(result.scalars().all())
    # One grouped count for every listed order (no N+1): the buyer Orders
    # page reads items_count/total straight off this payload.
    counts: dict[str, int] = {}
    if orders:
        count_rows = (
            (
                await db.execute(
                    select(OrderItem.order_id, func.count(OrderItem.id))
                    .where(OrderItem.order_id.in_([o.id for o in orders]))
                    .group_by(OrderItem.order_id)
                )
            )
            .all()
        )
        counts = {order_id: int(n) for order_id, n in count_rows}
    out: list[OrderRead] = []
    for item in orders:
        row = OrderRead.model_validate(item)
        row.total = _parse_order_totals(item.totals_json).get("grand_total", 0.0)
        row.items_count = counts.get(item.id, 0)
        out.append(row)
    return out


@router.post("/checkout", response_model=CheckoutResponse, status_code=status.HTTP_201_CREATED)
async def checkout(
    payload: CheckoutRequest, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> CheckoutResponse:
    """Real B2C checkout. Prices/tax/shipping/coupons come from the server
    catalog — client totals are never trusted."""
    return await place_checkout_order(db, user, payload)


@router.get("/coupons", response_model=list[CouponOfferRead])
async def available_coupons(db: AsyncSession = Depends(get_db)) -> list[dict]:
    """Offers the cart/checkout screens may show. Same data checkout validates:
    admin-managed rows when present, else the seeded built-ins."""
    try:
        result = await db.execute(
            select(PlatformCoupon).where(
                PlatformCoupon.is_active.is_(True), PlatformCoupon.deleted_at.is_(None)
            )
        )
        coupons = list(result.scalars().all())
    except HTTPException:
        raise
    except Exception:
        coupons = []
    rows: list[dict] = []
    if coupons:
        for c in coupons:
            rows.append(
                {
                    "code": c.code,
                    "description": c.description,
                    "discount_type": c.discount_type,
                    "discount_value": float(c.discount_value or 0),
                    "max_discount": float(c.max_discount) if c.max_discount is not None else None,
                    "min_order": float(c.min_order or 0),
                    "valid_till": c.valid_till.isoformat() if c.valid_till else None,
                    "category": c.category,
                    "usage_left": (
                        max(0, int(c.usage_limit) - int(c.used_count or 0))
                        if c.usage_limit is not None
                        else None
                    ),
                }
            )
    else:
        from backend.app.services.checkout import BUILT_IN_COUPONS

        for c in BUILT_IN_COUPONS:
            rows.append(
                {
                    "code": c["code"],
                    "description": None,
                    "discount_type": c["type"],
                    "discount_value": c["value"],
                    "max_discount": c["max"],
                    "min_order": c["min_order"],
                    "valid_till": c["till"],
                    "category": c["category"],
                    "usage_left": None,
                }
            )
    return rows


@router.post("/orders", response_model=OrderDetailRead, status_code=status.HTTP_201_CREATED)
async def create_order(payload: OrderCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> OrderDetailRead:
    """Create an order inside the caller's own org (staff: any org)."""
    from backend.app.services.modit import make_modit_reference

    if not is_staff(user):
        if payload.organization_id not in await _own_org_ids(db, user):
            # Same 404 shape as the list endpoints: do not leak org existence.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    if await db.get(Organization, payload.organization_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    if payload.purchase_order_id:
        po = await db.get(PurchaseOrder, payload.purchase_order_id)
        if po is None or po.organization_id != payload.organization_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found")
    order = Order(
        organization_id=payload.organization_id,
        purchase_order_id=payload.purchase_order_id,
        order_number=make_modit_reference("ORD"),
        status="placed",
        placed_at=datetime.now(timezone.utc),
        notes=payload.notes,
    )
    db.add(order)
    await db.commit()
    await db.refresh(order)
    return OrderDetailRead(**OrderRead.model_validate(order).model_dump(), items=[])


@router.get("/orders/{order_id}", response_model=OrderDetailRead)
async def get_order(
    order_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OrderDetailRead:
    """Get order details (org member or staff)."""
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if not is_staff(user) and order.organization_id not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    await db.refresh(order, ["items"])
    delivery_id: str | None = None
    try:
        delivery = await get_order_delivery(db, order_id)
        delivery_id = getattr(delivery, "id", None)
    except HTTPException:
        delivery_id = None
    totals = _parse_order_totals(order.totals_json)
    meta = _parse_order_meta(order.totals_json)
    line_meta = meta.get("line_meta") if isinstance(meta.get("line_meta"), dict) else {}
    # Human labels for each line in one batched lookup (no N+1).
    labels: dict[str, tuple[str | None, str | None]] = {}
    product_ids = list({it.product_id for it in order.items if it.product_id})
    if product_ids:
        for pid, sku, name in (
            await db.execute(select(Product.id, Product.sku, Product.name).where(Product.id.in_(product_ids)))
        ).all():
            labels[pid] = (sku, name)
    item_reads = []
    for idx, it in enumerate(order.items):
        row = OrderItemRead.model_validate(it)
        sku, name = labels.get(it.product_id, (None, None))
        row.sku = sku
        row.name = name
        it_meta = line_meta.get(str(idx)) if isinstance(line_meta.get(str(idx)), dict) else None
        if it_meta:
            row.variant_label = it_meta.get("variant_label")
            row.shade = it_meta.get("shade")
        item_reads.append(row)
    pay_status = "pending"
    pay_via = "razorpay" if meta.get("payment_method") == "razorpay" else None
    pay_row = (
        (
            await db.execute(
                select(ModitPayment.id, ModitPayment.payment_status).where(ModitPayment.order_id == order.id).limit(1)
            )
        ).first()
    )
    if pay_row is not None:
        payment_id, pay_status = str(pay_row[0]), str(pay_row[1])
        rzp_txn = (
            await db.execute(
                select(Transaction.id)
                .where(
                    Transaction.payment_id == payment_id,
                    Transaction.provider_name == "razorpay",
                )
                .limit(1)
            )
        ).scalars()
        if rzp_txn.first() is not None:
            pay_via = "razorpay"
    base = OrderRead.model_validate(order)
    base.total = totals.get("grand_total", 0.0)
    base.items_count = len(order.items)
    return OrderDetailRead(
        **base.model_dump(),
        items=item_reads,
        delivery_id=delivery_id,
        subtotal=totals.get("subtotal", 0.0),
        discount_total=totals.get("discount_total", 0.0),
        shipping_total=totals.get("shipping_total", 0.0),
        gst_total=totals.get("gst_total", 0.0),
        grand_total=totals.get("grand_total", 0.0),
        payment_status=pay_status,
        paid_via=pay_via,
        payment_method=(str(meta.get("payment_method")) if meta.get("payment_method") else None),
        address=_parse_order_address(order.shipping_address_json),
    )


@router.get("/orders/{order_id}/delivery", response_model=DeliveryRead)
async def get_order_delivery_endpoint(order_id: str, db: AsyncSession = Depends(get_db)) -> DeliveryRead:
    """Latest delivery for an order (powers Track buttons). Public by unguessable UUID."""
    return DeliveryRead.model_validate(await get_order_delivery(db, order_id))


ORDER_STATUS_VALUES = frozenset({
    "draft", "placed", "accepted", "packed", "confirmed",
    "processing", "dispatched", "in_transit", "delivered", "cancelled",
})

# Buyers may only cancel before fulfillment starts. Staff can cancel anything
# (e.g. fraud, dead stock) — stock still goes back in both cases.
BUYER_CANCELLABLE = frozenset({"placed", "confirmed"})


def buyer_may_cancel(old_status: str | None, staff: bool) -> bool:
    """Pure transition rule, unit tested."""
    if staff:
        return True
    return (old_status or "") in BUYER_CANCELLABLE


async def _refund_credit_and_void_invoices(session: AsyncSession, order: Order) -> None:
    """Restore Net-30 credit balance (capped at credit_limit) and void active invoices on cancel."""
    try:
        totals = json.loads(order.totals_json or "{}")
    except (TypeError, ValueError):
        totals = {}
    if (
        isinstance(totals, dict)
        and str(totals.get("payment_method") or "").lower() == "credit"
        and totals.get("credit_deducted", True)
    ):
        credit_org_id = str(totals.get("credit_org_id") or order.organization_id or "")
        refund_amount = float(totals.get("grand_total") or 0.0)
        if credit_org_id and refund_amount > 0:
            acct = (
                (
                    await session.execute(
                        select(CreditAccount)
                        .where(CreditAccount.organization_id == credit_org_id)
                        .with_for_update()
                        .limit(1)
                    )
                )
                .scalars()
                .first()
            )
            if acct is not None:
                acct.available_credit = min(
                    float(acct.credit_limit),
                    float(acct.available_credit) + refund_amount,
                )

    invoices = (
        (await session.execute(select(Invoice).where(Invoice.order_id == order.id)))
        .scalars()
        .all()
    )
    for inv in invoices:
        if getattr(inv, "status", None) != "cancelled":
            inv.status = "cancelled"


async def _restore_inventory_for_order(session: AsyncSession, order_id: str) -> None:
    """Put reserved stock back when an order is cancelled."""
    from backend.app.models.modit import Inventory, OrderItem

    item_rows = (
        (await session.execute(select(OrderItem).where(OrderItem.order_id == order_id)))
        .scalars()
        .all()
    )
    for item in item_rows:
        inv_rows = (
            (
                await session.execute(
                    # Same row lock as checkout so a cancel racing a live
                    # checkout of the same SKU cannot lose an add-back.
                    select(Inventory)
                    .where(Inventory.product_id == item.product_id)
                    .with_for_update()
                )
            )
            .scalars()
            .all()
        )
        if not inv_rows:
            continue
        target = max(inv_rows, key=lambda r: r.quantity_on_hand)
        target.quantity_on_hand = int(target.quantity_on_hand or 0) + int(round(float(item.quantity or 0)))
        if target.quantity_on_hand > 0:
            target.status = InventoryStatus.IN_STOCK.value


async def _own_org_ids(session: AsyncSession, user: User) -> list[str]:
    from backend.app.models.modit import OrganizationUser

    rows = (
        (await session.execute(select(OrganizationUser.organization_id).where(OrganizationUser.user_id == user.id)))
        .scalars()
        .all()
    )
    return [r for r in rows if isinstance(r, str)]


async def _scope_org_stmt(
    db: AsyncSession, user: User, stmt, model, organization_id: str | None
):
    """The list_orders authorization pattern (see list_orders): staff see
    every org; users only their own; an explicit organization_id must belong
    to the caller unless they are staff. Returns None when nothing may be seen."""
    if is_staff(user):
        if organization_id:
            stmt = stmt.where(model.organization_id == organization_id)
        return stmt
    org_ids = await _own_org_ids(db, user)
    if organization_id:
        if organization_id not in org_ids:
            return None
        return stmt.where(model.organization_id == organization_id)
    if not org_ids:
        return None
    return stmt.where(model.organization_id.in_(org_ids))


@router.patch("/orders/{order_id}/status", response_model=OrderRead)
async def update_order_status(
    order_id: str,
    payload: OrderStatusUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OrderRead:
    """Advance an order through fulfillment. Staff: any order. Customers:
    cancel their own org's orders only."""
    order = None
    if hasattr(db, "execute"):
        res = await db.execute(select(Order).where(Order.id == order_id).with_for_update())
        for cand in res.scalars().all():
            if str(getattr(cand, "id", "")) == str(order_id):
                order = cand
                break
    if order is None:
        order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if payload.status not in ORDER_STATUS_VALUES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unknown status: {payload.status}")
    # Terminal states are final: reviving a delivered/cancelled order breaks
    # every payout/payment/report below it. Corrections go through returns.
    if order.status in ("delivered", "cancelled") and payload.status != order.status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Order is already {order.status} — final status. Use returns/invoices for corrections.",
        )
    if not is_staff(user):
        if payload.status != "cancelled":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only staff can change order status")
        if order.organization_id not in await _own_org_ids(db, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
        if not buyer_may_cancel(order.status, False):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Too late to cancel online — contact support@modit.in for help with this order.",
            )
    if payload.status == "cancelled" and order.status != "cancelled":
        await _refund_credit_and_void_invoices(db, order)
        cancel_meta = _parse_order_meta(order.totals_json)
        if cancel_meta.get("inventory_reserved", True):
            await _restore_inventory_for_order(db, order.id)
        pay_rows = (
            (await db.execute(select(ModitPayment).where(ModitPayment.order_id == order.id)))
            .scalars()
            .all()
        )
        for pay_row in pay_rows:
            if pay_row.payment_status == "captured":
                pay_row.payment_status = "refund_pending"
            elif pay_row.payment_status == "pending":
                pay_row.payment_status = "failed"
    if order.purchase_order_id and payload.status in ("dispatched", "in_transit", "delivered"):
        deliveries = (
            (await db.execute(select(Delivery).where(Delivery.purchase_order_id == order.purchase_order_id)))
            .scalars()
            .all()
        )
        for d in deliveries:
            d.status = payload.status
            if payload.status == "delivered" and getattr(d, "delivered_at", None) is None:
                d.delivered_at = datetime.now(timezone.utc)
    before_status = order.status
    order.status = payload.status
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.order.status", entity_type="order", entity_id=order.order_number or order.id, before={"status": before_status}, after={"status": payload.status})
    await db.commit()
    await db.refresh(order)
    return OrderRead.model_validate(order)


@router.post("/orders/{order_id}/switch-to-cod", response_model=OrderRead)
async def switch_order_to_cod(
    order_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> OrderRead:
    """Switch an unpaid online/razorpay placed order to Cash on Delivery."""
    order = None
    if hasattr(db, "execute"):
        res = await db.execute(select(Order).where(Order.id == order_id).with_for_update())
        for cand in res.scalars().all():
            if str(getattr(cand, "id", "")) == str(order_id):
                order = cand
                break
    if order is None:
        order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if not is_staff(user) and order.organization_id not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if order.status not in ("placed", "confirmed"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot switch order in {order.status} status to COD.",
        )

    pay_rows = (
        (await db.execute(select(ModitPayment).where(ModitPayment.order_id == order.id)))
        .scalars()
        .all()
    )
    if any(p.payment_status == "captured" for p in pay_rows):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment has already been captured for this order.",
        )

    meta = _parse_order_meta(order.totals_json)
    before_method = str(meta.get("payment_method") or "")
    if before_method == "credit":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Net-30 credit orders cannot be switched to COD.",
        )
    meta["payment_method"] = "cod"
    order.totals_json = json.dumps(meta)
    for p in pay_rows:
        p.payment_status = "pending"
    await create_audit_log(
        db,
        product_code=ProductCode.MODIT,
        actor_user_id=user.id,
        action="modit.order.switch_to_cod",
        entity_type="order",
        entity_id=order.order_number or order.id,
        before={"payment_method": before_method},
        after={"payment_method": "cod"},
    )
    await db.commit()
    await db.refresh(order)
    return OrderRead.model_validate(order)


@router.get("/purchase-orders", response_model=list[PurchaseOrderRead])
async def list_purchase_orders(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[PurchaseOrder]:
    """List purchase orders. Staff: all orgs. Users: their own orgs only."""
    stmt = await _scope_org_stmt(db, user, select(PurchaseOrder), PurchaseOrder, organization_id)
    if stmt is None:
        return []
    result = await db.execute(stmt.order_by(PurchaseOrder.created_at.desc()))
    return result.scalars().all()


@router.post("/purchase-orders", response_model=PurchaseOrderRead, status_code=status.HTTP_201_CREATED)
async def create_purchase_order(payload: PurchaseOrderCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> PurchaseOrder:
    """Create a purchase order inside the caller's own org (staff: any org)."""
    from backend.app.services.modit import make_modit_reference

    if not is_staff(user):
        if payload.organization_id not in await _own_org_ids(db, user):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    if await db.get(Organization, payload.organization_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    po = PurchaseOrder(
        organization_id=payload.organization_id,
        project_id=payload.project_id,
        rfq_id=payload.rfq_id,
        order_number=make_modit_reference("PO"),
        status="draft",
        order_date=datetime.now(timezone.utc).date(),
        expected_delivery_date=payload.expected_delivery_date,
        total_amount=0,
    )
    db.add(po)
    await db.commit()
    await db.refresh(po)
    return PurchaseOrderRead.model_validate(po)


@router.get("/invoices", response_model=list[InvoiceRead])
async def list_invoices(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Invoice]:
    """List invoices. Staff: all orgs. Users: their own orgs only."""
    stmt = await _scope_org_stmt(db, user, select(Invoice), Invoice, organization_id)
    if stmt is None:
        return []
    result = await db.execute(stmt.order_by(Invoice.created_at.desc()))
    return result.scalars().all()


@router.post("/invoices", response_model=InvoiceRead, status_code=status.HTTP_201_CREATED)
async def create_invoice(payload: InvoiceCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Invoice:
    """Create an invoice."""
    from backend.app.services.modit import make_modit_reference

    if await db.get(Organization, payload.organization_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    if not is_staff(user):
        own_orgs = await _own_org_ids(db, user)
        if payload.organization_id not in own_orgs:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only create invoices for your own organization",
            )
    if payload.order_id:
        order = await db.get(Order, payload.order_id)
        if order is None or order.organization_id != payload.organization_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Order does not belong to this organization",
            )

    invoice = Invoice(
        organization_id=payload.organization_id,
        order_id=payload.order_id,
        invoice_number=make_modit_reference("INV"),
        status="draft",
        invoice_date=datetime.now(timezone.utc).date(),
        due_date=payload.due_date,
        subtotal=0,
        gst_total=0,
        grand_total=0,
    )
    db.add(invoice)
    await db.commit()
    await db.refresh(invoice)
    return InvoiceRead.model_validate(invoice)


def _credit_account_read(acct: CreditAccount, org: Organization | None) -> CreditAccountRead:
    return CreditAccountRead(
        id=str(acct.id),
        organization_id=str(acct.organization_id),
        organization_name=getattr(org, "name", None) if org else None,
        organization_type=getattr(org, "organization_type", None) if org else None,
        billing_email=getattr(org, "billing_email", None) if org else None,
        registration_number=getattr(org, "registration_number", None) if org else None,
        gst_number=getattr(org, "gst_number", None) if org else None,
        pan_number=getattr(org, "pan_number", None) if org else None,
        credit_limit=float(getattr(acct, "credit_limit", 0.0) or 0.0),
        available_credit=float(getattr(acct, "available_credit", 0.0) or 0.0),
        due_days=int(getattr(acct, "due_days", 30) or 30),
        is_active=bool(getattr(acct, "is_active", False)),
        created_at=acct.created_at,
    )


async def _find_buyer_business_org(session: AsyncSession, user: User) -> Organization | None:
    stmt = (
        select(Organization)
        .where(
            Organization.organization_type != "customer",
            or_(
                Organization.owner_user_id == user.id,
                Organization.id.in_(
                    select(OrganizationUser.organization_id).where(OrganizationUser.user_id == user.id)
                ),
            ),
        )
        .order_by(Organization.created_at.desc())
        .limit(1)
    )
    return (await session.execute(stmt)).scalars().first()


@router.get("/business/me", response_model=BusinessAccountRead | None)
async def get_my_business_profile(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> BusinessAccountRead | None:
    """Return the buyer's registered B2B business organization (if any)."""
    org = await _find_buyer_business_org(db, user)
    if org is None:
        return None
    return BusinessAccountRead.model_validate(org)


@router.post("/business/register", response_model=BusinessAccountRead)
async def register_my_business_profile(
    payload: BusinessRegistrationRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> BusinessAccountRead:
    """Register or update the buyer's B2B company KYC (GSTIN/PAN) and queue Net-30 review."""
    org = await _find_buyer_business_org(db, user)
    if payload.registration_number:
        conflict = (
            (
                await db.execute(
                    select(Organization)
                    .where(Organization.registration_number == payload.registration_number)
                    .limit(1)
                )
            )
            .scalars()
            .first()
        )
        if conflict is not None and (org is None or str(conflict.id) != str(org.id)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This registration number is already linked to another organization.",
            )

    if org is None:
        org = Organization(
            id=str(uuid4()),
            owner_user_id=user.id,
            name=payload.name.strip(),
            legal_name=(payload.legal_name.strip() if payload.legal_name else None),
            organization_type=payload.organization_type,
            billing_email=(payload.billing_email.strip() if payload.billing_email else getattr(user, "email", None)),
            registration_number=payload.registration_number,
            gst_number=payload.gst_number,
            pan_number=payload.pan_number,
            is_active=True,
        )
        db.add(org)
        await db.flush()
        db.add(
            OrganizationUser(
                id=str(uuid4()),
                organization_id=org.id,
                user_id=user.id,
                role_name="business_admin",
                is_primary=False,
            )
        )
    else:
        org.name = payload.name.strip()
        org.legal_name = payload.legal_name.strip() if payload.legal_name else org.legal_name
        org.organization_type = payload.organization_type
        org.billing_email = payload.billing_email.strip() if payload.billing_email else org.billing_email
        if payload.registration_number is not None:
            org.registration_number = payload.registration_number
        org.gst_number = payload.gst_number
        org.pan_number = payload.pan_number

    existing_credit = (
        (
            await db.execute(
                select(CreditAccount).where(CreditAccount.organization_id == org.id).limit(1)
            )
        )
        .scalars()
        .first()
    )
    if existing_credit is None:
        db.add(
            CreditAccount(
                id=str(uuid4()),
                organization_id=org.id,
                credit_limit=0.0,
                available_credit=0.0,
                due_days=30,
                is_active=False,
            )
        )

    await db.flush()
    await create_audit_log(
        db,
        product_code=ProductCode.MODIT,
        actor_user_id=user.id,
        action="modit.business.register",
        entity_type="organization",
        entity_id=str(org.id),
        after={
            "name": org.name,
            "organization_type": org.organization_type,
            "gst_number": org.gst_number,
            "pan_number": org.pan_number,
        },
    )
    await db.commit()
    await db.refresh(org)
    return BusinessAccountRead.model_validate(org)


async def _load_orgs_map(session: AsyncSession, org_ids: list[str]) -> dict[str, Organization]:
    if not org_ids:
        return {}
    rows = (await session.execute(select(Organization).where(Organization.id.in_(org_ids)))).scalars().all()
    return {str(o.id): o for o in rows}


@router.get("/credit/me", response_model=CreditStatusResponse)
async def get_my_credit_status(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> CreditStatusResponse:
    """Return Net-30 business credit status and active balances for organizations the buyer owns or belongs to."""
    stmt = (
        select(CreditAccount)
        .where(
            or_(
                CreditAccount.organization_id.in_(
                    select(Organization.id).where(Organization.owner_user_id == user.id)
                ),
                CreditAccount.organization_id.in_(
                    select(OrganizationUser.organization_id).where(OrganizationUser.user_id == user.id)
                ),
            )
        )
        .order_by(CreditAccount.is_active.desc(), CreditAccount.available_credit.desc())
    )
    accounts = (await db.execute(stmt)).scalars().all()
    if not accounts:
        return CreditStatusResponse(has_account=False)
    org_map = await _load_orgs_map(db, [str(a.organization_id) for a in accounts])
    reads = [_credit_account_read(a, org_map.get(str(a.organization_id))) for a in accounts]
    primary = next((r for r in reads if r.is_active), reads[0])
    return CreditStatusResponse(
        has_account=True,
        is_active=primary.is_active,
        organization_id=primary.organization_id,
        organization_name=primary.organization_name,
        gst_number=primary.gst_number,
        credit_limit=primary.credit_limit,
        available_credit=primary.available_credit,
        due_days=primary.due_days,
        accounts=reads,
    )


@router.get(
    "/admin/credit-accounts",
    response_model=list[CreditAccountRead],
    dependencies=[Depends(require_permission(PermissionName.ORGANIZATION_MANAGE))],
)
async def list_admin_credit_accounts(
    organization_id: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> list[CreditAccountRead]:
    stmt = select(CreditAccount).order_by(CreditAccount.updated_at.desc()).limit(limit)
    if organization_id:
        stmt = stmt.where(CreditAccount.organization_id == organization_id)
    accounts = (await db.execute(stmt)).scalars().all()
    org_map = await _load_orgs_map(db, [str(a.organization_id) for a in accounts])
    return [_credit_account_read(a, org_map.get(str(a.organization_id))) for a in accounts]


@router.post(
    "/admin/credit-accounts",
    response_model=CreditAccountRead,
    dependencies=[Depends(require_permission(PermissionName.ORGANIZATION_MANAGE))],
)
async def upsert_admin_credit_account(
    payload: CreditAccountUpsert,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CreditAccountRead:
    """Approve or adjust a business organization's Net-30 credit facility (admin only, audited)."""
    org = await db.get(Organization, payload.organization_id)
    if org is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    acct = (
        (
            await db.execute(
                select(CreditAccount).where(CreditAccount.organization_id == org.id).limit(1)
            )
        )
        .scalars()
        .first()
    )
    if acct is None:
        initial_avail = (
            min(float(payload.available_credit), float(payload.credit_limit))
            if payload.available_credit is not None
            else float(payload.credit_limit)
        )
        acct = CreditAccount(
            id=str(uuid4()),
            organization_id=org.id,
            credit_limit=float(payload.credit_limit),
            available_credit=initial_avail,
            due_days=payload.due_days,
            is_active=payload.is_active,
        )
        db.add(acct)
        before = None
    else:
        before = {
            "credit_limit": float(getattr(acct, "credit_limit", 0.0) or 0.0),
            "available_credit": float(getattr(acct, "available_credit", 0.0) or 0.0),
            "due_days": int(getattr(acct, "due_days", 30) or 30),
            "is_active": bool(getattr(acct, "is_active", False)),
        }
        if payload.available_credit is not None:
            new_avail = min(float(payload.available_credit), float(payload.credit_limit))
        else:
            delta = float(payload.credit_limit) - before["credit_limit"]
            new_avail = max(0.0, min(float(payload.credit_limit), before["available_credit"] + delta))
        acct.credit_limit = float(payload.credit_limit)
        acct.available_credit = new_avail
        acct.due_days = payload.due_days
        acct.is_active = payload.is_active

    await db.flush()
    await create_audit_log(
        db,
        product_code=ProductCode.MODIT,
        actor_user_id=user.id,
        action="modit.credit_account.upsert",
        entity_type="credit_account",
        entity_id=str(acct.id),
        before=before,
        after={
            "organization_id": org.id,
            "credit_limit": float(acct.credit_limit),
            "available_credit": float(acct.available_credit),
            "due_days": int(acct.due_days),
            "is_active": bool(acct.is_active),
        },
    )
    await db.commit()
    await db.refresh(acct)
    return _credit_account_read(acct, org)


@router.post("/returns", response_model=ReturnRead, status_code=status.HTTP_201_CREATED)
async def create_return(payload: ReturnCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Return:
    """Create a return request. Non-staff may only return their own orgs' orders."""
    from backend.app.services.modit import make_modit_reference

    po = await db.get(PurchaseOrder, payload.purchase_order_id)
    if po is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase order not found")
    if not is_staff(user):
        own_orgs = await _own_org_ids(db, user)
        if po.organization_id not in own_orgs:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only request returns for your own orders",
            )
    linked_order = (
        await db.execute(select(Order.status).where(Order.purchase_order_id == po.id).limit(1))
    ).scalar_one_or_none()
    if str(po.status).lower() == "cancelled" or str(linked_order or "").lower() == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled orders cannot be returned",
        )
    active_return = (
        await db.execute(
            select(Return.id)
            .where(
                Return.purchase_order_id == po.id,
                Return.status.in_(("requested", "approved")),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    if active_return is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An active return request already exists for this order",
        )

    ret = Return(
        purchase_order_id=payload.purchase_order_id,
        return_number=make_modit_reference("RET"),
        status="requested",
        requested_at=datetime.now(timezone.utc),
        reason=payload.reason,
    )
    db.add(ret)
    await db.commit()
    await db.refresh(ret)
    return ReturnRead.model_validate(ret)


RETURN_STATUS_VALUES = frozenset({"requested", "approved", "received", "rejected"})


@router.get("/returns", response_model=list[ReturnRead])
async def list_returns(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[ReturnRead]:
    """List returns. Staff see all; customers see returns on their own orgs' orders."""
    from backend.app.models.modit import PurchaseOrder

    stmt = select(Return)
    if not is_staff(user):
        own_orgs = await _own_org_ids(db, user)
        if not own_orgs:
            return []
        po_ids = (
            (await db.execute(select(PurchaseOrder.id).where(PurchaseOrder.organization_id.in_(own_orgs))))
            .scalars()
            .all()
        )
        if not po_ids:
            return []
        stmt = stmt.where(Return.purchase_order_id.in_(po_ids))
    result = await db.execute(stmt.order_by(Return.created_at.desc()))
    return [ReturnRead.model_validate(item) for item in result.scalars().all()]


@router.patch("/returns/{return_id}/status", response_model=ReturnRead)
async def update_return_status(
    return_id: str,
    payload: ReturnStatusUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ReturnRead:
    """Approve/reject/receive a return. Staff only."""
    if not is_staff(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only staff can update returns")
    ret = await db.get(Return, return_id)
    if ret is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Return not found")
    if ret.status in ("received", "rejected") and payload.status != ret.status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Return is already {ret.status} — final status.",
        )
    if payload.status not in RETURN_STATUS_VALUES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unknown status: {payload.status}")
    ret.status = payload.status
    if payload.status in ("approved", "received"):
        ret.approved_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(ret)
    return ReturnRead.model_validate(ret)


# =====================================================
# 5. Inventory
# =====================================================

@router.get("/inventory", response_model=list[InventoryRead])
async def list_inventory(
    warehouse_id: str | None = None,
    product_id: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Inventory]:
    """List inventory (login required)."""
    stmt = select(Inventory)
    if warehouse_id:
        stmt = stmt.where(Inventory.warehouse_id == warehouse_id)
    if product_id:
        stmt = stmt.where(Inventory.product_id == product_id)
    result = await db.execute(stmt.order_by(Inventory.product_id.asc()))
    return result.scalars().all()


@router.post("/inventory", response_model=InventoryRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_inventory(payload: InventoryCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Inventory:
    """Create inventory record."""
    inventory = Inventory(**payload.model_dump())
    db.add(inventory)
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.inventory.create", entity_type="inventory", entity_id=f"{payload.warehouse_id}:{payload.product_id}")
    await db.commit()
    await db.refresh(inventory)
    return InventoryRead.model_validate(inventory)


@router.patch("/inventory/{inventory_id}", response_model=InventoryRead, dependencies=[admin_dependency])
async def update_inventory(inventory_id: str, payload: InventoryUpdate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Inventory:
    """Update inventory."""
    inventory = await db.get(Inventory, inventory_id)
    if inventory is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory not found")
    data = payload.model_dump(exclude_unset=True)
    before = {k: getattr(inventory, k) for k in data}
    for key, value in data.items():
        setattr(inventory, key, value)
    await create_audit_log(db, product_code=ProductCode.MODIT, actor_user_id=user.id, action="modit.inventory.update", entity_type="inventory", entity_id=inventory_id, before=before, after=data)
    await db.commit()
    await db.refresh(inventory)
    return InventoryRead.model_validate(inventory)


@router.get("/inventory/alerts", response_model=list[InventoryAlert])
async def get_low_stock_alerts(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[InventoryAlert]:
    """Get low stock alerts (login required)."""
    return await get_inventory_alerts(db, organization_id)


@router.get("/inventory/analytics", response_model=InventoryAnalytics)
async def get_inventory_stats(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> InventoryAnalytics:
    """Get inventory analytics (login required)."""
    return await get_inventory_analytics(db, organization_id)


@router.post("/ai/smart-reorder", response_model=SmartReorderResponse, dependencies=[admin_dependency])
async def smart_reorder(payload: SmartReorderRequest, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> SmartReorderResponse:
    """AI smart reorder suggestions from live inventory (staff only)."""
    result = await get_smart_reorder_suggestions(db, payload.organization_id, payload.warehouse_id)
    return SmartReorderResponse(**result)


# =====================================================
# 6. Delivery
# =====================================================

@router.get("/deliveries", response_model=list[DeliveryRead])
async def list_deliveries(purchase_order_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Delivery]:
    """List deliveries. Customers only see deliveries for their own orgs'
    purchase orders (site coordinates stay scoped); staff see everything."""
    stmt = select(Delivery).join(PurchaseOrder, Delivery.purchase_order_id == PurchaseOrder.id)
    if purchase_order_id:
        stmt = stmt.where(Delivery.purchase_order_id == purchase_order_id)
    if not is_staff(user):
        if user is None:
            return []
        org_ids = await _own_org_ids(db, user)
        if not org_ids:
            return []
        stmt = stmt.where(PurchaseOrder.organization_id.in_(org_ids))
    result = await db.execute(stmt.order_by(Delivery.created_at.desc()))
    return result.scalars().all()


@router.post("/deliveries", response_model=DeliveryRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_delivery(payload: DeliveryCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Delivery:
    """Create a delivery.

    `status="picked_up"` (admin "Dispatch + delivery") stamps dispatched_at
    so the buyer's track timeline shows the order as actually dispatched —
    not still packed at the warehouse.
    """
    from backend.app.services.modit import make_modit_reference

    now = datetime.now(timezone.utc)
    dispatched = payload.status == "picked_up"
    delivery = Delivery(
        purchase_order_id=payload.purchase_order_id,
        delivery_number=make_modit_reference("DEL"),
        status=payload.status,
        driver_id=payload.driver_id,
        vehicle_id=payload.vehicle_id,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        dispatched_at=now if dispatched else None,
    )
    db.add(delivery)
    await db.commit()
    await db.refresh(delivery)
    return DeliveryRead.model_validate(delivery)


@router.post(
    "/deliveries/{delivery_id}/pings", response_model=DeliveryPingRead, status_code=status.HTTP_201_CREATED
)
async def create_delivery_ping(
    delivery_id: str,
    payload: DeliveryPingCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DeliveryPingRead:
    """Rider location heartbeat (driver app). First ping auto-dispatches.
    Staff/dispatch-token only: pings drive the public tracking map, so an
    open endpoint would let anyone falsify a customer's live delivery."""
    if not is_staff(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only dispatch staff can send rider pings",
        )
    ping = await record_delivery_ping(db, delivery_id, payload.latitude, payload.longitude)
    return DeliveryPingRead.model_validate(ping)


@router.get("/deliveries/{delivery_id}/track", response_model=DeliveryTrackRead)
async def track_delivery(delivery_id: str, db: AsyncSession = Depends(get_db)) -> DeliveryTrackRead:
    """Public live-tracking payload (unguessable UUID deep links from SMS/push)."""
    return DeliveryTrackRead.model_validate(await get_delivery_track(db, delivery_id))


@router.get("/drivers", response_model=list[DriverRead])
async def list_drivers(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Driver]:
    """List drivers. Staff: all orgs. Users: their own orgs only."""
    stmt = select(Driver).where(Driver.is_active.is_(True), Driver.deleted_at.is_(None))
    stmt = await _scope_org_stmt(db, user, stmt, Driver, organization_id)
    if stmt is None:
        return []
    result = await db.execute(stmt.order_by(Driver.full_name.asc()))
    return result.scalars().all()


@router.post("/drivers", response_model=DriverRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_driver(payload: DriverCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Driver:
    """Create a driver."""
    driver = Driver(**payload.model_dump())
    db.add(driver)
    await db.commit()
    await db.refresh(driver)
    return DriverRead.model_validate(driver)


@router.get("/vehicles", response_model=list[VehicleRead])
async def list_vehicles(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Vehicle]:
    """List vehicles. Staff: all orgs. Users: their own orgs only."""
    stmt = select(Vehicle).where(Vehicle.is_active.is_(True), Vehicle.deleted_at.is_(None))
    stmt = await _scope_org_stmt(db, user, stmt, Vehicle, organization_id)
    if stmt is None:
        return []
    result = await db.execute(stmt.order_by(Vehicle.registration_number.asc()))
    return result.scalars().all()


@router.post("/vehicles", response_model=VehicleRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_vehicle(payload: VehicleCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Vehicle:
    """Create a vehicle."""
    vehicle = Vehicle(**payload.model_dump())
    db.add(vehicle)
    await db.commit()
    await db.refresh(vehicle)
    return VehicleRead.model_validate(vehicle)


# =====================================================
# 7. Projects
# =====================================================

@router.get("/projects", response_model=list[ProjectRead])
async def list_projects(organization_id: str | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[Project]:
    """List projects. Staff: all orgs. Users: their own orgs only."""
    stmt = select(Project)
    if not is_staff(user):
        org_ids = await _own_org_ids(db, user)
        if not org_ids:
            return []
        stmt = stmt.where(Project.organization_id.in_(org_ids))
    if organization_id:
        stmt = stmt.where(Project.organization_id == organization_id)
    result = await db.execute(stmt.order_by(Project.created_at.desc()))
    return result.scalars().all()


@router.post("/projects", response_model=ProjectDetailRead, status_code=status.HTTP_201_CREATED)
async def create_project_endpoint(payload: ProjectCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ProjectDetailRead:
    """Create a project in one of the caller's own orgs (staff: any)."""
    data = payload.model_dump()
    org_id = data.pop("organization_id", None)
    if not is_staff(user):
        own = await _own_org_ids(db, user)
        if org_id and org_id not in own:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not belong to this organization")
        if not org_id:
            org_id = own[0] if own else (await get_or_create_personal_org(db, user)).id
    elif not org_id:
        org_id = (await get_or_create_personal_org(db, user)).id
    data.pop("project_code", None)
    project = await create_project(db, org_id, **data)
    await db.commit()
    await db.refresh(project)
    return await project_to_detail(db, project)


@router.get("/projects/{project_id}", response_model=ProjectDetailRead)
async def get_project(project_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ProjectDetailRead:
    """Get project details (org member or staff)."""
    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    return await project_to_detail(db, project)


@router.patch("/projects/{project_id}", response_model=ProjectRead)
async def update_project(project_id: str, payload: ProjectUpdate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> Project:
    """Update project (org member or staff)."""
    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    await db.commit()
    await db.refresh(project)
    return ProjectRead.model_validate(project)


@router.post("/projects/{project_id}/sites", response_model=ConstructionSiteRead, status_code=status.HTTP_201_CREATED)
async def create_construction_site(project_id: str, payload: ConstructionSiteCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> ConstructionSite:
    """Create a construction site (org member or staff)."""
    from backend.app.services.modit import make_modit_reference

    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    site = ConstructionSite(
        project_id=project_id,
        site_code=make_modit_reference("SITE"),
        **payload.model_dump(exclude={"project_id", "site_code"})
    )
    db.add(site)
    await db.commit()
    await db.refresh(site)
    return ConstructionSiteRead.model_validate(site)


@router.get("/projects/{project_id}/material-requests", response_model=list[MaterialRequestRead])
async def list_material_requests(project_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[MaterialRequest]:
    """List material requests for a project (org member or staff)."""
    project = await db.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    result = await db.execute(
        select(MaterialRequest).where(MaterialRequest.project_id == project_id, MaterialRequest.deleted_at.is_(None)).order_by(MaterialRequest.created_at.desc())
    )
    return result.scalars().all()


@router.post("/material-requests", response_model=MaterialRequestRead, status_code=status.HTTP_201_CREATED)
async def create_material_request(payload: MaterialRequestCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> MaterialRequest:
    """Create a material request (org member or staff)."""
    from backend.app.services.modit import make_modit_reference

    project = await db.get(Project, payload.project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    mr = MaterialRequest(
        project_id=payload.project_id,
        requested_by_user_id=user.id,
        request_number=make_modit_reference("MR"),
        status="draft",
        required_by_date=payload.required_by_date,
        notes=payload.notes,
    )
    db.add(mr)
    await db.commit()
    await db.refresh(mr)
    return MaterialRequestRead.model_validate(mr)


@router.post("/boq", response_model=BOQRead, status_code=status.HTTP_201_CREATED)
async def create_boq(payload: BOQCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> BOQ:
    """Create a BOQ (project org member or staff)."""
    project = await db.get(Project, payload.project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    boq = BOQ(**payload.model_dump())
    db.add(boq)
    await db.commit()
    await db.refresh(boq)
    return BOQRead.model_validate(boq)


@router.post("/boq/{boq_id}/items", response_model=BOQItemRead, status_code=status.HTTP_201_CREATED)
async def create_boq_item(boq_id: str, payload: BOQItemCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> BOQItem:
    """Add item to BOQ (project org member or staff)."""
    boq = await db.get(BOQ, boq_id)
    if boq is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="BOQ not found")
    project = await db.get(Project, boq.project_id)
    if project is not None and not is_staff(user) and str(project.organization_id) not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this project")
    item_data = payload.model_dump()
    item_data["boq_id"] = boq_id
    item = BOQItem(**item_data)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return BOQItemRead.model_validate(item)


# =====================================================
# 9. Analytics
# =====================================================

@router.get("/analytics/summary", response_model=ModitAnalyticsSummary, dependencies=[admin_read_dependency])
async def read_modit_analytics_summary(db: AsyncSession = Depends(get_db)) -> ModitAnalyticsSummary:
    """Get MODIT analytics summary."""
    return await analytics_summary(db)


@router.post("/analytics/events", response_model=StandardResponse[str])
async def track_modit_event(
    event_name: str,
    properties: dict | None = Body(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StandardResponse[str]:
    """Track an analytics event."""
    clean_props = properties
    if (
        isinstance(properties, dict)
        and set(properties.keys()) == {"properties"}
        and isinstance(properties["properties"], dict)
    ):
        clean_props = properties["properties"]
    event = await track_analytics_event(db, user.id, event_name, clean_props)
    await db.commit()
    return StandardResponse(message="Event tracked", data=event.event_name)


# =====================================================
# 10. Notifications
# =====================================================

@router.get("/notifications", response_model=list[ModitNotificationRead])
async def list_modit_notifications(
    organization_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[ModitNotification]:
    """List MODIT notifications for one org (own orgs unless staff)."""
    if not is_staff(user) and organization_id not in await _own_org_ids(db, user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not belong to this organization")
    result = await db.execute(
        select(ModitNotification)
        .where(ModitNotification.organization_id == organization_id, ModitNotification.deleted_at.is_(None))
        .order_by(ModitNotification.created_at.desc())
    )
    return result.scalars().all()


@router.post("/notifications", response_model=ModitNotificationRead, status_code=status.HTTP_201_CREATED, dependencies=[admin_dependency])
async def create_modit_notification_endpoint(
    organization_id: str,
    title: str,
    body: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ModitNotification:
    """Create a MODIT notification."""
    notification = await create_modit_notification(db, organization_id, user.id, title, body)
    await db.commit()
    await db.refresh(notification)
    return notification


# =====================================================
# 11. Support Chat
# =====================================================

@router.post("/support/conversations", response_model=SupportConversationRead, status_code=status.HTTP_201_CREATED)
async def create_support_conversation(
    payload: SupportConversationCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SupportConversationRead:
    """Open a support thread, optionally linked to an order for live context."""
    conversation = await create_conversation(db, user.id, payload.subject, payload.order_id)
    return SupportConversationRead.model_validate(conversation)


@router.get("/support/conversations", response_model=list[SupportConversationRead])
async def list_support_conversations(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list[SupportConversationRead]:
    """List my support threads."""
    conversations = await list_conversations(db, user.id)
    return [SupportConversationRead.model_validate(c) for c in conversations]


@router.get("/support/conversations/{conversation_id}", response_model=SupportConversationDetailRead)
async def get_support_conversation(
    conversation_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> SupportConversationDetailRead:
    """Thread with messages."""
    conversation, messages = await get_conversation_detail(db, user.id, conversation_id)
    return SupportConversationDetailRead(
        **SupportConversationRead.model_validate(conversation).model_dump(),
        messages=[SupportMessageRead.model_validate(m) for m in messages],
    )


@router.post(
    "/support/conversations/{conversation_id}/messages",
    response_model=SupportMessageRead,
    status_code=status.HTTP_201_CREATED,
)
async def post_support_message(
    conversation_id: str,
    payload: SupportMessageCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SupportMessageRead:
    """Send a message; returns the instant bot reply (user msg stored too)."""
    _user_message, bot_message = await post_user_message(db, user.id, conversation_id, payload.body)
    return SupportMessageRead.model_validate(bot_message)


@router.post("/admin/seed-catalog", dependencies=[admin_dependency])
async def seed_catalog_endpoint(db: AsyncSession = Depends(get_db)) -> dict:
    """One-click catalog fill for staff: parses the bundled static catalog and
    upserts org/brands/categories/products/warehouse/inventory. Idempotent —
    safe to re-run; existing rows are updated, never duplicated."""
    from backend.app.seeders.catalog import parse_catalog, seed_catalog

    catalog_path = (
        pathlib.Path(__file__).resolve().parents[4]
        / "apps" / "modit" / "web" / "lib" / "product-data.ts"
    )
    if not catalog_path.exists():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Bundled catalog not found on server.",
        )
    items = parse_catalog(catalog_path.read_text(encoding="utf-8"))
    stats = await seed_catalog(db, items)
    await db.commit()
    return {"seeded": True, **stats}


def _cart_variant_key(variant_key: str | None) -> str:
    return (variant_key or "").strip()[:100]


def _cart_shade_key(shade: str | None) -> str:
    return (shade or "").strip()[:100]


async def _get_cart_row(
    session: AsyncSession,
    user_id: str,
    product_id: str,
    variant_key: str,
    shade_key: str = "",
):
    from backend.app.models.modit import CartItem

    stmt = (
        select(CartItem)
        .where(
            CartItem.user_id == user_id,
            CartItem.product_id == product_id,
            CartItem.variant_key == variant_key,
            CartItem.shade == shade_key,
        )
        .limit(1)
    )
    return (await session.execute(stmt)).scalars().first()


async def _require_cart_product(session: AsyncSession, product_id: str):
    from backend.app.models.modit import Product

    product = (
        (
            await session.execute(
                select(Product).where(
                    Product.id == product_id,
                    Product.is_active.is_(True),
                    Product.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .first()
    )
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return product


@router.get("/cart/items", response_model=list[CartItemRead])
async def list_cart_items(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list:
    """Buyer server cart (cross-device). Guests keep using the local cart."""
    from backend.app.models.modit import CartItem

    rows = (
        (
            await db.execute(
                select(CartItem).where(CartItem.user_id == user.id).order_by(CartItem.created_at)
            )
        )
        .scalars()
        .all()
    )
    return [CartItemRead.model_validate(r) for r in rows]


@router.post("/cart/items", response_model=CartItemRead, status_code=status.HTTP_201_CREATED)
async def add_cart_item(
    payload: CartItemUpsert, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Add (or top up) one cart row. Quantities add up, never duplicate rows."""
    from backend.app.models.modit import CartItem

    await _require_cart_product(db, payload.product_id)
    key = _cart_variant_key(payload.variant_key)
    shade_key = _cart_shade_key(payload.shade)
    row = await _get_cart_row(db, user.id, payload.product_id, key, shade_key)
    if row is None:
        row = CartItem(
            user_id=user.id,
            product_id=payload.product_id,
            variant_key=key,
            shade=shade_key,
            quantity=min(float(payload.quantity), 99999.0),
        )
        db.add(row)
    else:
        row.quantity = min(float(row.quantity or 0) + float(payload.quantity), 99999.0)
    await db.commit()
    await db.refresh(row)
    return CartItemRead.model_validate(row)


@router.patch("/cart/items/{item_id}", response_model=CartItemRead)
async def update_cart_item(
    item_id: str, payload: CartQuantityUpdate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    """Set quantity (use DELETE to remove). Users can only touch their own rows."""
    from backend.app.models.modit import CartItem

    row = await db.get(CartItem, item_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found")
    row.quantity = min(float(payload.quantity), 99999.0)
    await db.commit()
    await db.refresh(row)
    return CartItemRead.model_validate(row)


@router.delete("/cart/items/{item_id}", response_model=StandardResponse[str])
async def delete_cart_item(
    item_id: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> StandardResponse[str]:
    from backend.app.models.modit import CartItem

    row = await db.get(CartItem, item_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found")
    await db.delete(row)
    await db.commit()
    return StandardResponse(message="Cart item removed", data=item_id)


@router.delete("/cart", response_model=StandardResponse[str])
async def clear_cart(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> StandardResponse[str]:
    from backend.app.models.modit import CartItem

    rows = (
        (await db.execute(select(CartItem).where(CartItem.user_id == user.id))).scalars().all()
    )
    for row in rows:
        await db.delete(row)
    await db.commit()
    return StandardResponse(message="Cart cleared", data=user.id)


@router.post("/cart/merge", response_model=list[CartItemRead])
async def merge_cart(
    payload: CartMergeRequest, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> list:
    """Merge a guest/local cart into the server cart on login. Unknown
    products are skipped; quantities add up (capped). Returns the full cart."""
    from backend.app.models.modit import CartItem

    seen_rows: dict[tuple[str, str, str], CartItem] = {}
    for item in payload.items[:100]:
        try:
            await _require_cart_product(db, item.product_id)
        except HTTPException:
            continue
        key = _cart_variant_key(item.variant_key)
        shade_key = _cart_shade_key(item.shade)
        tuple_key = (item.product_id, key, shade_key)
        row = seen_rows.get(tuple_key)
        if row is None:
            row = await _get_cart_row(db, user.id, item.product_id, key, shade_key)
        if row is None:
            row = CartItem(
                user_id=user.id,
                product_id=item.product_id,
                variant_key=key,
                shade=shade_key,
                quantity=min(float(item.quantity), 99999.0),
            )
            db.add(row)
        else:
            row.quantity = min(float(row.quantity or 0) + float(item.quantity), 99999.0)
        seen_rows[tuple_key] = row
    await db.commit()
    rows = (
        (
            await db.execute(
                select(CartItem).where(CartItem.user_id == user.id).order_by(CartItem.created_at)
            )
        )
        .scalars()
        .all()
    )
    return [CartItemRead.model_validate(r) for r in rows]
