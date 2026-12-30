/** Resolve a product's optional category reference without trusting a submitted label.
 * Legacy free-text categories remain supported when no master reference is supplied.
 */
type CategoryRow = { id: string; name: string; status: string };
type CategoryState = { category?: unknown; categoryId?: unknown };
type CategoryLookup = (id: string) => Promise<CategoryRow | undefined>;

export async function resolveProductCategory(
  body: CategoryState,
  previous: CategoryState,
  findInCompany: CategoryLookup,
): Promise<{ category: string; categoryId: string | null }> {
  const invalid = (message: string): never => { throw Object.assign(new Error(message), { status: 400 }); };
  const priorId = typeof previous.categoryId === 'string' && previous.categoryId ? previous.categoryId : null;
  const priorName = typeof previous.category === 'string' ? previous.category : '';
  if (body.category !== undefined && body.category !== null && typeof body.category !== 'string') invalid('Invalid category name');
  if (body.categoryId === undefined && priorId) {
    if (body.category != null && body.category !== priorName) invalid('Select a category to change its name');
    return { categoryId: priorId, category: priorName };
  }
  if (body.categoryId !== undefined && body.categoryId !== null && typeof body.categoryId !== 'string') invalid('Invalid category');
  const id = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
  if (!id) return { categoryId: null, category: typeof body.category === 'string' ? body.category : priorName };
  const row = await findInCompany(id);
  if (!row || (row.status !== 'ACTIVE' && row.id !== priorId)) return invalid('Select an active category belonging to this company');
  return { categoryId: row.id, category: row.name };
}
