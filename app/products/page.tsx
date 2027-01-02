'use client';
import PageLoader from '@/components/PageLoader';

import { useEffect, useState } from 'react';
import { FiPlus, FiEdit, FiTrash2, FiSearch, FiX, FiLoader, FiPackage, FiLayers } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

interface Product {
  id: string;
  name: string;
  category?: string;
  categoryId?: string;
  description: string;
  unitType: string;
  price: number;
  quantity?: number;
  image: string;
  minQuantity: number;
  supplierId?: string;
  supplierName?: string;
  hsnCode?: string;
  createdAt: string;
  updatedAt: string;
}

type Inventory = { productId: string; availableQuantity: number | string };
type Option = { id: string; name: string; status?: string; projectName?: string };
type CategoryOption = { id: string; name: string; status?: string };
type UomOption = { id: string; code?: string; name: string; status?: string };

export default function ProductsPage() {
  const { canDo } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<Inventory[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [uoms, setUoms] = useState<UomOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const fetchData = async () => {
    try {
      const [prodRes, invRes, whRes, suppRes, catRes, uomRes] = await Promise.all([
        fetch('/api/products'),
        fetch('/api/inventory'),
        fetch('/api/warehouses'),
        fetch('/api/suppliers'),
        fetch('/api/masters/categories'),
        fetch('/api/masters/uoms'),
      ]);
      if ([prodRes, invRes, whRes, suppRes].some(r => !r.ok)) throw new Error('Failed to load product data');
      const [prodData, invData, whData, suppData, catData, uomData] = await Promise.all([
        prodRes.json(), invRes.json(), whRes.json(), suppRes.json(),
        catRes.ok ? catRes.json() : Promise.resolve([]),
        uomRes.ok ? uomRes.json() : Promise.resolve([]),
      ]);
      setProducts(prodData || []);
      setInventory(invData || []);
      setWarehouses(whData || []);
      setSuppliers(suppData.suppliers || suppData || []);
      setCategories(Array.isArray(catData) ? catData : (catData?.categories || []));
      setUoms(Array.isArray(uomData) ? uomData : (uomData?.uoms || []));
    } catch (error) {
      console.error('Failed to fetch data:', error);
      setError('Failed to load products. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      await fetchData();
    })();
  }, []);

  const getAvailableQty = (productId: string) => {
    const rows = inventory.filter((i) => i.productId === productId);
    return rows.reduce((s, i) => s + Number(i.availableQuantity ?? 0), 0);
  };

  const getStockStatus = (product: Product) => {
    const available = getAvailableQty(product.id);
    if (available === 0) return 'out';
    if (product.minQuantity > 0 && available <= product.minQuantity) return 'low';
    return 'healthy';
  };

  const stockRank: Record<string, number> = { out: 0, low: 1, healthy: 2 };
  const getSortValue = (product: Product, key: string): unknown => {
    if (key === 'stock') return stockRank[getStockStatus(product)] ?? 9;
    if (key === 'availableQty') return getAvailableQty(product.id);
    return product[key as keyof Product];
  };

  const filteredProducts = products
    .filter(product => {
      const q = searchTerm.toLowerCase();
      return (
        product.name.toLowerCase().includes(q) ||
        (product.category || '').toLowerCase().includes(q) ||
        (product.supplierName || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (!sortKey) return 0;
      const av = getSortValue(a, sortKey), bv = getSortValue(b, sortKey);
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) return;
    setError(null);
    setDeletingId(id);
    const previous = products;
    const updated = products.filter(p => p.id !== id);
    setProducts(updated);
    try {
      const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete product.');
      }
    } catch (error) {
      setProducts(previous);
      setError(error instanceof Error ? error.message : 'Failed to delete. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiPackage className="h-3.5 w-3.5" /> Catalog Management</p>
          <h1 className="erp-page-title">Product Management</h1>
          <p className="erp-page-sub">Manage your product catalog, pricing and stock health at a glance.</p>
        </div>
        {canDo('products', 'add') && (
          <Button onClick={() => setShowAddModal(true)} className="shrink-0">
            <FiPlus className="h-4 w-4" />
            Add Product
          </Button>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="h-4 w-4" />
          </button>
        </div>
      )}
      {success && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-400/25 dark:bg-green-500/10 dark:text-green-300">
          <span>{success}</span>
          <button aria-label="Close" onClick={() => setSuccess(null)} className="shrink-0 text-green-600 hover:text-green-800">
            <FiX className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input
            type="text"
            placeholder="Search products..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
        {searchTerm && (
          <button onClick={() => setSearchTerm('')} className="erp-chip" style={{ cursor: 'pointer' }}>
            <FiX className="h-3.5 w-3.5" /> Clear search
          </button>
        )}
        <span className="erp-chip"><strong>{filteredProducts.length}</strong> of {products.length} products</span>
      </div>

      {/* Products Table */}
      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Products</h2>
            <p className="erp-panel-sub">Manage pricing, suppliers and stock thresholds</p>
          </div>
          <span className="erp-chip"><FiLayers className="h-3.5 w-3.5" /> <strong>{suppliers.length}</strong> suppliers</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr>
                <th onClick={() => handleSort('name')} className="cursor-pointer select-none px-5 py-3.5">
                  Product {sortKey === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('category')} className="hidden cursor-pointer select-none px-5 py-3.5 md:table-cell">
                  Category {sortKey === 'category' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('hsnCode')} className="hidden cursor-pointer select-none px-5 py-3.5 lg:table-cell">
                  HSN {sortKey === 'hsnCode' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('supplierName')} className="hidden cursor-pointer select-none px-5 py-3.5 lg:table-cell">
                  Supplier {sortKey === 'supplierName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('price')} className="hidden cursor-pointer select-none px-5 py-3.5 text-center md:table-cell">
                  Price {sortKey === 'price' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('availableQty')} className="cursor-pointer select-none px-5 py-3.5 text-center">
                  Stock Qty {sortKey === 'availableQty' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('minQuantity')} className="hidden cursor-pointer select-none px-5 py-3.5 text-center lg:table-cell">
                  Min Qty {sortKey === 'minQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th onClick={() => handleSort('stock')} className="cursor-pointer select-none px-5 py-3.5 text-center">
                  Status {sortKey === 'stock' ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
                <th className="px-5 py-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-6 py-4">
                    <EmptyState
                      icon={<FiPackage className="h-5 w-5" />}
                      title={products.length === 0 ? 'No products yet' : 'No products found'}
                      description={products.length === 0 ? 'Add your first product to start tracking catalog stock.' : 'Try adjusting your search or add a new product.'}
                    />
                  </td>
                </tr>
              )}
              {filteredProducts.map((product, idx) => {
                const s = getStockStatus(product);
                return (
                  <tr key={product.id}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-blue-500/15 bg-blue-500/10 text-sm font-bold"
                          style={{ color: ['#2563eb', '#7c3aed', '#0891b2', '#059669'][idx % 4] }}
                        >
                          {product.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-gray-900 dark:text-slate-100">{product.name}</div>
                          <div className="truncate text-[11px] text-gray-400 dark:text-slate-500">ID: {product.id}{product.description ? ` · ${product.description}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-5 py-4 text-sm text-gray-600 dark:text-slate-300 md:table-cell">{product.category || '—'}</td>
                    <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 lg:table-cell">{product.hsnCode || '—'}</td>
                    <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 lg:table-cell">{product.supplierName || '—'}</td>
                    <td className="hidden px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100 md:table-cell">₹{(product.price || 0).toFixed(2)}</td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{getAvailableQty(product.id)}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 lg:table-cell">{product.minQuantity || 0}</td>
                    <td className="px-5 py-4 text-center">
                      <span className={`erp-pill ${s === 'out' ? 'erp-pill-bad' : s === 'low' ? 'erp-pill-warn' : 'erp-pill-good'}`}>
                        {s === 'out' ? 'Out of Stock' : s === 'low' ? 'Low Stock' : 'In Stock'}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        {canDo('products', 'edit') && (
                          <button onClick={() => setEditingProduct(product)} className="erp-icon-btn info" title="Edit product">
                            <FiEdit className="h-4 w-4" />
                          </button>
                        )}
                        {canDo('products', 'delete') && (
                          <button
                            onClick={() => handleDelete(product.id)}
                            disabled={!!deletingId}
                            className="erp-icon-btn danger"
                            title="Delete product"
                          >
                            {deletingId === product.id
                              ? <FiLoader className="h-4 w-4 animate-spin" />
                              : <FiTrash2 className="h-4 w-4" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(showAddModal || editingProduct) && (
          <ProductModal
            product={editingProduct}
            warehouses={warehouses.filter(w => w.status === 'ACTIVE')}
            suppliers={suppliers.filter(s => s.status !== 'INACTIVE')}
            categories={categories.filter(c => c.status !== 'INACTIVE')}
            uoms={uoms.filter(u => u.status !== 'INACTIVE')}
            onClose={() => { setShowAddModal(false); setEditingProduct(null); }}
            onSave={saved => {
              const isNew = !editingProduct;
              setProducts(prev => {
                const updated = isNew
                  ? [...prev, saved]
                  : prev.map(i => i.id === saved.id ? saved : i);
                return updated;
              });
              setSuccess(isNew ? 'Product added successfully.' : 'Product updated successfully.');
              window.setTimeout(() => setSuccess(null), 4000);
              fetchData();
              setShowAddModal(false);
              setEditingProduct(null);
            }}
          />
      )}
    </div>
  );
}

function ProductModal({ product, warehouses, suppliers, categories, uoms, onClose, onSave }: {
  product?: Product | null;
  warehouses: Option[];
  suppliers: Option[];
  categories: CategoryOption[];
  uoms: UomOption[];
  onClose: () => void;
  onSave: (p: Product) => void;
}) {
  const matchedCategoryId = product?.categoryId
    || categories.find(c => c.name === product?.category)?.id
    || '';
  const [formData, setFormData] = useState({
    name: product?.name || '',
    category: product?.category || '',
    categoryId: matchedCategoryId,
    description: product?.description || '',
    unitType: product?.unitType || 'PCS',
    price: product ? product.price.toString() : '',
    minQuantity: product?.minQuantity ? product.minQuantity.toString() : '',
    supplierId: product?.supplierId || '',
    supplierName: product?.supplierName || '',
    hsnCode: product?.hsnCode || '',
    openingQuantity: '',
  });
  const [warehouseId, setWarehouseId] = useState('');
  const [saving, setSaving] = useState(false);

  const setSupplier = (id: string) => {
    const s = suppliers.find(s => s.id === id);
    setFormData(f => ({ ...f, supplierId: id, supplierName: s?.name || '' }));
  };

  const setCategory = (id: string) => {
    const c = categories.find(c => c.id === id);
    setFormData(f => ({ ...f, categoryId: id, category: c?.name || '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const openingQuantity = Number(formData.openingQuantity || 0);
    if (!product && openingQuantity > 0 && !warehouseId) {
      window.alert('Please select a warehouse before entering an opening quantity.');
      return;
    }
    setSaving(true);
    try {
      const url = product ? `/api/products/${product.id}` : '/api/products';
      const method = product ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          price: parseFloat(formData.price) || 0,
          minQuantity: parseInt(formData.minQuantity) || 0,
          warehouseId: warehouseId || undefined,
          openingQuantity: product ? undefined : openingQuantity,
        }),
      });
      if (response.ok) onSave(await response.json());
      else { const data = await response.json().catch(() => ({})); setErrorModal(data.error || 'Failed to save product. Please try again.'); }
    } catch (error) {
      console.error('Failed to save product:', error);
      setErrorModal('Failed to save product. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100";

  const [modalError, setErrorModal] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-gray-200 dark:border-slate-700 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-slate-700">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">{product ? 'Edit Product' : 'Add Product'}</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto max-h-[70vh]">
          {modalError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
              {modalError}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Category *</label>
              <select aria-label="Category"
                value={formData.categoryId}
                onChange={e => setCategory(e.target.value)}
                className={inputCls}
                required={categories.length > 0}
              >
                <option value="">{categories.length > 0 ? 'Select Category' : 'No categories available'}</option>
                {formData.categoryId && !categories.some(c => c.id === formData.categoryId) && formData.category && (
                  <option value={formData.categoryId}>{formData.category} (Inactive)</option>
                )}
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {categories.length === 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                  No categories found. Add categories in Masters to enable selection.
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Name *</label>
              <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })}
                className={inputCls} required placeholder="Product name" />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Supplier</label>
              <select aria-label="Supplier" value={formData.supplierId} onChange={e => setSupplier(e.target.value)} className={inputCls}>
                <option value="">Select Supplier (optional)</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Unit Type</label>
                <select aria-label="Unit type" value={formData.unitType} onChange={e => setFormData({ ...formData, unitType: e.target.value })}
                  className={inputCls}>
                  <option value="">Select Unit</option>
                  {formData.unitType && !uoms.some(u => (u.code || u.name) === formData.unitType) && (
                    <option value={formData.unitType}>{formData.unitType}</option>
                  )}
                  {(uoms.length > 0 ? uoms : [
                    { id: 'PCS', code: 'PCS', name: 'PCS' },
                    { id: 'KG', code: 'KG', name: 'KG' },
                    { id: 'BOX', code: 'BOX', name: 'BOX' },
                    { id: 'LTR', code: 'LTR', name: 'LTR' },
                    { id: 'MTR', code: 'MTR', name: 'MTR' },
                    { id: 'BAG', code: 'BAG', name: 'BAG' },
                    { id: 'TON', code: 'TON', name: 'TON' },
                  ]).map(u => {
                    const val = u.code || u.name;
                    return <option key={u.id} value={val}>{u.code ? `${u.code}${u.name && u.name !== u.code ? ` - ${u.name}` : ''}` : u.name}</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Min Quantity Alert</label>
                <input type="number" min="0" value={formData.minQuantity}
                  onChange={e => setFormData({ ...formData, minQuantity: e.target.value })}
                  className={inputCls} placeholder="e.g. 10" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">HSN Code (goods)</label>
              <input type="text" value={formData.hsnCode ?? ''} onChange={e => setFormData({ ...formData, hsnCode: e.target.value })}
                className={inputCls} placeholder="e.g. 7318" />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Price in Single Unit (₹)</label>
              <input type="number" step="0.01" min="0" value={formData.price}
                onChange={e => setFormData({ ...formData, price: e.target.value })}
                className={inputCls} placeholder="e.g. 500.00" />
            </div>

            {!product && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Warehouse</label>
                  <select aria-label="Warehouse" value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className={inputCls}>
                    <option value="">All Warehouses</option>
                    {warehouses.map(w => <option key={w.id} value={w.id}>{w.projectName ? `${w.projectName} — ${w.name}` : w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Product Quantity</label>
                  <input type="number" min="0" step="0.0001" value={formData.openingQuantity}
                    onChange={e => setFormData({ ...formData, openingQuantity: e.target.value })}
                    className={inputCls} placeholder="e.g. 100" />
                  <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1">Initial opening stock (add-product only). For changes later, use Inventory/Stock Management.</p>
                </div>
              </div>
            )}

            {product && (
              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg px-3 py-2.5 text-xs text-blue-700 dark:text-blue-300">
                Product quantity is not editable here. To update stock, go to{' '}
                <a href="/stock-management" className="font-semibold underline hover:text-blue-900 dark:hover:text-blue-200">Stock Management</a>
                {' '}or{' '}
                <a href="/stock-adjustment" className="font-semibold underline hover:text-blue-900 dark:hover:text-blue-200">Stock Adjustment</a>.
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Description</label>
              <textarea value={formData.description ?? ''} onChange={e => setFormData({ ...formData, description: e.target.value })}
                className={inputCls} rows={3} placeholder="Optional description" />
            </div>

            <div className="flex space-x-3 pt-2">
              <button type="submit" disabled={saving}
                className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700 font-medium disabled:opacity-50">
                {saving ? 'Saving...' : product ? 'Update Product' : 'Add Product'}
              </button>
              <button type="button" onClick={onClose}
                className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2.5 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600 font-medium">
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
