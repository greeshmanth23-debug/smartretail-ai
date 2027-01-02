from datetime import datetime, timedelta, timezone
from db import get_db


def _to_naive_utc(dt):
    if not isinstance(dt, datetime):
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _format_date(dt):
    parsed = _to_naive_utc(dt)
    return parsed.strftime("%Y-%m-%d") if parsed else None


def _get_doc_time(doc):
    created = _to_naive_utc(doc.get("createdAt"))
    if created:
        return created
    oid = doc.get("_id")
    if hasattr(oid, "generation_time"):
        return _to_naive_utc(oid.generation_time)
    return None


def build_shop_tools(userid: str) -> list:
    """Create read-only Genie tools locked to a single shop's userid."""

    def get_shop_info() -> dict:
        """Get the current shopkeeper's name, shop name, and email."""
        db = get_db()
        user = db["users"].find_one({"userid": userid}, {"_id": 0, "password": 0})
        if not user:
            return {"error": "Shop user not found"}
        return {
            "username": user.get("username", ""),
            "shopname": user.get("shopname", ""),
            "email": user.get("email", ""),
            "mobilenumber": user.get("mobilenumber", ""),
        }

    def get_inventory(category: str = "", search: str = "") -> dict:
        """Get all products in the shop, optionally filtered by category or product name."""
        db = get_db()
        products = list(db["products"].find({"userid": userid}))
        cat_filter = category.strip().lower()
        search_filter = search.strip().lower()

        items = []
        total_stock_value = 0.0

        for p in products:
            p_cat = (p.get("category") or "").lower()
            p_name = p.get("productname") or ""
            if cat_filter and cat_filter not in p_cat:
                continue
            if search_filter and search_filter not in p_name.lower():
                continue

            qty = int(p.get("quantity") or 0)
            price = float(p.get("price") or 0)
            cost = float(p.get("purchase_cost") or 0)
            total_stock_value += qty * cost

            items.append({
                "productname": p_name,
                "category": p.get("category") or "other",
                "quantity": qty,
                "selling_price": price,
                "purchase_cost": cost,
                "expiry_date": _format_date(p.get("expirydate")),
                "restocked_date": _format_date(p.get("restocked")),
            })

        return {
            "total_matching_products": len(items),
            "total_inventory_cost_value": round(total_stock_value, 2),
            "products": items,
        }

    def get_low_stock_and_expiring_products(
        low_stock_threshold: int = 5,
        days_ahead: int = 7,
    ) -> dict:
        """Find out-of-stock items, low-stock items, expired items, and items expiring soon."""
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        cutoff = now + timedelta(days=days_ahead)
        db = get_db()
        products = list(db["products"].find({"userid": userid}))

        out_of_stock = []
        low_stock = []
        expired = []
        expiring_soon = []

        for p in products:
            name = p.get("productname") or "Unknown"
            qty = int(p.get("quantity") or 0)
            exp = _to_naive_utc(p.get("expirydate"))
            exp_str = _format_date(exp)

            if qty <= 0:
                out_of_stock.append({"productname": name, "quantity": qty})
            elif qty <= low_stock_threshold:
                low_stock.append({"productname": name, "quantity": qty})

            if exp:
                if exp < now:
                    expired.append({"productname": name, "quantity": qty, "expiry_date": exp_str})
                elif exp <= cutoff:
                    expiring_soon.append({"productname": name, "quantity": qty, "expiry_date": exp_str})

        return {
            "as_of_date": now.strftime("%Y-%m-%d"),
            "low_stock_threshold": low_stock_threshold,
            "days_ahead": days_ahead,
            "out_of_stock": out_of_stock,
            "low_stock": low_stock,
            "expired": expired,
            "expiring_soon": expiring_soon,
        }

    def get_sales_and_profit_summary(days: int = 30) -> dict:
        """Get bills, total sales revenue, purchase cost, estimated profit, today's sales, and top-selling products."""
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        today_str = datetime.now().strftime("%Y-%m-%d")
        since = now - timedelta(days=days)
        db = get_db()

        products = list(db["products"].find({"userid": userid}))
        cost_by_pid = {
            p.get("productid"): float(p.get("purchase_cost") or 0)
            for p in products
            if p.get("productid")
        }

        customers = list(db["customers"].find({"userid": userid}))
        customer_by_id = {
            c.get("customerid"): c.get("customername")
            for c in customers
            if c.get("customerid")
        }

        bills = list(db["bills"].find({"userid": userid}))
        period_bills = []
        total_revenue = 0.0
        total_cost = 0.0
        today_sales = 0.0
        today_bill_count = 0
        product_stats = {}

        for bill in bills:
            bill_dt = _get_doc_time(bill)
            if bill_dt and bill_dt < since:
                continue

            bill_total = float(bill.get("total") or 0)
            total_revenue += bill_total

            bill_date_local = (
                bill.get("createdAt").astimezone().strftime("%Y-%m-%d")
                if isinstance(bill.get("createdAt"), datetime) and bill.get("createdAt").tzinfo
                else _format_date(bill_dt)
            )
            if bill_date_local == today_str:
                today_sales += bill_total
                today_bill_count += 1

            cart_summary = []
            for item in bill.get("cart") or []:
                pid = item.get("productid")
                pname = item.get("productname") or "Unknown"
                count = int(item.get("count") or 0)
                unit_price = float(item.get("productprice") or item.get("price") or 0)
                unit_cost = cost_by_pid.get(pid, 0.0)

                total_cost += unit_cost * count
                cart_summary.append(f"{pname} (x{count})")

                stat = product_stats.setdefault(
                    pname,
                    {"productname": pname, "units_sold": 0, "revenue": 0.0, "cost": 0.0},
                )
                stat["units_sold"] += count
                stat["revenue"] += unit_price * count
                stat["cost"] += unit_cost * count

            cust_id = bill.get("customerid")
            cust_name = "Walk in" if not cust_id or cust_id == "none" else customer_by_id.get(cust_id, "Walk in")
            period_bills.append({
                "billno": bill.get("billno"),
                "date": _format_date(bill_dt),
                "customer": cust_name,
                "items": cart_summary,
                "total": round(bill_total, 2),
            })

        top_products = sorted(
            [
                {
                    "productname": s["productname"],
                    "units_sold": s["units_sold"],
                    "revenue": round(s["revenue"], 2),
                    "estimated_profit": round(s["revenue"] - s["cost"], 2),
                }
                for s in product_stats.values()
            ],
            key=lambda x: x["units_sold"],
            reverse=True,
        )[:10]

        recent_bills = sorted(
            period_bills,
            key=lambda b: (b["date"] or "", b["billno"] or 0),
            reverse=True,
        )[:10]

        return {
            "period_days": days,
            "today_date": today_str,
            "today_bills": today_bill_count,
            "today_sales": round(today_sales, 2),
            "total_bills": len(period_bills),
            "total_revenue": round(total_revenue, 2),
            "total_cost": round(total_cost, 2),
            "estimated_profit": round(total_revenue - total_cost, 2),
            "top_selling_products": top_products,
            "recent_bills": recent_bills,
        }

    def get_customers_summary(search: str = "") -> dict:
        """Get registered customers along with how many bills and total amount each spent."""
        db = get_db()
        customers = list(db["customers"].find({"userid": userid}))
        bills = list(db["bills"].find({"userid": userid}))

        bills_by_cust = {}
        spend_by_cust = {}
        for bill in bills:
            cid = bill.get("customerid")
            if cid and cid != "none":
                bills_by_cust[cid] = bills_by_cust.get(cid, 0) + 1
                spend_by_cust[cid] = spend_by_cust.get(cid, 0.0) + float(bill.get("total") or 0)

        query = search.strip().lower()
        result = []
        for c in customers:
            cname = c.get("customername") or ""
            cphone = c.get("customerphone") or ""
            if query and query not in cname.lower() and query not in cphone.lower():
                continue
            cid = c.get("customerid")
            result.append({
                "customername": cname,
                "customerphone": cphone,
                "bill_count": bills_by_cust.get(cid, 0),
                "total_spent": round(spend_by_cust.get(cid, 0.0), 2),
            })

        return {
            "total_customers": len(result),
            "customers": result,
        }

    return [
        get_shop_info,
        get_inventory,
        get_low_stock_and_expiring_products,
        get_sales_and_profit_summary,
        get_customers_summary,
    ]
