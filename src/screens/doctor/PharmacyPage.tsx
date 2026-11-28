'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, Pencil, Plus, ShoppingCart, X } from 'lucide-react';
import { ClinicShell } from '../../components/ClinicShell';
import { api, extractErrorMessage } from '../../lib/api';
import type {
  InventoryTransactionRecord,
  InventoryTxType,
  MedicineRecord,
  PatientBasic,
  PaymentMethod,
  PharmacySaleRecord,
} from '../../shared/types';

interface PharmacyAlerts {
  lowStockCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  lowStockAlerts?: MedicineRecord[];
  expiredMedicines?: MedicineRecord[];
  expiringSoon?: MedicineRecord[];
}

type InventoryFilter = 'ALL' | 'LOW_STOCK' | 'EXPIRING_SOON' | 'EXPIRED';

const EMPTY_MED_FORM = {
  name: '',
  genericName: '',
  manufacturer: '',
  batchNumber: '',
  purchasePrice: '',
  sellingPrice: '',
  availableStock: '',
  minimumStock: '15',
  expiryDate: '',
  supplierName: '',
  supplierContact: '',
  unit: 'Strips',
};

export function PharmacyPage() {
  const [tab, setTab] = useState<'inventory' | 'sales' | 'ledger'>('inventory');
  const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>('ALL');
  const [medicines, setMedicines] = useState<MedicineRecord[]>([]);
  const [alerts, setAlerts] = useState<PharmacyAlerts>({ lowStockCount: 0, expiredCount: 0, expiringSoonCount: 0 });
  const [sales, setSales] = useState<PharmacySaleRecord[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransactionRecord[]>([]);
  const [patients, setPatients] = useState<PatientBasic[]>([]);
  const [search, setSearch] = useState('');
  const [salesPeriod, setSalesPeriod] = useState<'all' | 'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit Medicine Modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicineRecord | null>(null);
  const [medForm, setMedForm] = useState(EMPTY_MED_FORM);

  // Stock Adjustment Modal
  const [stockMed, setStockMed] = useState<MedicineRecord | null>(null);
  const [stockType, setStockType] = useState<InventoryTxType>('STOCK_IN');
  const [stockQty, setStockQty] = useState('10');
  const [stockNotes, setStockNotes] = useState('');

  // Sale Modal
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleMedId, setSaleMedId] = useState('');
  const [salePatientId, setSalePatientId] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleMethod, setSaleMethod] = useState<PaymentMethod>('CASH');

  const getSalesRange = (period: typeof salesPeriod): { from?: string; to?: string } => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (period === 'daily') return { from: today, to: today };
    if (period === 'weekly') return { from: new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10), to: today };
    if (period === 'monthly') return { from: `${today.slice(0, 7)}-01`, to: today };
    if (period === 'yearly') return { from: `${today.slice(0, 4)}-01-01`, to: today };
    return {};
  };

  const loadAll = useCallback(async () => {
    try {
      const range = getSalesRange(salesPeriod);
      const salesQs = new URLSearchParams();
      if (range.from) salesQs.set('fromDate', range.from);
      if (range.to) salesQs.set('toDate', range.to);

      const [medRes, salesRes, txRes, patRes] = await Promise.all([
        api.get(`/pharmacy/medicines?search=${encodeURIComponent(search)}`),
        api.get(`/pharmacy/sales?${salesQs.toString()}`),
        api.get('/pharmacy/transactions'),
        api.get('/patients'),
      ]);

      setMedicines(medRes.data.medicines || []);
      setAlerts(medRes.data.alerts || { lowStockCount: 0, expiredCount: 0, expiringSoonCount: 0 });
      setSales(salesRes.data.sales || []);
      setTransactions(txRes.data.transactions || []);
      setPatients(patRes.data.patients || []);
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to load pharmacy data') });
    } finally {
      setLoading(false);
    }
  }, [search, salesPeriod]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openAddModal = () => {
    setEditingMed(null);
    setMedForm(EMPTY_MED_FORM);
    setMedModalOpen(true);
  };

  const openEditModal = (m: MedicineRecord) => {
    setEditingMed(m);
    setMedForm({
      name: m.name,
      genericName: m.genericName || '',
      manufacturer: m.manufacturer,
      batchNumber: m.batchNumber,
      purchasePrice: String(m.purchasePrice),
      sellingPrice: String(m.sellingPrice),
      availableStock: String(m.availableStock),
      minimumStock: String(m.minimumStock),
      expiryDate: m.expiryDate,
      supplierName: m.supplierName,
      supplierContact: m.supplierContact || '',
      unit: m.unit,
    });
    setMedModalOpen(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const payload = {
        name: medForm.name,
        genericName: medForm.genericName || undefined,
        manufacturer: medForm.manufacturer,
        batchNumber: medForm.batchNumber,
        purchasePrice: Number(medForm.purchasePrice),
        sellingPrice: Number(medForm.sellingPrice),
        availableStock: Number(medForm.availableStock),
        minimumStock: Number(medForm.minimumStock),
        expiryDate: medForm.expiryDate,
        supplierName: medForm.supplierName,
        supplierContact: medForm.supplierContact || undefined,
        unit: medForm.unit,
      };
      if (editingMed) {
        await api.patch(`/pharmacy/medicines/${editingMed.id}`, payload);
        setFeedback({ type: 'success', text: `Updated ${medForm.name} in inventory.` });
      } else {
        await api.post('/pharmacy/medicines', payload);
        setFeedback({ type: 'success', text: 'Medicine added to inventory.' });
      }
      setMedModalOpen(false);
      setEditingMed(null);
      setMedForm(EMPTY_MED_FORM);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to save medicine') });
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockMed) return;
    setFeedback(null);
    try {
      await api.post(`/pharmacy/medicines/${stockMed.id}/stock`, {
        type: stockType,
        quantity: Number(stockQty),
        notes: stockNotes,
      });
      setStockMed(null);
      setStockNotes('');
      setFeedback({ type: 'success', text: 'Stock updated and recorded in transaction ledger.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Stock adjustment failed') });
    }
  };

  const selectedSaleMed = medicines.find((m) => m.id === saleMedId) || null;
  const parsedSaleQty = Math.max(0, Number(saleQty) || 0);
  const saleExceedsStock = Boolean(selectedSaleMed && parsedSaleQty > selectedSaleMed.availableStock);

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saleExceedsStock) return;
    setFeedback(null);
    try {
      await api.post('/pharmacy/sales', {
        medicineId: saleMedId,
        patientId: salePatientId || undefined,
        quantity: parsedSaleQty,
        paymentMethod: saleMethod,
      });
      setSaleOpen(false);
      setSaleQty('1');
      setFeedback({ type: 'success', text: 'Pharmacy sale recorded and stock updated.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: extractErrorMessage(err, 'Failed to record pharmacy sale') });
    }
  };

  const totalSalesAmount = sales.reduce((s, r) => s + r.totalAmount, 0);
  const todayStr = new Date().toISOString().slice(0, 10);

  const lowStockIds = new Set((alerts.lowStockAlerts || []).map((m) => m.id));
  const expiringIds = new Set((alerts.expiringSoon || []).map((m) => m.id));
  const expiredIds = new Set((alerts.expiredMedicines || []).map((m) => m.id));

  const visibleMedicines = medicines.filter((m) => {
    if (inventoryFilter === 'LOW_STOCK') return lowStockIds.size > 0 ? lowStockIds.has(m.id) : m.availableStock <= m.minimumStock;
    if (inventoryFilter === 'EXPIRING_SOON') return expiringIds.has(m.id);
    if (inventoryFilter === 'EXPIRED') return expiredIds.size > 0 ? expiredIds.has(m.id) : m.expiryDate < todayStr;
    return true;
  });

  const toggleAlertFilter = (target: InventoryFilter) => {
    setTab('inventory');
    setInventoryFilter((prev) => (prev === target ? 'ALL' : target));
  };

  return (
    <ClinicShell title="Pharmacy & Inventory Management">
      <div className="space-y-6">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#D1FAE5] text-[#2DA77A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#E16B6B]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* Interactive Alert Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => toggleAlertFilter('LOW_STOCK')}
            className={`text-left bg-white border rounded-xl p-4 transition-colors ${
              inventoryFilter === 'LOW_STOCK' ? 'border-[#E9A23B] ring-1 ring-[#E9A23B]/30' : 'border-[#E9EEF4] hover:border-[#D6E0EC]'
            }`}
          >
            <p className="text-xs text-[#8792A2]">Low Stock Alerts</p>
            <p className="text-2xl font-semibold text-[#E9A23B] tabular-nums mt-1">{alerts.lowStockCount}</p>
            <p className="text-xs text-[#8792A2] mt-1">
              {inventoryFilter === 'LOW_STOCK' ? 'Showing low stock · Click to reset' : 'Click to filter low stock'}
            </p>
          </button>
          <button
            type="button"
            onClick={() => toggleAlertFilter('EXPIRING_SOON')}
            className={`text-left bg-white border rounded-xl p-4 transition-colors ${
              inventoryFilter === 'EXPIRING_SOON' ? 'border-[#3978C5] ring-1 ring-[#3978C5]/30' : 'border-[#E9EEF4] hover:border-[#D6E0EC]'
            }`}
          >
            <p className="text-xs text-[#8792A2]">Expiring Soon</p>
            <p className="text-2xl font-semibold text-[#3978C5] tabular-nums mt-1">{alerts.expiringSoonCount}</p>
            <p className="text-xs text-[#8792A2] mt-1">
              {inventoryFilter === 'EXPIRING_SOON' ? 'Showing expiring soon · Click to reset' : 'Within configured warning window'}
            </p>
          </button>
          <button
            type="button"
            onClick={() => toggleAlertFilter('EXPIRED')}
            className={`text-left bg-white border rounded-xl p-4 transition-colors ${
              inventoryFilter === 'EXPIRED' ? 'border-[#E16B6B] ring-1 ring-[#E16B6B]/30' : 'border-[#E9EEF4] hover:border-[#D6E0EC]'
            }`}
          >
            <p className="text-xs text-[#8792A2]">Expired Stock</p>
            <p className="text-2xl font-semibold text-[#E16B6B] tabular-nums mt-1">{alerts.expiredCount}</p>
            <p className="text-xs text-[#8792A2] mt-1">
              {inventoryFilter === 'EXPIRED' ? 'Showing expired · Click to reset' : 'Requires stock-out write-off'}
            </p>
          </button>
        </div>

        {/* Navigation & Action Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E9EEF4] rounded-lg w-fit">
            {(['inventory', 'sales', 'ledger'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  tab === t ? 'bg-[#3978C5] text-white' : 'text-[#526075] hover:text-[#253247]'
                }`}
              >
                {t === 'inventory' ? 'Inventory' : t === 'sales' ? 'Pharmacy Sales' : 'Transaction Ledger'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const firstInStock = medicines.find((m) => m.availableStock > 0) || medicines[0];
                setSaleMedId(firstInStock?.id || '');
                setSaleQty('1');
                setSaleOpen(true);
              }}
              disabled={medicines.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#64A8A0] text-white rounded-lg hover:bg-[#53948C] disabled:opacity-50 whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Record Sale</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg hover:bg-[#2F66AA] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Medicine</span>
            </button>
          </div>
        </div>

        {tab === 'inventory' && (
          <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm font-semibold text-[#253247]">Medicine Inventory</h2>
                {inventoryFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setInventoryFilter('ALL')}
                    className="px-2 py-0.5 text-[11px] font-medium bg-[#EFF6FF] text-[#3978C5] rounded-md"
                  >
                    Filter: {inventoryFilter.replace('_', ' ')} ×
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="Search medicine, batch, manufacturer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-64 px-3 py-1.5 text-xs border border-[#E9EEF4] rounded-lg focus:outline-none focus:border-[#3978C5]"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                    <th className="py-3 px-4">ID / Medicine</th>
                    <th className="py-3 px-4">Batch &amp; Expiry</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4 text-right">Purchase / Selling</th>
                    <th className="py-3 px-4 text-right">Available Stock</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF4] text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                        Loading inventory...
                      </td>
                    </tr>
                  ) : visibleMedicines.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                        No medicines match the current view.
                      </td>
                    </tr>
                  ) : (
                    visibleMedicines.map((m) => {
                      const isLow = m.availableStock <= m.minimumStock;
                      const isExpired = m.expiryDate < todayStr;
                      return (
                        <tr key={m.id} className="hover:bg-[#F7F9FC]/70">
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#253247]">{m.name}</div>
                            <div className="text-xs font-mono text-[#8792A2]">
                              {m.medicineCode} · {m.manufacturer}
                              {m.genericName ? ` (${m.genericName})` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs">
                            <div>{m.batchNumber}</div>
                            <div className={isExpired ? 'text-[#E16B6B] font-semibold' : 'text-[#8792A2]'}>
                              Exp: {m.expiryDate}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#526075]">
                            <div>{m.supplierName}</div>
                            {m.supplierContact && <div className="font-mono text-[#8792A2]">{m.supplierContact}</div>}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                            INR {m.purchasePrice.toFixed(2)} / <span className="font-semibold">INR {m.sellingPrice.toFixed(2)}</span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`font-mono tabular-nums text-xs font-semibold ${
                                isLow ? 'text-[#E9A23B]' : 'text-[#2DA77A]'
                              }`}
                            >
                              {m.availableStock} {m.unit}
                            </span>
                            {isLow && <p className="text-[11px] text-[#E9A23B]">Low (Min {m.minimumStock})</p>}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                title="Edit Medicine"
                                className="p-1.5 text-[#8792A2] hover:text-[#253247] border border-[#E9EEF4] rounded-md hover:bg-[#F7F9FC]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStockMed(m);
                                  setStockType('STOCK_IN');
                                  setStockQty('10');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#E9EEF4] rounded-md hover:bg-[#F7F9FC]"
                              >
                                <ArrowDownUp className="w-3.5 h-3.5" />
                                <span>Adjust Stock</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'sales' && (
          <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#E9EEF4] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#253247]">Pharmacy Sales Report</h2>
                <p className="text-xs text-[#8792A2] font-mono tabular-nums">
                  Total Sales: INR {totalSalesAmount.toFixed(2)} · {sales.length} transactions
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F7F9FC] border border-[#E9EEF4] rounded-lg">
                {(['daily', 'weekly', 'monthly', 'yearly', 'all'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSalesPeriod(p)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                      salesPeriod === p ? 'bg-white text-[#253247] border border-[#E9EEF4]' : 'text-[#8792A2]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                    <th className="py-3 px-4">Transaction ID</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Medicine</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF4] text-sm">
                  {sales.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-[#8792A2]">
                        No sales recorded for this period.
                      </td>
                    </tr>
                  ) : (
                    sales.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#3978C5]">{s.transactionId}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs">{s.saleDate}</td>
                        <td className="py-3 px-4 font-medium text-[#253247]">{s.medicineName}</td>
                        <td className="py-3 px-4 text-xs text-[#526075]">{s.patientName || 'Walk-in'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">{s.quantity}</td>
                        <td className="py-3 px-4 text-xs text-[#526075]">{s.paymentMethod}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                          INR {s.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'ledger' && (
          <div className="bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#E9EEF4]">
              <h2 className="text-sm font-semibold text-[#253247]">Inventory Stock Movement History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E9EEF4] bg-[#F7F9FC] text-[11px] font-semibold text-[#8792A2] uppercase tracking-wider">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Medicine</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Stock Change</th>
                    <th className="py-3 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF4] text-xs">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-[#8792A2]">
                        No stock movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#8792A2]">
                          {new Date(tx.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#253247]">{tx.medicineName}</td>
                        <td className="py-3 px-4 font-mono">{tx.type}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{tx.quantity}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {tx.previousStock} → {tx.newStock}
                        </td>
                        <td className="py-3 px-4 text-[#526075]">{tx.notes || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Medicine Modal */}
      {medModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 no-print">
          <div className="w-full max-w-lg bg-white border border-[#E9EEF4] rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#253247]">
                {editingMed ? `Edit Medicine · ${editingMed.medicineCode}` : 'Add Medicine to Inventory'}
              </h3>
              <button type="button" onClick={() => setMedModalOpen(false)} className="p-1 text-[#8792A2]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMedicine} className="p-5 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Medicine Name</label>
                  <input
                    required
                    value={medForm.name}
                    onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Generic Name (Optional)</label>
                  <input
                    value={medForm.genericName}
                    onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Manufacturer</label>
                  <input
                    required
                    value={medForm.manufacturer}
                    onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Batch Number</label>
                  <input
                    required
                    value={medForm.batchNumber}
                    onChange={(e) => setMedForm({ ...medForm, batchNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={medForm.expiryDate}
                    onChange={(e) => setMedForm({ ...medForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Purchase</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={medForm.purchasePrice}
                    onChange={(e) => setMedForm({ ...medForm, purchasePrice: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Selling</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={medForm.sellingPrice}
                    onChange={(e) => setMedForm({ ...medForm, sellingPrice: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Stock</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={medForm.availableStock}
                    onChange={(e) => setMedForm({ ...medForm, availableStock: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Min Stock</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={medForm.minimumStock}
                    onChange={(e) => setMedForm({ ...medForm, minimumStock: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Unit</label>
                  <input
                    required
                    value={medForm.unit}
                    onChange={(e) => setMedForm({ ...medForm, unit: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Supplier Name</label>
                  <input
                    required
                    value={medForm.supplierName}
                    onChange={(e) => setMedForm({ ...medForm, supplierName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Supplier Contact (Optional)</label>
                  <input
                    value={medForm.supplierContact}
                    onChange={(e) => setMedForm({ ...medForm, supplierContact: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMedModalOpen(false)} className="px-4 py-2 text-xs border border-[#E9EEF4] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg">
                  {editingMed ? 'Save Changes' : 'Save Medicine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockMed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 no-print">
          <div className="w-full max-w-md bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#253247]">Adjust Stock · {stockMed.name}</h3>
              <button type="button" onClick={() => setStockMed(null)} className="p-1 text-[#8792A2]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustStock} className="p-5 space-y-4">
              <p className="text-xs text-[#8792A2] font-mono tabular-nums">
                Current Available Stock: {stockMed.availableStock} {stockMed.unit}
              </p>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Movement Type</label>
                <select
                  value={stockType}
                  onChange={(e) => setStockType(e.target.value as InventoryTxType)}
                  className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white"
                >
                  <option value="STOCK_IN">Stock In (+)</option>
                  <option value="PURCHASE">Supplier Purchase (+)</option>
                  <option value="STOCK_OUT">Stock Out (-)</option>
                  <option value="EXPIRED">Expired Write-off (-)</option>
                  <option value="ADJUSTMENT">Manual Adjustment (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Notes</label>
                <input
                  value={stockNotes}
                  onChange={(e) => setStockNotes(e.target.value)}
                  placeholder="Invoice # or adjustment reason"
                  className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setStockMed(null)} className="px-4 py-2 text-xs border border-[#E9EEF4] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#3978C5] text-white rounded-lg">
                  Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Sale Modal */}
      {saleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#253247]/30 no-print">
          <div className="w-full max-w-md bg-white border border-[#E9EEF4] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EEF4] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#253247]">Record Pharmacy Sale</h3>
              <button type="button" onClick={() => setSaleOpen(false)} className="p-1 text-[#8792A2]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordSale} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Medicine</label>
                <select
                  required
                  value={saleMedId}
                  onChange={(e) => setSaleMedId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Stock: {m.availableStock} · INR {m.sellingPrice})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526075] mb-1">Patient (Optional)</label>
                <select
                  value={salePatientId}
                  onChange={(e) => setSalePatientId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white"
                >
                  <option value="">Walk-in / Counter Sale</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.patientCode} — {p.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedSaleMed ? Math.max(1, selectedSaleMed.availableStock) : undefined}
                    required
                    value={saleQty}
                    onChange={(e) => setSaleQty(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526075] mb-1">Payment Method</label>
                  <select
                    value={saleMethod}
                    onChange={(e) => setSaleMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-xs border border-[#E9EEF4] rounded-lg bg-white"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="NET_BANKING">Net Banking</option>
                  </select>
                </div>
              </div>

              {selectedSaleMed && (
                <div className="p-3 rounded-lg bg-[#F7F9FC] border border-[#E9EEF4] flex items-center justify-between text-xs">
                  <span className="text-[#526075]">
                    Unit: INR {selectedSaleMed.sellingPrice.toFixed(2)} · Available: {selectedSaleMed.availableStock}{' '}
                    {selectedSaleMed.unit}
                  </span>
                  <span className="font-mono font-semibold text-[#253247] tabular-nums">
                    Total: INR {(selectedSaleMed.sellingPrice * parsedSaleQty).toFixed(2)}
                  </span>
                </div>
              )}

              {saleExceedsStock && selectedSaleMed && (
                <p className="text-xs text-[#E16B6B]">
                  Requested quantity exceeds available stock ({selectedSaleMed.availableStock} {selectedSaleMed.unit}).
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSaleOpen(false)} className="px-4 py-2 text-xs border border-[#E9EEF4] rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saleExceedsStock || !selectedSaleMed || selectedSaleMed.availableStock <= 0}
                  className="px-4 py-2 text-xs font-medium bg-[#2DA77A] text-white rounded-lg disabled:opacity-50"
                >
                  Confirm Sale
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ClinicShell>
  );
}
