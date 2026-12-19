import RegisterReport from '@/components/RegisterReport';

export default function StockValuationPage() {
  return (
    <RegisterReport
      kind="valuation"
      title="Stock Valuation"
      subtitle="Provisional valuation of current balances (product price basis)"
      columns={[
        { key: 'productName', label: 'Product' },
        { key: 'unit', label: 'Unit' },
        { key: 'availableQuantity', label: 'Available', align: 'right' },
        { key: 'reservedQuantity', label: 'Reserved', align: 'right' },
        { key: 'damagedQuantity', label: 'Damaged', align: 'right' },
        { key: 'totalQuantity', label: 'Total', align: 'right' },
        { key: 'unitPrice', label: 'Unit price (₹)', align: 'right' },
        { key: 'totalValue', label: 'Value (₹)', align: 'right' },
      ]}
      totalColumns={[
        { key: 'lineCount', label: 'Lines' },
        { key: 'totalValue', label: 'Total value (₹)' },
      ]}
    />
  );
}
