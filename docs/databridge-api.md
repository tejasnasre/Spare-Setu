# DataBridge Backend API Integration

DataBridge (the Windows desktop Excel inventory sync client in `DataBridge/`) connects to the Spare Setu backend via Better Auth (`/api/auth/*`) and the business-scoped `/v1/inventory/*` endpoints.

The full endpoint specification, auth/session transport rules, role permissions, and field-by-field mapping to `inventory_item` (`backend/src/db/schema/domain.ts`) are maintained in:

- [DataBridge/API_ENDPOINTS.md](../DataBridge/API_ENDPOINTS.md)

> **Note:** Endpoints are currently documented for review prior to wiring live HTTP requests in `DataBridge/services/`.
