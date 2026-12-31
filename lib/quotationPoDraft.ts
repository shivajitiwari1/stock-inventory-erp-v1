export interface PoProject { id: string; name: string; status: string }
export interface PoWarehouse { id: string; name: string; projectId?: string | null; status?: string; shared?: boolean | number | string }

export function eligiblePoWarehouses(projectId: string, projects: PoProject[], warehouses: PoWarehouse[]) {
  if (!projects.some(p => p.id === projectId && p.status === 'ACTIVE')) return [];
  return warehouses.filter(w => (w.status ?? 'ACTIVE') === 'ACTIVE' &&
    (w.projectId === projectId || w.shared === true || Number(w.shared) === 1));
}

/** Preserve the source RFQ project; require explicit selection for legacy unclassified RFQs. */
export function quotationPoPayload(quotationId: string, rfqProjectId: string | null, projectId: string, warehouseId: string, projects: PoProject[], warehouses: PoWarehouse[]) {
  const selectedProject = rfqProjectId || projectId;
  if (!quotationId || !eligiblePoWarehouses(selectedProject, projects, warehouses).some(w => w.id === warehouseId)) return null;
  return { quotationId, projectId: selectedProject, warehouseId };
}
