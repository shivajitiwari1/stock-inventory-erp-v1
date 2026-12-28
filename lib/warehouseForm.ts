/** The warehouse form is a write DTO, not a copy of the server's database row. */
export interface WarehouseFormValues {
  name: string;
  code: string;
  projectId: string;
  warehouseType: string;
  location: string;
  manager: string;
  address: string;
  capacity: number;
  capacityUnit: string;
  capacityMode: string;
  warningThreshold: number;
  enforcement: string;
  binTracking: number;
  status: string;
}

export function warehouseFormValues(
  warehouse?: Partial<{ [K in keyof WarehouseFormValues]: WarehouseFormValues[K] | null }> | null,
  defaultProjectId = '',
): WarehouseFormValues {
  // Explicit allowlist: in particular never send companyId, tenantId, portal,
  // database, id, projectName, or server-computed capacity/usage fields.
  return {
    name: warehouse?.name ?? '',
    code: warehouse?.code ?? '',
    projectId: warehouse ? (warehouse.projectId ?? '') : defaultProjectId,
    warehouseType: warehouse?.warehouseType ?? 'MAIN',
    location: warehouse?.location ?? '',
    manager: warehouse?.manager ?? '',
    address: warehouse?.address ?? '',
    capacity: Number(warehouse?.capacity ?? 0),
    capacityUnit: warehouse?.capacityUnit ?? 'UNITS',
    capacityMode: warehouse?.capacityMode ?? 'QUANTITY',
    warningThreshold: Number(warehouse?.warningThreshold ?? 80),
    enforcement: warehouse?.enforcement ?? 'WARN',
    binTracking: Number(warehouse?.binTracking ?? 0) === 1 ? 1 : 0,
    status: warehouse?.status ?? 'ACTIVE',
  };
}
